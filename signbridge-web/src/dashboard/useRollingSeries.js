import { useEffect, useState } from 'react';

/**
 * Guarda las últimas `max` mediciones reales de un valor que cambia en vivo (p. ej. CPU).
 * Solo registra números válidos; no rellena huecos ni inventa datos.
 */
export const useRollingSeries = (value, max = 24) => {
  const [series, setSeries] = useState([]);

  useEffect(() => {
    const numeric = Number(value);
    if (value == null || !Number.isFinite(numeric)) return;
    setSeries((previous) => [...previous.slice(-(max - 1)), numeric]);
  }, [value, max]);

  return series;
};
