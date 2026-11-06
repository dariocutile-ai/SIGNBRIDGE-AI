// ============================================================
// Barra de predicción (buffer de palabras detectadas)
// Extraída de CameraPanel.jsx para mejorar mantenibilidad
// ============================================================
import { motion } from 'framer-motion';
import { Eraser, Send } from 'lucide-react';

const PredictionBar = ({
  mode,
  wordBuffer,
  bufferAnimationRef,
  handleManualDelete,
  handleManualSend,
}) => {
  if (mode !== 'PREDICTING') return null;

  return (
    <motion.div initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }} className="w-full bg-slate-900 border border-sky-500/50 rounded-xl p-3 mt-3 flex items-center justify-between shadow-[0_0_20px_rgba(14,165,233,0.15)] flex-none">
      <div className="flex flex-col flex-1 overflow-hidden pr-2">
        <span className="text-[10px] text-sky-400 font-bold uppercase tracking-wider mb-1">Secuencia provisional de señas</span>
        <div ref={bufferAnimationRef} className="flex items-center gap-1.5 overflow-x-auto pb-1" style={{ scrollbarWidth: 'none' }}>
          {wordBuffer ? wordBuffer.split('').map((char, i) => (
            <span key={`${char}-${i}`} className="bg-slate-800 text-white font-black text-lg px-2.5 py-1 rounded-lg border border-slate-600 shadow-sm flex-shrink-0">{char === ' ' ? '\u00A0' : char}</span>
          )) : <span className="text-slate-500 italic text-sm py-1">Haz señas...</span>}
          <motion.span animate={{ opacity: [1, 0, 1] }} transition={{ repeat: Infinity, duration: 1 }} className="w-2 h-6 bg-sky-500 rounded-full ml-1 flex-shrink-0"></motion.span>
        </div>
      </div>
      <div className="flex gap-2 flex-none">
        <button onClick={handleManualDelete} className="p-2 bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 rounded-lg border border-slate-700"><Eraser className="w-4 h-4" /></button>
        <button onClick={handleManualSend} disabled={!wordBuffer} className="p-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:bg-slate-800 text-white rounded-lg shadow-lg"><Send className="w-4 h-4" /></button>
      </div>
    </motion.div>
  );
};

export default PredictionBar;

