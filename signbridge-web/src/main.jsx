import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { MotionConfig } from 'framer-motion'
import './index.css'
import './App.css'
import './ui/ui.css'
import App from './App.jsx'
import AppErrorBoundary from './components/AppErrorBoundary.jsx'

window.__signBridgeStopStartupDiagnostics?.();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <AppErrorBoundary>
        <App />
      </AppErrorBoundary>
    </MotionConfig>
  </StrictMode>,
)
