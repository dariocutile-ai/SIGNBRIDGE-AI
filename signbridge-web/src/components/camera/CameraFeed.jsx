// ============================================================
// Feed de cámara — video, canvas de landmarks, overlays
// Extraído de CameraPanel.jsx para mejorar mantenibilidad
// ============================================================
import { motion, AnimatePresence } from 'framer-motion';
import { Camera, Hand, GraduationCap } from 'lucide-react';

const CameraFeed = ({
  videoRef,
  canvasRef,
  isCameraActive,
  kioskMode,
  confidence,
  confidenceThreshold,
  handsCount,
  mode,
  // Academy banner
  academyTarget,
  showAcademySuccess,
  comboStreak,
  // Subtitles
  subtitle,
  // FPS HUD
  showFps,
  fps,
  inferenceTime,
}) => (
  <div className={`keep-dark camera-video-frame video-frame subtle-grid relative w-full bg-black rounded-2xl overflow-hidden border flex flex-1 min-h-[200px] items-center justify-center transition-all duration-500 ${kioskMode ? 'border-sky-500/30' : 'border-slate-700/70'}`}>
    <video ref={videoRef} aria-label="Feed de cámara en tiempo real para detección de señas" className={`absolute inset-0 w-full h-full object-cover transform scale-x-[-1] transition-opacity duration-500 ${isCameraActive ? 'opacity-100' : 'opacity-0'}`} playsInline autoPlay muted />
    <canvas ref={canvasRef} className={`absolute inset-0 w-full h-full object-cover transform scale-x-[-1] z-10 pointer-events-none transition-opacity duration-500 ${isCameraActive ? 'opacity-100' : 'opacity-0'}`} width="640" height="480" />

    {/* Borde de confianza SVG */}
    {isCameraActive && (
      <svg className="absolute inset-0 z-20 h-full w-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
        <rect
          x="1" y="1" width="98" height="98" rx="4"
          fill="none"
          stroke={confidence >= confidenceThreshold ? '#10b981' : confidence >= Math.max(40, confidenceThreshold - 15) ? '#eab308' : '#ef4444'}
          strokeWidth="1.4"
          strokeDasharray={`${Math.max(1, confidence) * 3.9} 390`}
          strokeLinecap="round"
          className="transition-all duration-150"
        />
      </svg>
    )}

    {/* Badges de estado sobre el video */}
    {isCameraActive && (
      <div className="absolute left-4 top-4 z-30 flex flex-wrap items-center gap-2 pointer-events-none">
        <span className={`rounded-full border px-3 py-1.5 text-xs font-black backdrop-blur-md ${handsCount > 0 ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200' : 'border-amber-400/40 bg-amber-500/15 text-amber-200'}`}>
          {handsCount > 0 ? `${handsCount} mano(s) detectada(s)` : 'Buscando mano'}
        </span>
        <span className="rounded-full border border-sky-400/30 bg-sky-500/15 px-3 py-1.5 text-xs font-black text-sky-100 backdrop-blur-md">
          {mode === 'PREDICTING' ? 'Reconocimiento activo' : mode === 'CAPTURING' ? 'Captura activa' : mode === 'ACADEMY' ? 'Academia activa' : 'Listo'}
        </span>
      </div>
    )}

    {/* Guía de mano cuando no hay detección */}
    {isCameraActive && handsCount === 0 && (
      <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none">
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-white/10 bg-black/45 p-6 text-center backdrop-blur-md">
          <div className="flex h-24 w-24 items-center justify-center rounded-full border-2 border-dashed border-sky-400/50 animate-pulse">
            <Hand className="h-12 w-12 text-sky-300/70" />
          </div>
          <p className="text-sm font-bold text-slate-300">
            Coloca tu mano frente a la cámara<br />
            <span className="text-sky-300">30-50 cm de distancia recomendada</span>
          </p>
        </div>
      </div>
    )}

    {/* BANNER ACADEMIA GAMIFICADO */}
    <AnimatePresence>
      {mode === 'ACADEMY' && isCameraActive && (
        <motion.div
          initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }}
          className="absolute top-4 left-0 right-0 z-30 flex justify-center pointer-events-none px-4"
        >
          <div className={`px-6 py-3 rounded-2xl border-2 shadow-2xl transition-all duration-300 ${showAcademySuccess ? 'bg-emerald-500/90 border-emerald-300 text-white scale-110 shadow-[0_0_30px_rgba(16,185,129,0.8)]' : 'bg-slate-900/90 border-purple-500 text-slate-200 backdrop-blur-md'}`}>
            {showAcademySuccess ? (
              <div className="font-black text-xl flex items-center gap-2">
                CORRECTO +{comboStreak > 1 ? 150 : 100}pts
                {comboStreak > 1 && <span className="bg-amber-500 text-white text-xs px-2 py-1 rounded-full animate-bounce">x{comboStreak} Combo!</span>}
              </div>
            ) : (
              <div className="font-bold text-lg flex items-center gap-2">
                <GraduationCap className="w-6 h-6 text-purple-400" /> Haz la seña:
                <span className="text-purple-400 font-black text-2xl tracking-widest ml-2">{academyTarget}</span>
              </div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>

    {/* SUBTITULOS NORMALES */}
    <AnimatePresence>
      {subtitle && isCameraActive && mode !== 'ACADEMY' && (
        <motion.div
          initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 20 }}
          className="absolute bottom-6 left-0 right-0 z-30 flex justify-center pointer-events-none px-4"
        >
          <div className="bg-black/70 backdrop-blur-md px-6 py-2 sm:py-3 rounded-2xl border border-white/20 shadow-[0_10px_30px_rgba(0,0,0,0.8)]">
            <span className="text-white font-black text-xl sm:text-3xl tracking-wider text-center drop-shadow-lg">
              {subtitle}
            </span>
          </div>
        </motion.div>
      )}
    </AnimatePresence>

    {/* HUD técnico FPS / Latencia */}
    {showFps && isCameraActive && (
      <div className="absolute top-0 left-0 w-full h-full z-20 pointer-events-none bg-[radial-gradient(ellipse_at_center,_transparent_50%,_rgba(0,0,0,0.4))]">
        <div className="absolute top-2 left-2 bg-black/60 backdrop-blur-md border border-purple-500/50 p-2 rounded-lg text-xs font-mono text-purple-400 flex flex-col gap-1">
          <span>SYS_FPS: <span className="text-white">{fps}</span></span>
          <span>LATENCIA: <span className="text-white">{inferenceTime}ms</span></span>
        </div>
      </div>
    )}

    {/* Placeholder cámara apagada */}
    {!isCameraActive && (
      <div className="flex flex-col items-center text-slate-500 z-20 absolute">
        <div className="w-16 h-16 rounded-2xl bg-slate-900/80 border border-slate-700 flex items-center justify-center mb-3">
          <Camera className="w-8 h-8 text-sky-400/70" />
        </div>
        <p className="text-sm font-bold text-slate-300">Cámara en espera</p>
        <p className="text-xs text-slate-500 mt-1">Activa el visor para comenzar</p>
      </div>
    )}
  </div>
);

export default CameraFeed;

