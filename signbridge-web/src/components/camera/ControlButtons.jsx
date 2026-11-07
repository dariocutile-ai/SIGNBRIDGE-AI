// ============================================================
// Botones de control del panel de cámara
// Jerarquía: 1 acción principal (reconocer), 3 secundarias, 1 destructiva discreta.
// ============================================================
import { Activity, Camera, Cpu, GraduationCap, Play, Square, Trash2 } from 'lucide-react';
import { useCanAdminister } from '../../store/appStore';
import { ADMIN_ONLY_HINT } from '../../utils/roles';

const ControlButtons = ({
  isLocked,
  kioskMode,
  mode,
  isCameraActive,
  apiStatus,
  captureLabel,
  captureCount,
  setModal,
  stopCapture,
  handleTrainModel,
  togglePredictMode,
  toggleAcademyMode,
}) => {
  const canAdmin = useCanAdminister();

  if (isLocked || kioskMode) return null;

  const busy = mode === 'CAPTURING';
  const predicting = mode === 'PREDICTING';
  const academy = mode === 'ACADEMY';

  return (
    <div className="flex flex-none flex-col gap-2">
      {busy ? (
        <button
          type="button"
          onClick={stopCapture}
          className="btn-primary btn-danger relative overflow-hidden"
          aria-label={`Cancelar grabación de ${captureLabel}`}
        >
          <span className="absolute inset-y-0 left-0 bg-rose-900/60 transition-all duration-150" style={{ width: `${captureCount}%` }} aria-hidden="true" />
          <span className="relative z-10 flex items-center justify-center gap-2">
            <Activity className="h-5 w-5 animate-pulse" aria-hidden="true" />
            Grabando &apos;{captureLabel}&apos;: {captureCount} fotogramas · clic para cancelar
          </span>
        </button>
      ) : (
        <button
          type="button"
          data-tour="recognize"
          onClick={togglePredictMode}
          disabled={!isCameraActive || !apiStatus || academy}
          aria-pressed={predicting}
          className={`btn-primary ${predicting ? 'btn-danger' : ''}`}
        >
          {predicting ? <Square className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
          {predicting ? 'Detener reconocimiento' : 'Iniciar reconocimiento'}
        </button>
      )}

      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => setModal('PROMPT_SIGN')}
          disabled={!isCameraActive || !apiStatus || academy || busy || predicting}
          className="btn-secondary"
        >
          <Camera className="h-4 w-4" aria-hidden="true" />
          <span>Nueva seña</span>
        </button>
        <button
          type="button"
          onClick={handleTrainModel}
          disabled={busy || !apiStatus || academy || !canAdmin}
          title={canAdmin ? undefined : ADMIN_ONLY_HINT}
          className="btn-secondary"
        >
          <Cpu className="h-4 w-4" aria-hidden="true" />
          <span>Entrenar</span>
        </button>
        <button
          type="button"
          onClick={toggleAcademyMode}
          disabled={!isCameraActive || busy || predicting || !apiStatus}
          aria-pressed={academy}
          className={`btn-secondary ${academy ? 'btn-secondary-active' : ''}`}
        >
          <GraduationCap className="h-4 w-4" aria-hidden="true" />
          <span>{academy ? 'Salir' : 'Academia'}</span>
        </button>
      </div>

      <button
        type="button"
        onClick={() => setModal('CONFIRM_RESET')}
        disabled={busy || !apiStatus || academy || !canAdmin}
        title={canAdmin ? undefined : ADMIN_ONLY_HINT}
        className="btn-quiet-danger"
      >
        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
        Resetear base de datos (modo 2 manos)
      </button>
    </div>
  );
};

export default ControlButtons;
