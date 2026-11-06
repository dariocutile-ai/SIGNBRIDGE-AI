// ============================================================
// Asistente de captura — formulario + barra de progreso
// Extraído de CameraPanel.jsx para mejorar mantenibilidad
// ============================================================
import { ClipboardCheck } from 'lucide-react';
import { MAX_SEQUENCE_DURATION_MS } from './constants';

const CaptureAssistant = ({
  activeWorkflow,
  kioskMode,
  captureAssistantCollapsed,
  setCaptureAssistantCollapsed,
  mode,
  captureLabel,
  captureCount,
  captureElapsedMs,
  promptInput,
  setPromptInput,
  participantCode,
  setParticipantCode,
  captureDatasetSplit,
  setCaptureDatasetSplit,
  captureConsent,
  setCaptureConsent,
  confirmStartCapture,
  stopCapture,
  isCameraActive,
  apiStatus,
  handsCount,
  faceVisible,
  poseVisible,
}) => {
  if (activeWorkflow !== 'capture' || kioskMode) return null;

  return (
    <div className={`camera-capture-assistant mb-3 rounded-2xl border border-sky-500/20 bg-sky-500/[0.07] p-3 flex-none shadow-sm ${captureAssistantCollapsed ? 'is-collapsed' : ''}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="flex items-center gap-2 text-sm font-bold text-white">
            <ClipboardCheck className="w-5 h-5 text-sky-300" /> Asistente de captura
          </h3>
          {captureAssistantCollapsed ? (
            <p className="mt-1 truncate text-xs text-slate-300">
              {captureLabel || promptInput || 'Completa los datos de la seña'}
              {participantCode ? ` · ${participantCode}` : ''}
              {captureConsent ? ' · Consentimiento aceptado' : ''}
            </p>
          ) : (
            <p className="camera-capture-steps mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-400">
              <span><b>1</b> Pon cabeza, torso y manos en el marco</span>
              <span><b>2</b> Escribe la seña y un código anónimo</span>
              <span><b>3</b> Inicia, ejecuta una seña completa y finaliza</span>
            </p>
          )}
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
          <span className={`text-xs font-black rounded-full border px-3 py-1 ${mode === 'CAPTURING' ? 'border-rose-400 text-rose-200 bg-rose-500/10' : 'border-slate-600 text-slate-300 bg-slate-900/70'}`}>
            {mode === 'CAPTURING' ? `${captureCount} fotogramas · ${(captureElapsedMs / 1000).toFixed(1)} s` : mode === 'SAVING' ? 'Guardando cifrado…' : 'Listo'}
          </span>
          {mode === 'CAPTURING' && captureAssistantCollapsed && (
            <button type="button" onClick={stopCapture} className="rounded-lg border border-rose-400/40 bg-rose-500/10 px-3 py-1 text-xs font-bold text-rose-200">Finalizar</button>
          )}
          <button
            type="button"
            aria-expanded={!captureAssistantCollapsed}
            onClick={() => setCaptureAssistantCollapsed((collapsed) => !collapsed)}
            className="rounded-lg border border-sky-300/25 bg-slate-950/40 px-3 py-1.5 text-xs font-bold text-sky-100 hover:bg-sky-400/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300"
          >
            {captureAssistantCollapsed ? 'Mostrar guía' : 'Minimizar'}
          </button>
        </div>
      </div>
      {!captureAssistantCollapsed && (
        <div id="capture-assistant-details">
          {mode !== 'CAPTURING' && mode !== 'SAVING' && (
            <div className="mt-3 flex flex-col gap-2">
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  value={promptInput}
                  onChange={(e) => setPromptInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && confirmStartCapture()}
                  placeholder="Nombre de la seña: HOLA, GRACIAS..."
                  maxLength={80}
                  className="camera-capture-input min-w-0 flex-1 rounded-xl border border-white/10 bg-slate-950/70 px-4 py-2.5 font-bold uppercase text-white outline-none placeholder:font-semibold placeholder:text-slate-400 focus:border-sky-400"
                />
                <input
                  type="text"
                  value={participantCode}
                  onChange={(e) => setParticipantCode(e.target.value.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32))}
                  onKeyDown={(e) => e.key === 'Enter' && confirmStartCapture()}
                  placeholder="Código anónimo del participante"
                  minLength={3}
                  maxLength={32}
                  autoComplete="off"
                  className="camera-capture-input min-w-0 flex-1 rounded-xl border border-white/10 bg-slate-950/70 px-4 py-2.5 font-bold text-white outline-none placeholder:font-semibold placeholder:text-slate-400 focus:border-sky-400"
                />
              </div>
              <label className="flex flex-col gap-1 text-xs font-semibold text-slate-300 sm:max-w-xl">
                Grupo del firmante
                <select
                  value={captureDatasetSplit}
                  onChange={(event) => setCaptureDatasetSplit(event.target.value)}
                  className="rounded-xl border border-white/10 bg-slate-950/70 px-3 py-2.5 text-sm text-white outline-none focus:border-sky-400"
                >
                  <option value="development">Desarrollo: entrenamiento y validacion por firmante</option>
                  <option value="independent_test">Prueba final: firmantes reservados, fuera del entrenamiento</option>
                </select>
              </label>
              <label className="flex items-start gap-2 text-xs text-slate-300">
                <input type="checkbox" checked={captureConsent} onChange={(event) => setCaptureConsent(event.target.checked)} className="mt-0.5 accent-sky-400" />
                <span>Autorizo guardar los puntos de manos, rostro y postura en el grupo indicado para entrenar o evaluar el reconocimiento. El video no se guarda; usa un código anónimo, no un nombre.</span>
              </label>
              <button onClick={confirmStartCapture} disabled={!isCameraActive || !apiStatus || !promptInput.trim() || !participantCode.trim() || !captureConsent || mode === 'SAVING'} className="camera-capture-button self-start rounded-xl bg-sky-500 px-4 py-2.5 font-bold text-slate-950 disabled:opacity-40">
                Iniciar grabación
              </button>
            </div>
          )}
          {mode === 'CAPTURING' && (
            <div className="mt-3">
              <div className="h-2 rounded-full bg-slate-900 overflow-hidden border border-white/10">
                <div className="h-full bg-sky-400 transition-all" style={{ width: `${Math.min((captureElapsedMs / MAX_SEQUENCE_DURATION_MS) * 100, 100)}%` }} />
              </div>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-300">
                <span>Manos: {handsCount > 0 ? `${handsCount} visibles` : 'buscando'}</span>
                <span>Rostro: {faceVisible ? 'visible' : 'buscando'}</span>
                <span>Torso: {poseVisible ? 'visible' : 'buscando'}</span>
                <button onClick={stopCapture} className="rounded-lg border border-rose-400/40 bg-rose-500/10 px-3 py-1 font-bold text-rose-200">Finalizar grabación</button>
              </div>
              <p className="mt-1 text-[11px] text-slate-400">Máximo 8 segundos. Si faltan manos, rostro o torso, se descartará la captura.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default CaptureAssistant;

