// ============================================================
// Tablero inferior — predicción / gamificación + slider
// Extraído de CameraPanel.jsx para mejorar mantenibilidad
// ============================================================
import { motion } from 'framer-motion';
import { Star, Flame, Sliders } from 'lucide-react';

const BottomPanel = ({
  showTechnicalMode,
  kioskMode,
  mode,
  // Predicción
  prediction,
  confidence,
  // Academia
  academyScore,
  xpNeeded,
  userLevel,
  comboStreak,
  // Slider de sensibilidad
  confidenceThreshold,
  handleThresholdChange,
}) => {
  const visible = showTechnicalMode || mode === 'ACADEMY';
  if (!visible) return null;

  return (
    <div className="bg-slate-800/80 border border-slate-700 rounded-xl p-4 flex flex-col justify-center shadow-inner relative overflow-hidden flex-none mt-auto">
      <div className="flex justify-between items-end mb-2 z-10">
        {mode === 'ACADEMY' ? (
          <>
            {/* ESTADISTICAS DEL ESTUDIANTE */}
            <div className="flex flex-col gap-1 w-full">
              <div className="flex justify-between w-full">
                <div>
                  <p className="text-slate-400 text-[10px] font-bold uppercase tracking-wider">Nivel {userLevel}</p>
                  <div className="font-black text-amber-400 text-2xl flex items-center gap-1">
                    <Star className="w-5 h-5 fill-amber-400 text-amber-400" /> {academyScore} <span className="text-sm text-slate-500">/ {xpNeeded}</span>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-slate-400 text-[10px] font-bold uppercase tracking-wider">Racha</p>
                  <div className={`font-black text-2xl flex items-center justify-end gap-1 ${comboStreak > 1 ? 'text-orange-500 animate-pulse' : 'text-slate-500'}`}>
                    {comboStreak}x <Flame className={`w-5 h-5 ${comboStreak > 1 ? 'fill-orange-500 text-orange-500' : 'text-slate-500'}`} />
                  </div>
                </div>
              </div>
              {/* Barra de Experiencia (XP) */}
              <div className="w-full bg-slate-900 rounded-full h-1.5 mt-1 border border-slate-700 overflow-hidden relative">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${(academyScore / xpNeeded) * 100}%` }}
                  className="bg-gradient-to-r from-amber-600 to-yellow-400 h-full transition-all duration-300 shadow-[0_0_10px_rgba(251,191,36,0.8)]"
                />
              </div>
            </div>
          </>
        ) : (
          <>
            <div>
              <p className="text-slate-400 text-xs font-bold uppercase">Última seña</p>
              <div className="font-black text-emerald-400 text-2xl sm:text-3xl">{prediction}</div>
            </div>
            <div className="text-right">
              <p className="text-slate-400 text-xs font-bold uppercase">Certeza</p>
              <p className="font-bold text-sky-400 text-lg sm:text-xl">{confidence}%</p>
            </div>
          </>
        )}
      </div>

      {mode !== 'ACADEMY' && (
        <div className="w-full bg-slate-900 rounded-full h-2 mt-2 border border-slate-700 overflow-hidden relative z-10">
          <div className="bg-gradient-to-r from-emerald-500 to-sky-400 h-full transition-all duration-300" style={{ width: `${confidence}%` }}></div>
        </div>
      )}

      {!kioskMode && mode !== 'ACADEMY' && (
        <div className="mt-4 pt-3 border-t border-slate-700/50 flex items-center gap-3 z-10">
          <Sliders className="w-4 h-4 text-slate-400" />
          <span className="text-xs font-bold text-slate-400 whitespace-nowrap">Sensibilidad ({confidenceThreshold}%)</span>
          <input type="range" min="40" max="95" value={confidenceThreshold} onChange={(e) => handleThresholdChange(e.target.value)} className="w-full h-1 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-sky-500" />
        </div>
      )}
    </div>
  );
};

export default BottomPanel;

