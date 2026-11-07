// Reconocimiento de señas en el navegador (ONNX Runtime Web).
// Los landmarks se evalúan en el propio equipo: no se envían al servidor, hay menos latencia y funciona sin conexión.
// El modelo lo exporta el backend a partir del modelo activo (escalador incluido) y se guarda en la caché del navegador.
import { apiFetchBuffer } from '../services/api';
import { typedApi } from '../api/client';
import type { BrowserModelInfo } from '../api/types';

export interface LocalPrediction {
  prediction: string | null;
  probability: number;
  inferenceMs: number;
}

/** Lo mínimo que se necesita de una sesión de ONNX Runtime (permite probar sin cargar el runtime). */
export interface InferenceBackend {
  run(landmarks: Float32Array): Promise<Float32Array>;
}

const EPSILON = 1e-6;
const CACHE_NAME = 'signbridge-browser-model-v1';

/** ¿Hay suficiente señal? Igual que el servidor: al menos N valores no nulos (si no, no hay manos). */
export const hasEnoughSignal = (landmarks: ArrayLike<number>, minNonZero: number): boolean => {
  let count = 0;
  for (let i = 0; i < landmarks.length; i += 1) {
    if (Math.abs(landmarks[i]) > EPSILON && (count += 1) >= minNonZero) return true;
  }
  return false;
};

/** Elige la clase más probable; por debajo del umbral no se devuelve ninguna (igual que el servidor). */
export const pickPrediction = (probabilities: ArrayLike<number>, classes: string[], threshold: number): { prediction: string | null; probability: number } => {
  let best = 0;
  for (let i = 1; i < probabilities.length; i += 1) if (probabilities[i] > probabilities[best]) best = i;
  const probability = probabilities[best] ?? 0;
  if (probability > threshold) return { prediction: classes[best] ?? null, probability };
  return { prediction: null, probability: 0 };
};

export class LocalSignModel {
  readonly info: BrowserModelInfo;
  private readonly backend: InferenceBackend;

  constructor(info: BrowserModelInfo, backend: InferenceBackend) {
    this.info = info;
    this.backend = backend;
  }

  async predict(landmarks: ArrayLike<number>): Promise<LocalPrediction> {
    const started = performance.now();
    if (landmarks.length !== this.info.features) {
      throw new Error(`El modelo espera ${this.info.features} valores, pero recibió ${landmarks.length}.`);
    }
    if (!hasEnoughSignal(landmarks, this.info.min_nonzero_values)) {
      return { prediction: null, probability: 0, inferenceMs: performance.now() - started };
    }
    const probabilities = await this.backend.run(Float32Array.from(landmarks));
    const { prediction, probability } = pickPrediction(probabilities, this.info.classes, this.info.confidence_threshold);
    return { prediction, probability, inferenceMs: performance.now() - started };
  }
}

const toHex = (buffer: ArrayBuffer): string => Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('');

const sha256Hex = async (data: ArrayBuffer): Promise<string> => toHex(await crypto.subtle.digest('SHA-256', data));

/** Descarga el modelo (o lo toma de la caché si sigue siendo el mismo) y comprueba su huella SHA-256. */
const loadModelBytes = async (info: BrowserModelInfo): Promise<ArrayBuffer> => {
  const key = new Request(`/__signbridge_model__/${info.sha256}`);
  const cache = typeof caches !== 'undefined' ? await caches.open(CACHE_NAME) : null;
  const cached = await cache?.match(key);
  if (cached) {
    const bytes = await cached.arrayBuffer();
    if ((await sha256Hex(bytes)) === info.sha256) return bytes;
    await cache?.delete(key);
  }
  const bytes = await apiFetchBuffer('/model/browser/file', { timeoutMs: 120_000, errorMessage: 'No se pudo descargar el modelo para el navegador.' });
  if ((await sha256Hex(bytes)) !== info.sha256) throw new Error('El modelo descargado no coincide con su huella; se descartó.');
  if (cache) {
    // Solo se conserva el modelo vigente.
    await Promise.all((await cache.keys()).map((request) => cache.delete(request)));
    await cache.put(key, new Response(bytes));
  }
  return bytes;
};

/** Carga ONNX Runtime (bajo demanda) y crea la sesión. Lanza un Error con el motivo si no está disponible. */
export const loadLocalModel = async (): Promise<LocalSignModel> => {
  const status = await typedApi.getBrowserModel();
  if (!status.available || !status.info) throw new Error(status.reason || 'No hay un modelo disponible para el navegador.');
  const info = status.info;
  const bytes = await loadModelBytes(info);

  const ort = await import('onnxruntime-web/wasm');
  // URLs absolutas: el servidor de desarrollo de Vite reescribe las relativas añadiéndoles `?import`, y eso falla con archivos de `public/`.
  const ortBase = new URL(`${import.meta.env.BASE_URL}ort/`, window.location.origin).href;
  ort.env.wasm.wasmPaths = { mjs: `${ortBase}ort-wasm-simd-threaded.mjs`, wasm: `${ortBase}ort-wasm-simd-threaded.wasm` };
  ort.env.wasm.numThreads = 1; // sin SharedArrayBuffer (no exige cabeceras de aislamiento)
  const session = await ort.InferenceSession.create(new Uint8Array(bytes), { executionProviders: ['wasm'] });
  const inputName = session.inputNames[0];
  const outputName = session.outputNames.find((name) => /prob/i.test(name)) ?? session.outputNames[1] ?? session.outputNames[0];

  const backend: InferenceBackend = {
    async run(landmarks) {
      const tensor = new ort.Tensor('float32', landmarks, [1, landmarks.length]);
      const outputs = await session.run({ [inputName]: tensor });
      return outputs[outputName].data as Float32Array;
    },
  };
  return new LocalSignModel(info, backend);
};
