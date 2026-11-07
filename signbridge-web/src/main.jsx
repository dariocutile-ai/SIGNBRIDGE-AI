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
