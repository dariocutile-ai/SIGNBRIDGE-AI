// ============================================================
// Botones de control del panel de cámara
// Extraído de CameraPanel.jsx para mejorar mantenibilidad
// ============================================================
import { Camera, Cpu, Activity, GraduationCap } from 'lucide-react';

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
  if (isLocked || kioskMode) return null;

  return (
    <div className="grid grid-cols-2 gap-2 flex-none">
      {mode === 'CAPTURING' ? (
        <button onClick={stopCapture} className="col-span-2 bg-rose-600 text-white py-2.5 rounded-xl font-bold shadow-md relative overflow-hidden flex items-center justify-center transition-all">
          <div className="absolute left-0 top-0 h-full bg-rose-800 transition-all duration-150" style={{ width: `${captureCount}%` }}></div>
          <span className="relative z-10 flex items-center gap-2">
            <Activity className="w-5 h-5 animate-pulse text-white" />
            Grabando &apos;{captureLabel}&apos;: {captureCount} fotogramas (Clic para cancelar)
          </span>
        </button>
      ) : (
        <button onClick={() => setModal('PROMPT_SIGN')} disabled={!isCameraActive || !apiStatus || mode === 'ACADEMY'} className="bg-sky-600 text-white py-2.5 rounded-xl font-bold disabled:opacity-50"><Camera className="inline w-4 h-4 mr-2" />Nueva Seña</button>
      )}
      <button onClick={handleTrainModel} disabled={mode === 'CAPTURING' || !apiStatus || mode === 'ACADEMY'} className="bg-amber-600 text-white py-2.5 rounded-xl font-bold disabled:opacity-50"><Cpu className="inline w-4 h-4 mr-2" />Entrenar</button>

      <button onClick={togglePredictMode} disabled={!isCameraActive || mode === 'CAPTURING' || !apiStatus || mode === 'ACADEMY'} className={`${mode === 'PREDICTING' ? 'bg-rose-600' : 'bg-emerald-600'} text-white py-2.5 rounded-xl font-bold col-span-1 disabled:opacity-50 shadow-lg`}>
        {mode === 'PREDICTING' ? 'Detener reconocimiento' : 'Iniciar reconocimiento'}
      </button>

      <button onClick={toggleAcademyMode} disabled={!isCameraActive || mode === 'CAPTURING' || mode === 'PREDICTING' || !apiStatus} className={`${mode === 'ACADEMY' ? 'bg-rose-600' : 'bg-purple-600 hover:bg-purple-500'} text-white py-2.5 rounded-xl font-bold col-span-1 disabled:opacity-50 shadow-lg flex items-center justify-center gap-2 transition-colors`}>
        <GraduationCap className="w-5 h-5" /> {mode === 'ACADEMY' ? 'Salir' : 'Academia'}
      </button>

      <button onClick={() => setModal('CONFIRM_RESET')} disabled={mode === 'CAPTURING' || !apiStatus || mode === 'ACADEMY'} className="col-span-2 bg-slate-800 hover:bg-rose-900/50 text-rose-400 py-1.5 rounded-xl font-bold border border-slate-700 text-sm mt-1 transition-colors">
        Resetear Base de Datos (Modo 2 Manos)
      </button>
    </div>
  );
};

export default ControlButtons;

