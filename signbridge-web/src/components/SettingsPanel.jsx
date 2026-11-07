import { Activity, Brain, Database, Eye, Moon, MonitorCog, PlayCircle, SlidersHorizontal, Sun, Volume2 } from 'lucide-react';
import Modal from '../ui/Modal';
import { useClosableModal } from '../ui/useClosableModal';
import { useThemeStore } from '../store/themeStore';
import { useCanAdminister } from '../store/appStore';
import { ADMIN_ONLY_HINT } from '../utils/roles';

const SETTINGS_SECTIONS = [
  {
    title: 'Reconocimiento',
    icon: Activity,
    settings: [
      { id: 'confidence_threshold', label: 'Umbral de confianza', type: 'slider', min: 50, max: 95, unit: '%' },
      { id: 'predict_interval', label: 'Velocidad de predicción', type: 'select', options: [{ label: 'Lenta (200ms)', value: 200 }, { label: 'Normal (120ms)', value: 120 }, { label: 'Rápida (80ms)', value: 80 }] },
      { id: 'hand_mode', label: 'Manos detectadas', type: 'select', options: [{ label: '1 mano', value: 1 }, { label: '2 manos', value: 2 }] },
      { id: 'stable_window', label: 'Ventana de estabilización', type: 'slider', min: 1, max: 7 },
    ],
  },
  {
    title: 'IA Multimodelo',
    icon: Brain,
    settings: [
      { id: 'ai_provider', label: 'Proveedor IA', type: 'select', options: [{ label: 'Automatico', value: 'auto' }, { label: 'Gemini', value: 'gemini' }, { label: 'Groq', value: 'groq' }, { label: 'OpenRouter', value: 'openrouter' }, { label: 'Offline', value: 'offline' }] },
      { id: 'ai_model', label: 'Modelo personalizado', type: 'text', placeholder: 'Usar modelo por defecto' },
      { id: 'offline_mode', label: 'Forzar modo offline', type: 'toggle' },
      { id: 'allow_external_ai', label: 'Permitir enviar texto del chat a proveedores externos', description: 'Requiere además habilitarlo en el backend. Desactívalo para usar solo el modo local.', type: 'toggle' },
      { id: 'voice_enabled', label: 'Respuestas habladas', type: 'toggle' },
    ],
  },
  {
    title: 'Apariencia',
    icon: Eye,
    settings: [
      { id: 'theme', label: 'Tema de interfaz', type: 'select', options: [{ label: 'General', value: 'general' }, { label: 'Banco', value: 'banco' }, { label: 'Hospital', value: 'hospital' }, { label: 'Seguridad', value: 'seguridad' }] },
      { id: 'high_contrast', label: 'Alto contraste', type: 'toggle' },
      { id: 'language', label: 'Idioma', type: 'select', options: [{ label: 'Español', value: 'es' }, { label: 'English', value: 'en' }] },
      { id: 'font_size', label: 'Tamaño de texto', type: 'select', options: [{ label: 'Normal', value: 'normal' }, { label: 'Grande', value: 'large' }, { label: 'Extra grande', value: 'xl' }] },
    ],
  },
  {
    title: 'Audio',
    icon: Volume2,
    settings: [
      { id: 'muted', label: 'Silenciar sonidos', type: 'toggle' },
      { id: 'tts_voice', label: 'Voz de síntesis', type: 'select', options: [{ label: 'Femenina', value: 'female' }, { label: 'Masculina', value: 'male' }, { label: 'Desactivada', value: 'off' }] },
      { id: 'tts_rate', label: 'Velocidad de voz', type: 'slider', min: 0.5, max: 2, step: 0.25 },
    ],
  },
  {
    title: 'Sistema',
    icon: MonitorCog,
    settings: [
      { id: 'idle_timeout', label: 'Tiempo de suspensión', type: 'select', options: [{ label: '30 segundos', value: 30000 }, { label: '1 minuto', value: 60000 }, { label: '5 minutos', value: 300000 }, { label: 'Nunca', value: 0 }] },
      { id: 'local_inference', label: 'Reconocer señas en este equipo', description: 'Ejecuta el modelo en el navegador: los landmarks no salen del equipo y funciona con menos latencia. Si falla, se usa el servidor.', type: 'toggle' },
      { id: 'auto_send_buffer', label: 'Envío automático de señas', type: 'toggle' },
      { id: 'show_landmarks', label: 'Mostrar esqueleto de mano', type: 'toggle' },
      { id: 'show_fps', label: 'Mostrar FPS y telemetría', type: 'toggle' },
    ],
  },
  {
    title: 'Datos y Privacidad',
    icon: Database,
    settings: [
      { id: 'log_predictions', label: 'Guardar log de predicciones', type: 'toggle' },
      { id: 'export_session', label: 'Exportar sesión actual', type: 'button' },
      { id: 'clear_chat_memory', label: 'Borrar memoria del chat', type: 'button', danger: true },
    ],
  },
];

const SettingsPanel = ({ settings, onChange, onClose, onAction }) => {
  const update = (id, value) => onChange({ ...settings, [id]: value });

  const renderControl = (setting) => {
    const value = settings[setting.id];
    if (setting.type === 'toggle') {
      return (
        <button
          type="button"
          onClick={() => update(setting.id, !value)}
          className={`h-7 w-12 rounded-full border p-1 transition-colors ${value ? 'border-sky-400 bg-sky-500' : 'border-slate-700 bg-slate-900'}`}
          aria-label={setting.label}
        >
          <span className={`block h-5 w-5 rounded-full bg-white transition-transform ${value ? 'translate-x-5' : ''}`} />
        </button>
      );
    }

    if (setting.type === 'slider') {
      return (
        <div className="flex min-w-[190px] items-center gap-3">
          <input
            type="range"
            min={setting.min}
            max={setting.max}
            step={setting.step || 1}
            value={value}
            onChange={(e) => update(setting.id, Number(e.target.value))}
            className="w-full accent-sky-400"
            aria-label={setting.label}
          />
          <span className="w-12 text-right text-xs font-black text-white">{value}{setting.unit || ''}</span>
        </div>
      );
    }

    if (setting.type === 'select') {
      return (
        <select
          value={value}
          onChange={(e) => {
            const option = setting.options.find((item) => String(item.value) === e.target.value);
            update(setting.id, option?.value ?? e.target.value);
          }}
          className="min-w-[170px] rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-bold text-white outline-none"
          aria-label={setting.label}
        >
          {setting.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      );
    }

    if (setting.type === 'text') {
      return (
        <input
          value={value || ''}
          onChange={(e) => update(setting.id, e.target.value)}
          placeholder={setting.placeholder || ''}
          className="min-w-[210px] rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-bold text-white outline-none placeholder:text-slate-600"
          aria-label={setting.label}
        />
      );
    }

    return (
      <button
        type="button"
        aria-label={`Ejecutar: ${setting.label}`}
        onClick={() => onAction?.(setting.id)}
        disabled={setting.id === 'clear_chat_memory' && !canAdmin}
        title={setting.id === 'clear_chat_memory' && !canAdmin ? ADMIN_ONLY_HINT : undefined}
        className={`rounded-xl px-3 py-2 text-sm font-black disabled:cursor-not-allowed disabled:opacity-40 ${setting.danger ? 'bg-rose-500/15 text-rose-200 border border-rose-500/25' : 'bg-sky-500 text-slate-950'}`}
      >
        Ejecutar
      </button>
    );
  };

  const { open, requestClose } = useClosableModal(onClose);
  const canAdmin = useCanAdminister();
  const colorScheme = useThemeStore((state) => state.scheme);
  const setColorScheme = useThemeStore((state) => state.setScheme);

  return (
    <Modal open={open} onClose={requestClose} title="Configuración" icon={SlidersHorizontal} description="Ajustes operativos de reconocimiento, interfaz, audio y privacidad." size="max-w-5xl">
      <section className="mb-4 flex flex-col gap-3 rounded-2xl border border-white/10 bg-slate-950/45 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-300"><Sun className="h-4 w-4 text-sky-300" aria-hidden="true" /> Tema de color</h3>
          <p className="mt-1 text-xs text-slate-400">«Sistema» sigue la preferencia de tu dispositivo. Se guarda solo en este navegador.</p>
        </div>
        <div className="inline-flex rounded-xl border border-white/10 bg-white/[0.03] p-1" role="radiogroup" aria-label="Tema de color">
          {[['system', 'Sistema', MonitorCog], ['light', 'Claro', Sun], ['dark', 'Oscuro', Moon]].map(([value, label, Icon]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={colorScheme === value}
              onClick={() => setColorScheme(value)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-bold transition-colors ${colorScheme === value ? 'bg-sky-400 text-slate-950' : 'text-slate-300 hover:text-white'}`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" /> {label}
            </button>
          ))}
        </div>
      </section>

    <div className="grid gap-4 lg:grid-cols-2">
      {SETTINGS_SECTIONS.map((section) => {
        const Icon = section.icon;
        return (
          <section key={section.title} className="rounded-2xl border border-white/10 bg-slate-950/45 p-4">
            <h3 className="mb-4 flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-300">
              <Icon className="h-4 w-4 text-sky-300" />
              {section.title}
            </h3>
            <div className="space-y-3">
              {section.settings.map((setting) => (
                <div key={setting.id} className="flex flex-col gap-2 rounded-xl border border-white/5 bg-white/[0.03] p-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <span className="text-sm font-bold text-slate-200">{setting.label}</span>
                    {setting.description && <p className="mt-1 max-w-lg text-xs leading-relaxed text-slate-400">{setting.description}</p>}
                  </div>
                  {renderControl(setting)}
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </div>
      <div className="mt-4 flex justify-end">
        <button type="button" onClick={() => { onAction?.('replay-tour'); requestClose(); }} className="btn-secondary !flex-row px-4">
          <PlayCircle className="h-4 w-4" aria-hidden="true" /> Ver el tutorial de nuevo
        </button>
      </div>
    </Modal>
  );
};

export default SettingsPanel;
