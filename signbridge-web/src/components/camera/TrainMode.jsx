// ============================================================
// Panel de entrenamiento — modelo estático + modelo dinámico
// Extraído de CameraPanel.jsx para mejorar mantenibilidad
// ============================================================
import { Cpu, Activity, Trash2 } from 'lucide-react';
import { useCanAdminister } from '../../store/appStore';
import { ADMIN_ONLY_HINT } from '../../utils/roles';

const TrainMode = ({
  activeWorkflow,
  kioskMode,
  mode,
  modelStatus,
  modelAlgorithm,
  setModelAlgorithm,
  handleTrainModel,
  apiStatus,
  // Modelo dinámico (temporal)
  sequenceModelStatus,
  sequenceSummary,
  sequenceRecords,
  sequenceTrainingReady,
  isSequenceTraining,
  deletingSequenceId,
  developmentClasses,
  independentTestClasses,
  handleTrainSequenceModel,
  handleRollbackSequenceModel,
  handleDeleteSequence,
}) => {
  const canAdmin = useCanAdminister();

  if (activeWorkflow !== 'train' || kioskMode) return null;

  return (
    <>
      {/* Panel modelo estático */}
      <div className="mb-3 rounded-xl border border-amber-500/25 bg-amber-500/10 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 flex-none">
        <div>
          <h3 className="text-white font-black flex items-center gap-2"><Cpu className="w-5 h-5 text-amber-300" /> Entrenamiento del modelo</h3>
          <p className="text-xs text-slate-300 mt-1">Dataset actual: {modelStatus?.dataset_samples || 0} muestras, {modelStatus?.dataset_classes || 0} clases, balance {Math.round((modelStatus?.dataset_balance_ratio || 0) * 100)}%.</p>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <select value={modelAlgorithm} aria-label="Algoritmo del modelo" onChange={(e) => setModelAlgorithm(e.target.value)} className="rounded-xl border border-amber-500/25 bg-slate-950 px-3 py-3 text-sm font-black text-white outline-none">
            <option value="random_forest">Random Forest</option>
            <option value="tensorflow">TensorFlow</option>
            <option value="svm">SVM</option>
            <option value="mlp">MLP</option>
          </select>
          <button onClick={handleTrainModel} disabled={!apiStatus || mode === 'CAPTURING' || !canAdmin} title={canAdmin ? undefined : ADMIN_ONLY_HINT} className="rounded-xl bg-amber-500 px-4 py-3 font-black text-slate-950 disabled:opacity-40">
            Entrenar ahora
          </button>
        </div>
      </div>

      {/* Panel modelo temporal holístico */}
      <div className="mb-3 flex-none rounded-2xl border border-violet-500/25 bg-violet-500/[0.08] p-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h3 className="flex items-center gap-2 text-sm font-black text-white"><Activity className="h-5 w-5 text-violet-300" /> Modelo temporal holístico</h3>
            <p className="mt-1 text-xs text-slate-300">
              {sequenceModelStatus.model_ready
                ? sequenceModelStatus.evaluation?.independent_test
                  ? `Activo · F1 macro de prueba ${Math.round((sequenceModelStatus.evaluation?.macro_f1 || 0) * 100)}% · umbral configurable ${Math.round((sequenceModelStatus.minimum_macro_f1 || 0.85) * 100)}%`
                  : 'Hay un modelo cargado, pero su historial no acredita una prueba independiente por firmantes.'
                : 'Se requieren al menos 9 muestras y 3 firmantes por seña en desarrollo y prueba independiente. Es un mínimo operativo, no una prueba de precisión.'}
            </p>
            {!sequenceModelStatus.model_ready && (
              <p className="mt-1 text-xs text-violet-100/80">Para un primer piloto, apunta a unas 100 secuencias de prueba por seña con varios firmantes reservados. Una misma persona no puede estar en ambos grupos.</p>
            )}
            {sequenceModelStatus.dataset_outdated && (
              <p className="mt-1 text-xs text-amber-200">Hay capturas nuevas sin evaluar; la última versión aprobada sigue activa.</p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              {(sequenceSummary.classes || []).length ? sequenceSummary.classes.map((item) => {
                const development = developmentClasses.find((entry) => entry.label === item.label);
                const independentTest = independentTestClasses.find((entry) => entry.label === item.label);
                const ready = development?.sequences >= 9 && development?.participants >= 3
                  && independentTest?.sequences >= 9 && independentTest?.participants >= 3;
                return (
                  <span key={item.label} className={`rounded-lg border px-2.5 py-1 text-xs ${ready ? 'border-emerald-400/25 bg-emerald-500/10 text-emerald-100' : 'border-amber-400/25 bg-amber-500/10 text-amber-100'}`}>
                    {item.label}: desarrollo {development?.sequences || 0}/{development?.participants || 0} · prueba {independentTest?.sequences || 0}/{independentTest?.participants || 0}
                  </span>
                );
              }) : <span className="text-xs text-slate-400">Todavía no hay secuencias capturadas.</span>}
            </div>
            {sequenceSummary.partition_status === 'unavailable' && (
              <p className="mt-2 text-xs text-rose-200">No se pudieron descifrar los grupos de evaluación. Comprueba que siga configurada la clave original de secuencias.</p>
            )}
            {sequenceRecords.length > 0 && (
              <div className="mt-3 max-h-28 space-y-1 overflow-y-auto rounded-xl border border-white/10 bg-slate-950/40 p-2" aria-label="Grabaciones recientes">
                {sequenceRecords.slice(0, 6).map((sequence) => (
                  <div key={sequence.id} className="flex items-center justify-between gap-2 text-xs">
                    <span className="min-w-0 truncate text-slate-300">
                      <b className="text-white">{sequence.label}</b> · {sequence.frame_count} fotogramas · {(sequence.duration_ms / 1000).toFixed(1)} s
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteSequence(sequence)}
                      disabled={Boolean(deletingSequenceId) || !canAdmin}
                      title={canAdmin ? undefined : ADMIN_ONLY_HINT}
                      aria-label={`Eliminar muestra de ${sequence.label}`}
                      className="flex shrink-0 items-center gap-1 rounded-lg border border-rose-400/25 px-2 py-1 text-rose-200 disabled:opacity-40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      {deletingSequenceId === sequence.id ? 'Eliminando…' : 'Eliminar'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {(sequenceModelStatus.rollback_versions || []).length > 0 && (
              <button
                type="button"
                onClick={handleRollbackSequenceModel}
                disabled={!canAdmin || !apiStatus || isSequenceTraining || mode === 'CAPTURING' || mode === 'DYNAMIC_CAPTURE' || mode === 'SAVING'}
                className="rounded-xl border border-violet-300/40 px-4 py-3 text-sm font-black text-violet-100 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Volver a versión anterior
              </button>
            )}
            <button
              onClick={handleTrainSequenceModel}
              disabled={!canAdmin || !apiStatus || !sequenceTrainingReady || isSequenceTraining || mode === 'CAPTURING' || mode === 'DYNAMIC_CAPTURE' || mode === 'SAVING'}
              className="rounded-xl bg-violet-400 px-4 py-3 text-sm font-black text-slate-950 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {isSequenceTraining ? 'Validando y entrenando…' : sequenceModelStatus.model_ready ? 'Reentrenar modelo dinámico' : 'Entrenar modelo dinámico'}
            </button>
          </div>
        </div>
      </div>
    </>
  );
};

export default TrainMode;

