import { create } from 'zustand';

const STORAGE_KEY = 'signbridge-color-scheme';
const SCHEMES = ['system', 'light', 'dark'];

const readStored = () => {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return SCHEMES.includes(value) ? value : 'system';
  } catch {
    return 'system';
  }
};

const systemPrefersLight = () => (
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-color-scheme: light)').matches
);

export const resolveScheme = (scheme) => (scheme === 'system' ? (systemPrefersLight() ? 'light' : 'dark') : scheme);

const apply = (resolved) => {
  const root = document.documentElement;
  root.dataset.theme = resolved;
  root.style.colorScheme = resolved;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', resolved === 'light' ? '#f4f6fc' : '#0a0f21');
};

/** Esquema de color: 'system' sigue al sistema operativo; 'light' / 'dark' lo fijan. */
export const useThemeStore = create((set, get) => {
  const initial = typeof window === 'undefined' ? 'system' : readStored();
  return {
    scheme: initial,
    resolved: typeof window === 'undefined' ? 'dark' : resolveScheme(initial),
    setScheme: (scheme) => {
      if (!SCHEMES.includes(scheme)) return;
      try { window.localStorage.setItem(STORAGE_KEY, scheme); } catch { /* sin almacenamiento: solo en memoria */ }
      const resolved = resolveScheme(scheme);
      apply(resolved);
      set({ scheme, resolved });
    },
    /** Alterna entre claro y oscuro (fija la preferencia explícita). */
    toggle: () => get().setScheme(get().resolved === 'light' ? 'dark' : 'light'),
  };
});

if (typeof window !== 'undefined') {
  apply(useThemeStore.getState().resolved);
  window.matchMedia?.('(prefers-color-scheme: light)').addEventListener?.('change', () => {
    const { scheme } = useThemeStore.getState();
    if (scheme === 'system') {
      const resolved = resolveScheme('system');
      apply(resolved);
      useThemeStore.setState({ resolved });
    }
  });
}
