import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { MotionConfig } from 'framer-motion'
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClient } from './api/queryClient'
import './index.css'
import './App.css'
import './ui/ui.css'
import App from './App.jsx'
import AppErrorBoundary from './components/AppErrorBoundary.jsx'

window.__signBridgeStopStartupDiagnostics?.();

// En desarrollo no debe haber service worker: uno registrado por una compilación anterior seguiría sirviendo
// la versión vieja (y textos desactualizados). Se elimina junto con sus cachés y se recarga una sola vez.
if (import.meta.env.DEV && 'serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then(async (registrations) => {
    if (!registrations.length) return;
    await Promise.all(registrations.map((registration) => registration.unregister()));
    if (typeof caches !== 'undefined') {
      await Promise.all((await caches.keys()).filter((name) => !name.startsWith('signbridge-browser-model')).map((name) => caches.delete(name)));
    }
    window.location.reload();
  }).catch(() => undefined);
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <MotionConfig reducedMotion="user">
        <AppErrorBoundary>
          <App />
        </AppErrorBoundary>
      </MotionConfig>
    </QueryClientProvider>
  </StrictMode>,
)
