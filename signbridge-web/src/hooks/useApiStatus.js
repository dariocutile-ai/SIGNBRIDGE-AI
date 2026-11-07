import { useEffect } from 'react';
import { useApiHealthQuery, useModelStatusQuery } from '../api/queries';
import { useAppStore } from '../store/appStore';

/**
 * Estado de la API y del modelo. Las consultas viven en TanStack Query (sondeo cada 5 s en línea y
 * cada 3 s sin conexión) y el resultado se publica en el almacén global, que leen varias pantallas.
 */
export const useApiStatus = (enabled = true) => {
  const apiStatus = useAppStore((state) => state.apiStatus);
  const setApiStatus = useAppStore((state) => state.setApiStatus);
  const modelStatus = useAppStore((state) => state.modelStatus);
  const setModelStatus = useAppStore((state) => state.setModelStatus);

  const health = useApiHealthQuery(enabled);
  const online = health.data === true;
  const model = useModelStatusQuery(enabled && online);

  useEffect(() => {
    if (!enabled) return;
    // Mientras no hay primera respuesta se conserva el valor anterior (evita parpadeos al arrancar).
    if (health.isFetched) setApiStatus(online);
  }, [enabled, health.isFetched, online, setApiStatus]);

  useEffect(() => {
    if (!enabled) return;
    if (!online) setModelStatus(null);
    else if (model.isSuccess) setModelStatus(model.data);
    else if (model.isError) setModelStatus(null);
  }, [enabled, online, model.isSuccess, model.isError, model.data, setModelStatus]);

  return { apiStatus, modelStatus };
};
