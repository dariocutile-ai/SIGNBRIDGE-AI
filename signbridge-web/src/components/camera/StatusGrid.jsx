// ============================================================
// Grid de estado: seña actual, confianza, buffer
// Extraído de CameraPanel.jsx para mejorar mantenibilidad
// ============================================================

const StatusGrid = ({ activeWorkflow, prediction, confidence, wordBuffer }) => {
  if (activeWorkflow !== 'translate' && activeWorkflow !== 'review') return null;

  return (
    <>
      <div role="status" aria-live="assertive" aria-atomic="true" className="sr-only">
        {prediction !== 'Esperando...' ? `Seña detectada: ${prediction}, confianza ${confidence}%` : ''}
      </div>
      <div className="camera-status-grid grid grid-cols-3 gap-2 mt-3 flex-none">
        <div className="camera-status-card rounded-xl border border-white/10 bg-slate-950/50 p-3">
          <p className="text-[10px] uppercase font-bold text-slate-500 mb-1">Seña actual</p>
          <p className="text-xl font-black text-emerald-300 truncate">{prediction}</p>
        </div>
        <div className="camera-status-card rounded-xl border border-white/10 bg-slate-950/50 p-3">
          <p className="text-[10px] uppercase font-bold text-slate-500 mb-1">Confianza</p>
          <p className="text-xl font-black text-sky-300">{confidence}%</p>
        </div>
        <div className="camera-status-card rounded-xl border border-white/10 bg-slate-950/50 p-3">
          <p className="text-[10px] uppercase font-bold text-slate-500 mb-1">Secuencia provisional de señas</p>
          <p className="text-sm font-bold text-white truncate">{wordBuffer || 'Sin palabras todavía'}</p>
        </div>
      </div>
    </>
  );
};

export default StatusGrid;

