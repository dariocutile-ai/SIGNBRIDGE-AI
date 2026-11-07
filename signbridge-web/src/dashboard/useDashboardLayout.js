import { useCallback, useState } from 'react';

const STORAGE_KEY = 'signbridge-dashboard-layout-v1';

export const WIDGETS = [
  { id: 'kpis', label: 'Indicadores clave', span: 'lg:col-span-12' },
  { id: 'health', label: 'Salud del sistema', span: 'lg:col-span-7' },
  { id: 'alerts', label: 'Avisos', span: 'lg:col-span-5' },
  { id: 'signs', label: 'Señas detectadas', span: 'lg:col-span-12' },
  { id: 'timeline', label: 'Confianza en el tiempo', span: 'lg:col-span-7' },
  { id: 'activity', label: 'Actividad reciente', span: 'lg:col-span-5' },
  { id: 'table', label: 'Tabla de predicciones', span: 'lg:col-span-12' },
  { id: 'training', label: 'Historial de entrenamientos', span: 'lg:col-span-12' },
  { id: 'ai', label: 'Proveedores de IA', span: 'lg:col-span-12' },
  { id: 'audit', label: 'Auditoría (solo administradores)', span: 'lg:col-span-12', adminOnly: true },
];

const DEFAULT_ORDER = WIDGETS.map((widget) => widget.id);

const read = () => {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || 'null');
    if (!parsed || !Array.isArray(parsed.order) || !Array.isArray(parsed.hidden)) return null;
    // Ignora ids desconocidos y añade los widgets nuevos al final.
    const order = parsed.order.filter((id) => DEFAULT_ORDER.includes(id));
    DEFAULT_ORDER.forEach((id) => { if (!order.includes(id)) order.push(id); });
    return { order, hidden: parsed.hidden.filter((id) => DEFAULT_ORDER.includes(id)) };
  } catch {
    return null;
  }
};

/** Orden y visibilidad de los widgets del panel, guardados en este navegador. */
export const useDashboardLayout = () => {
  const [layout, setLayout] = useState(() => read() || { order: DEFAULT_ORDER, hidden: [] });

  // Actualizaciones funcionales: dos cambios seguidos nunca se pisan.
  const update = useCallback((transform) => {
    setLayout((previous) => {
      const next = transform(previous);
      try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { /* sin almacenamiento: solo en memoria */ }
      return next;
    });
  }, []);

  const toggle = useCallback((id) => {
    update((layout) => ({ ...layout, hidden: layout.hidden.includes(id) ? layout.hidden.filter((item) => item !== id) : [...layout.hidden, id] }));
  }, [update]);

  const move = useCallback((id, direction) => {
    update((layout) => {
      const index = layout.order.indexOf(id);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= layout.order.length) return layout;
      const order = [...layout.order];
      [order[index], order[target]] = [order[target], order[index]];
      return { ...layout, order };
    });
  }, [update]);

  const reset = useCallback(() => update(() => ({ order: DEFAULT_ORDER, hidden: [] })), [update]);

  return { layout, toggle, move, reset };
};
