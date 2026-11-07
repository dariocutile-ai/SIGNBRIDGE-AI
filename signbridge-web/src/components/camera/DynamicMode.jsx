// ============================================================
// Panel de señas dinámicas (reconocimiento + progreso)
// Extraído de CameraPanel.jsx para mejorar mantenibilidad
// ============================================================
import { Activity } from 'lucide-react';
import { MAX_SEQUENCE_DURATION_MS } from './constants';

const DynamicMode = ({
  activeWorkflow,
  kioskMode,
  mode,
  sequenceModelStatus,
  sequenceSummary,
  sequencePrediction,
  captureCount,
  captureElapsedMs,
  handsCount,
  faceVisible,
  poseVisible,
  isCameraActive,
  apiStatus,
  stopCapture,
  startDynamicPrediction,
}) => {
  if (activeWorkflow !== 'dynamic' || kioskMode) return null;

  return (
    <div className="mb-3 flex-none rounded-2xl border border-violet-500/25 bg-violet-500/[0.08] p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-black text-white"><Activity className="h-5 w-5 text-violet-300" /> Reconocimiento de señas en movimiento</h3>
          <p className="mt-1 text-xs text-slate-300">
            {sequenceModelStatus.model_ready
              ? `Modelo validado · ${Math.round((sequenceModelStatus.evaluation?.macro_f1 || 0) * 100)}% F1 macro por participante`
              : 'Aún no hay un modelo dinámico aprobado. Captura ejemplos variados y entrénalo primero.'}
          </p>
          {sequenceModelStatus.dataset_outdated && (
            <p className="mt-1 text-xs text-amber-200">Hay capturas nuevas pendientes de evaluación; se usa la última versión aprobada.</p>
          )}
          <p className="mt-1 text-xs text-slate-400">Dataset: {sequenceSummary.sequences} secuencias, {sequenceSummary.participants} participantes anónimos, {(sequenceSummary.classes || []).length} señas.</p>
        </div>
        <button
          onClick={mode === 'DYNAMIC_CAPTURE' ? stopCapture : startDynamicPrediction}
          disabled={!isCameraActive || !apiStatus || (!sequenceModelStatus.model_ready && mode !== 'DYNAMIC_CAPTURE') || mode === 'PREDICTING_SEQUENCE' || mode === 'SAVING'}
          className={`rounded-xl px-4 py-2.5 text-sm font-black disabled:cursor-not-allowed disabled:opacity-40 ${mode === 'DYNAMIC_CAPTURE' ? 'bg-rose-600 text-white' : 'bg-violet-400 text-slate-950'}`}
        >
          {mode === 'DYNAMIC_CAPTURE' ? 'Finalizar prueba' : mode === 'PREDICTING_SEQUENCE' ? 'Reconociendo…' : 'Probar una seña'}
        </button>
      </div>
      {sequencePrediction && (
        <div className={`mt-3 rounded-xl border px-3 py-2 ${sequencePrediction.accepted ? 'border-emerald-400/30 bg-emerald-500/10' : 'border-amber-400/30 bg-amber-500/10'}`} role="status" aria-live="polite">
          <p className="font-black text-white">{sequencePrediction.accepted ? sequencePrediction.prediction : 'No estoy seguro'}</p>
          <p className="text-xs text-slate-300">Confianza: {Math.round(sequencePrediction.probability * 100)}%{!sequencePrediction.accepted && sequencePrediction.candidate ? ` · candidato: ${sequencePrediction.candidate}` : ''}</p>
        </div>
      )}
      {(mode === 'DYNAMIC_CAPTURE' || mode === 'PREDICTING_SEQUENCE') && (
        <div className="mt-3">
          <div className="h-2 overflow-hidden rounded-full border border-white/10 bg-slate-950">
            <div className="h-full bg-violet-300 transition-all" style={{ width: `${Math.min((captureElapsedMs / MAX_SEQUENCE_DURATION_MS) * 100, 100)}%` }} />
          </div>
          <p className="mt-2 text-xs text-slate-300">
            {mode === 'PREDICTING_SEQUENCE' ? 'Analizando la secuencia completa…' : `${captureCount} fotogramas · manos ${handsCount ? 'visibles' : 'buscando'} · rostro ${faceVisible ? 'visible' : 'buscando'} · torso ${poseVisible ? 'visible' : 'buscando'}`}
          </p>
        </div>
      )}
      <p className="mt-2 text-[11px] text-slate-400">La prueba se procesa y se descarta; no se añade al dataset. Si la confianza no supera el umbral, el sistema se abstiene.</p>
    </div>
  );
};

export default DynamicMode;

