// ============================================================
// Modales flotantes de CameraPanel (Nueva Seña + Resetear BD)
// Extraído de CameraPanel.jsx para mejorar mantenibilidad
// ============================================================
import { motion, AnimatePresence } from 'framer-motion';
import { Camera, AlertTriangle, X } from 'lucide-react';

const CameraModals = ({
  modal,
  kioskMode,
  setModal,
  promptInput,
  setPromptInput,
  confirmStartCapture,
  confirmResetData,
}) => (
  <AnimatePresence>
    {modal && !kioskMode && (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        onKeyDown={(e) => e.key === 'Escape' && setModal(null)}
        exit={{ opacity: 0 }}
        className="absolute inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
      >
        <motion.div
          initial={{ scale: 0.7, y: 40, opacity: 0, rotateX: 20 }}
          animate={{ scale: 1, y: 0, opacity: 1, rotateX: 0 }}
          exit={{ scale: 0.8, y: -20, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 350, damping: 25 }}
          className="bg-slate-900/80 backdrop-blur-2xl border border-white/10 p-7 rounded-3xl shadow-[0_20px_60px_-15px_rgba(0,0,0,0.7)] max-w-sm w-full mx-4 flex flex-col relative overflow-hidden"
        >
          <div className="absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-transparent via-white/30 to-transparent"></div>

          {modal === 'PROMPT_SIGN' && (
            <>
              <div className="flex justify-between items-center mb-5">
                <h3 className="text-xl font-black text-white flex items-center gap-2 tracking-wide drop-shadow-md">
                  <Camera className="text-sky-400 w-6 h-6" /> Nueva Seña
                </h3>
                <button onClick={() => setModal(null)} className="p-1 rounded-full hover:bg-white/10 text-slate-400 hover:text-white transition-colors">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <input
                type="text"
                autoFocus
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && confirmStartCapture()}
                placeholder="Ej: HOLA, AYUDA..."
                className="bg-black/40 border border-white/10 focus:border-sky-500 rounded-2xl px-5 py-4 text-white outline-none mb-6 uppercase tracking-widest font-bold shadow-inner placeholder-slate-500 transition-colors"
              />
              <motion.button
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.97 }}
                onClick={confirmStartCapture}
                className="w-full bg-gradient-to-r from-sky-500 to-blue-600 text-white font-bold py-4 rounded-2xl shadow-[0_10px_25px_rgba(14,165,233,0.4)] transition-all"
              >
                Iniciar Grabación
              </motion.button>
            </>
          )}

          {modal === 'CONFIRM_RESET' && (
            <>
              <div className="flex justify-between items-center mb-5">
                <h3 className="text-xl font-black text-rose-400 flex items-center gap-2 drop-shadow-md">
                  <AlertTriangle className="w-6 h-6" /> Restablecer BD
                </h3>
                <button onClick={() => setModal(null)} className="p-1 rounded-full hover:bg-white/10 text-slate-400 hover:text-white transition-colors">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <p className="text-sm text-slate-300 mb-8 leading-relaxed">Al actualizar a 2 manos, el modelo antiguo es incompatible. ¿Deseas borrar los datos y empezar a grabar con ambas manos?</p>
              <div className="flex gap-3">
                <motion.button whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }} onClick={() => setModal(null)} className="flex-1 bg-white/5 hover:bg-white/10 text-white font-bold py-4 rounded-2xl border border-white/10 transition-colors backdrop-blur-md">
                  Cancelar
                </motion.button>
                <motion.button whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }} onClick={confirmResetData} className="flex-1 bg-gradient-to-r from-rose-500 to-red-600 text-white font-bold py-4 rounded-2xl shadow-[0_10px_25px_rgba(225,29,72,0.4)] transition-all">
                  Sí, borrar
                </motion.button>
              </div>
            </>
          )}
        </motion.div>
      </motion.div>
    )}
  </AnimatePresence>
);

export default CameraModals;

