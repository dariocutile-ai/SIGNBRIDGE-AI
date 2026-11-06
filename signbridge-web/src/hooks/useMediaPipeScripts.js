import { useCallback, useEffect, useState } from 'react';

const assetUrl = (path) => new URL(`${import.meta.env.BASE_URL}${path}`, window.location.origin).toString();

export const useMediaPipeScripts = (enabled = true) => {
  const [attempt, setAttempt] = useState(0);
  const [scriptsLoaded, setScriptsLoaded] = useState(false);
  const [scriptsError, setScriptsError] = useState('');

  useEffect(() => {
    if (!enabled) {
      setScriptsLoaded(false);
      setScriptsError('');
      return undefined;
    }

    const controller = new AbortController();
    setScriptsLoaded(false);
    setScriptsError('');

    Promise.all([
      fetch(assetUrl('models/holistic_landmarker.task'), {
        method: 'HEAD',
        cache: 'force-cache',
        signal: controller.signal,
      }),
      fetch(assetUrl('mediapipe/wasm/vision_wasm_internal.js'), {
        method: 'HEAD',
        cache: 'force-cache',
        signal: controller.signal,
      }),
      fetch(assetUrl('mediapipe/wasm/vision_wasm_internal.wasm'), {
        method: 'HEAD',
        cache: 'force-cache',
        signal: controller.signal,
      }),
      fetch(assetUrl('mediapipe/wasm/vision_wasm_module_internal.js'), {
        method: 'HEAD',
        cache: 'force-cache',
        signal: controller.signal,
      }),
      fetch(assetUrl('mediapipe/wasm/vision_wasm_module_internal.wasm'), {
        method: 'HEAD',
        cache: 'force-cache',
        signal: controller.signal,
      }),
      fetch(assetUrl('mediapipe/wasm/vision_wasm_nosimd_internal.js'), {
        method: 'HEAD',
        cache: 'force-cache',
        signal: controller.signal,
      }),
      fetch(assetUrl('mediapipe/wasm/vision_wasm_nosimd_internal.wasm'), {
        method: 'HEAD',
        cache: 'force-cache',
        signal: controller.signal,
      }),
    ]).then((responses) => {
      if (responses.some((response) => !response.ok)) {
        throw new Error('Faltan los archivos locales del modelo holístico.');
      }
      setScriptsLoaded(true);
    }).catch((error) => {
      if (error?.name === 'AbortError') return;
      setScriptsError('No se encontraron los archivos locales de MediaPipe. Reinicia la aplicación o vuelve a cargarla.');
    });

    return () => controller.abort();
  }, [attempt, enabled]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  return { loaded: scriptsLoaded, error: scriptsError, retry };
};
