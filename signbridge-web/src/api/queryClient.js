import { QueryClient } from '@tanstack/react-query';

// Caché y reintentos de todas las llamadas a la API. Los datos son locales y cambian poco:
// una sola reintento, sin refetch al volver a la ventana (los paneles ya se refrescan por intervalo).
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 2_000,
      refetchOnWindowFocus: false,
    },
    mutations: { retry: 0 },
  },
});
