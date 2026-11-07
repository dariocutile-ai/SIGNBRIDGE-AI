import { useEffect, useState } from 'react';
import BrandMark from './BrandMark';
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  Fingerprint,
  HelpCircle,
  Loader2,
  Lock,
  ScanEye,
  ShieldCheck,
  User,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { apiService } from '../services/api';

const LoginScreen = ({ onLogin }) => {
  const [operatorId, setOperatorId] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [backendOnline, setBackendOnline] = useState(false);
  const [backendChecked, setBackendChecked] = useState(false);
  const [error, setError] = useState('');
  const [showHelp, setShowHelp] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let timerId = null;
    let offlineDelay = 1000;

    const scheduleNextCheck = (delay) => {
      timerId = window.setTimeout(checkBackend, delay);
    };

    async function checkBackend() {
      const status = await apiService.checkStatus();
      if (cancelled) return;

      setBackendChecked(true);
      setBackendOnline(status);

      if (status) {
        offlineDelay = 1000;
        scheduleNextCheck(5000);
        return;
      }

      const delay = offlineDelay;
      offlineDelay = Math.min(offlineDelay * 2, 30000);
      scheduleNextCheck(delay);
    }

    checkBackend();

    return () => {
      cancelled = true;
      if (timerId) window.clearTimeout(timerId);
    };
  }, []);

  const backendLabel = backendOnline
    ? 'Backend conectado'
    : backendChecked
      ? 'Backend offline'
      : 'Iniciando backend...';

  const handleLogin = async (e) => {
    e.preventDefault();
    if (!operatorId.trim() || !password) {
      setError('Completa todos los campos.');
      return;
    }

    setIsLoading(true);
    setError('');
    try {
      const data = await apiService.login(operatorId.trim(), password);
      onLogin(data.operator, data.access_token);
    } catch (err) {
      setError(err.message || 'Error de conexión con el servidor.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <main className="app-shell h-screen w-screen bg-slate-950 flex items-center justify-center relative overflow-hidden font-sans p-4 sm:p-8">
      <div className="absolute inset-0 subtle-grid opacity-40 pointer-events-none" />

      <AnimatePresence>
        {showHelp && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pin-help-title"
          >
            <motion.section
              initial={{ scale: 0.96, y: 12 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.96, y: 12 }}
              className="panel-surface w-full max-w-md rounded-2xl p-6"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 id="pin-help-title" className="text-xl font-black text-white">Recuperación de PIN</h2>
                  <p className="mt-2 text-sm leading-relaxed text-slate-400">
                    Solicita al administrador local que configure o restablezca tus credenciales de operador.
                  </p>
                </div>
                <button aria-label="Cerrar ayuda de PIN" onClick={() => setShowHelp(false)} className="icon-button control-button text-slate-300">
                  <X className="h-4 w-4" />
                </button>
              </div>
            </motion.section>
          </motion.div>
        )}
      </AnimatePresence>

      <motion.div
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: 'easeOut' }}
        className="relative z-10 w-full max-w-5xl panel-surface rounded-[2rem] overflow-hidden grid lg:grid-cols-[1.05fr_0.95fr]"
      >
        <section className="login-hero hidden lg:flex flex-col justify-between min-h-[620px] p-10 border-r border-white/10">
          <svg className="login-arch" viewBox="0 0 400 260" fill="none" stroke="currentColor" aria-hidden="true" focusable="false">
            <path d="M-20 230C60 20 340 20 420 230" strokeWidth="2" />
            <path d="M20 230C90 60 310 60 380 230" strokeWidth="1.2" opacity="0.6" />
            <path d="M-20 236h440" strokeWidth="2" />
            {[70, 120, 170, 230, 280, 330].map((x) => (
              <path key={x} d={`M${x} ${236 - Math.round(150 * Math.sin((x / 400) * Math.PI))}V236`} strokeWidth="1" opacity="0.45" />
            ))}
          </svg>

          <div className="relative">
            <div className="brand-mark h-12 w-12 rounded-2xl flex items-center justify-center text-slate-950 mb-8">
              <BrandMark className="h-7 w-7" />
            </div>
            <p className="text-xs font-bold uppercase tracking-[0.28em] text-sky-300 mb-4">SignBridge AI</p>
            <h1 className="text-4xl font-black text-white tracking-tight leading-tight max-w-md">
              Un puente entre quien firma y quien escucha.
            </h1>
            <p className="text-slate-300 mt-5 max-w-md leading-relaxed">
              Puesto de traducción asistida de Lengua de Señas Boliviana: visor de inferencia, chat con intérprete 3D y herramientas de captura del modelo local.
            </p>
          </div>

          <ul className="relative grid gap-3">
            {[
              [ScanEye, 'La cámara se procesa en tu navegador', 'El video no se envía al servidor; solo viajan puntos de las manos.'],
              [ShieldCheck, 'Sesión firmada y en memoria', 'Autenticación JWT con límites de intentos y cierre al recargar.'],
            ].map(([Icon, title, text]) => (
              <li key={title} className="flex items-start gap-3 rounded-2xl border border-white/10 bg-slate-950/55 p-4">
                <span className="mt-0.5 flex h-9 w-9 flex-none items-center justify-center rounded-xl bg-sky-400/10 text-sky-300">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <span>
                  <span className="block text-sm font-extrabold text-white">{title}</span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-slate-400">{text}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="p-6 sm:p-10 flex flex-col justify-center min-h-[620px]">
          <div className="mb-8">
            <div className="flex items-center justify-between mb-8">
              <div className="lg:hidden brand-mark h-11 w-11 rounded-2xl flex items-center justify-center text-slate-950">
                <BrandMark className="h-6 w-6" />
              </div>
              <div className={`ml-auto flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-bold ${backendOnline ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300' : 'border-rose-500/25 bg-rose-500/10 text-rose-300'}`}>
                {backendOnline ? <Wifi className="w-4 h-4" /> : <WifiOff className="w-4 h-4" />}
                {backendLabel}
              </div>
            </div>

            {/* En pantallas pequeñas el titular grande no se muestra; este encabezado de nivel 1 sigue disponible para lectores de pantalla. */}
            <h1 className="sr-only lg:hidden">SignBridge AI: acceso del operador</h1>
            <h2 className="text-3xl font-black text-white tracking-tight">Acceso del operador</h2>
            <p className="text-sm text-slate-400 mt-2">Ingresa tus datos para abrir la consola de traducción.</p>
          </div>

          <form onSubmit={handleLogin} className="space-y-5">
            <div>
              <label htmlFor="operator-id" className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2 block">ID de operador</label>
              <div className="relative">
                <User className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500 w-5 h-5" />
                <input
                  type="text"
                  id="operator-id"
                  value={operatorId}
                  onChange={(e) => setOperatorId(e.target.value)}
                  placeholder="Ej: OP-9482"
                  autoComplete="username"
                  required
                  className="w-full bg-slate-950/60 border border-slate-700/80 focus:border-sky-400 rounded-2xl pl-12 pr-4 py-4 text-white outline-none transition-all placeholder:text-slate-600"
                />
              </div>
            </div>

            <div>
              <label htmlFor="operator-password" className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2 block">Contraseña de sesión</label>
              <div className="relative">
                <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500 w-5 h-5" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  id="operator-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="PIN seguro"
                  autoComplete="current-password"
                  required
                  className="w-full bg-slate-950/60 border border-slate-700/80 focus:border-sky-400 rounded-2xl pl-12 pr-14 py-4 text-white outline-none transition-all placeholder:text-slate-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  aria-pressed={showPassword}
                  className="absolute right-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-white/5 hover:text-white"
                >
                  {showPassword ? <EyeOff className="h-5 w-5" aria-hidden="true" /> : <Eye className="h-5 w-5" aria-hidden="true" />}
                </button>
              </div>
            </div>

            {error && (
              <motion.p role="alert" aria-live="assertive" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="flex items-start gap-2 rounded-xl border border-rose-400/25 bg-rose-500/10 px-3 py-2.5 text-sm font-bold text-rose-200">
                <AlertCircle className="mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
                {error}
              </motion.p>
            )}

            <button
              type="submit"
              disabled={isLoading || !backendOnline}
              className="btn-primary w-full"
            >
              {isLoading ? (
                <><Loader2 className="w-5 h-5 animate-spin" /> Verificando...</>
              ) : (
                <><Fingerprint className="w-5 h-5" /> Autorizar acceso <ArrowRight className="w-5 h-5" /></>
              )}
            </button>
          </form>

          <div className="mt-5 flex flex-wrap gap-2">
            <button onClick={() => setShowHelp(true)} type="button" className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-bold text-slate-300 inline-flex items-center gap-1">
              <HelpCircle className="w-3.5 h-3.5" /> ¿Necesitas ayuda con tu acceso?
            </button>
          </div>

          <div className="mt-8 flex items-center gap-3 rounded-2xl border border-white/10 bg-slate-950/40 p-4">
            <ShieldCheck className="w-5 h-5 text-emerald-300 flex-none" />
            <p className="text-xs leading-relaxed text-slate-400">
              Consola local para captura, entrenamiento e inferencia. Versión LSBO v2.1.
            </p>
          </div>
        </section>
      </motion.div>
    </main>
  );
};

export default LoginScreen;
