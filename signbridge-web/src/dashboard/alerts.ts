// Avisos inteligentes del panel. Todo se deriva de métricas reales; si falta un dato, no se emite aviso.

export type Severity = 'bad' | 'warn' | 'good' | 'info';

export interface Alert {
  id: string;
  severity: Severity;
  title: string;
  detail: string;
}

export interface AlertInput {
  modelAvailable: boolean;
  modelVerified: boolean;
  cpu?: number | null;
  ram?: number | null;
  latencyMs?: number | null;
  confidenceAvg?: number | null;
  totalPredictions?: number;
  configuredProviders?: number;
}

const SEVERITY_ORDER: Record<Severity, number> = { bad: 0, warn: 1, good: 2, info: 3 };

/**
 * @param {object} input
 * @param {boolean} input.modelAvailable   hay un modelo cargado
 * @param {boolean} input.modelVerified    el modelo tiene método de evaluación registrado
 * @param {number|null} input.cpu          0–100
 * @param {number|null} input.ram          0–100
 * @param {number|null} input.latencyMs    latencia media de inferencia
 * @param {number|null} input.confidenceAvg 0–100 (media de la sesión)
 * @param {number} input.totalPredictions
 * @param {number} input.configuredProviders proveedores de IA externos con clave
 * @returns {{id:string, severity:'bad'|'warn'|'info'|'good', title:string, detail:string}[]}
 */
export const buildAlerts = ({
  modelAvailable,
  modelVerified,
  cpu = null,
  ram = null,
  latencyMs = null,
  confidenceAvg = null,
  totalPredictions = 0,
  configuredProviders = 0,
}: AlertInput): Alert[] => {
  const alerts: Alert[] = [];
  const known = (value: number | null | undefined): value is number => value != null && Number.isFinite(Number(value));

  if (!modelAvailable) {
    alerts.push({ id: 'no-model', severity: 'bad', title: 'No hay modelo entrenado', detail: 'Captura señas y entrena un modelo para activar el reconocimiento.' });
  } else if (!modelVerified) {
    alerts.push({ id: 'model-unverified', severity: 'warn', title: 'Modelo sin evaluación verificable', detail: 'La precisión mostrada no puede considerarse confiable hasta evaluarlo con firmantes independientes.' });
  }

  if (known(ram) && Number(ram) >= 90) {
    alerts.push({ id: 'ram', severity: 'bad', title: `Memoria muy alta (${Math.round(ram)}%)`, detail: 'Cierra otras aplicaciones para evitar bloqueos durante el reconocimiento.' });
  } else if (known(cpu) && Number(cpu) >= 85) {
    alerts.push({ id: 'cpu', severity: 'warn', title: `CPU alta (${Math.round(cpu)}%)`, detail: 'Puede aumentar la latencia. Considera reducir la frecuencia de predicción en Ajustes.' });
  }

  if (known(latencyMs) && Number(latencyMs) >= 150) {
    alerts.push({ id: 'latency', severity: 'warn', title: `Latencia elevada (${Math.round(latencyMs)} ms)`, detail: 'El reconocimiento puede sentirse lento.' });
  }

  if (known(confidenceAvg) && totalPredictions >= 10 && Number(confidenceAvg) < 60) {
    alerts.push({ id: 'confidence', severity: 'warn', title: `Confianza media baja (${Math.round(confidenceAvg)}%)`, detail: 'Mejora la iluminación, acércate a la cámara o captura más muestras de las señas con menor acierto.' });
  }

  if (configuredProviders === 0) {
    alerts.push({ id: 'offline-ai', severity: 'info', title: 'IA externa sin claves', detail: 'El chat funciona en modo local con reglas básicas. Es el comportamiento esperado si prefieres privacidad total.' });
  }

  if (alerts.every((alert) => alert.severity === 'info')) {
    alerts.unshift({ id: 'all-good', severity: 'good', title: 'Todo en orden', detail: 'No se detectan problemas en el modelo ni en el sistema.' });
  }

  return alerts.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]);
};
