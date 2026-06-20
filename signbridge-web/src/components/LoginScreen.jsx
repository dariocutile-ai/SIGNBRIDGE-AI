import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Fingerprint,
  Hand,
  HelpCircle,
  Loader2,
  Lock,
  ShieldCheck,
  User,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { apiService } from '../services/api';

const LoginScreen = ({ onLogin }) => {
  const [operatorId, setOperatorId] = useState('admin');
  const [password, setPassword] = useState('signbridge2026');
  const [isLoading, setIsLoading] = useState(false);
  const [backendOnline, setBackendOnline] = useState(false);
  const [backendChecked, setBackendChecked] = useState(false);
  const [error, setError] = useState('');
  const [showHelp, setShowHelp] = useState(false);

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
    if (!operatorId.trim() || !password.trim()) {
      setError('Completa todos los campos.');
      return;
    }

    setIsLoading(true);
    setError('');
    try {
      const data = await apiService.login(operatorId.trim(), password.trim());
      localStorage.setItem('signbridge_token', data.access_token);
      localStorage.setItem('signbridge_operator', data.operator);
      onLogin(data.operator);
    } catch (err) {
      setError(err.message || 'Error de conexión con el servidor.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="app-shell h-screen w-screen bg-slate-950 flex items-center justify-center relative overflow-hidden font-sans p-4 sm:p-8">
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
                    Para una demo local usa admin / signbridge2026. En producción, el administrador de la institución debe reiniciar el PIN desde el panel de operadores.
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
        <section className="hidden lg:flex flex-col justify-between min-h-[620px] p-10 border-r border-white/10">
          <div>
            <div className="brand-mark h-12 w-12 rounded-2xl flex items-center justify-center text-slate-950 mb-8">
              <Hand className="w-6 h-6" />
            </div>
            <p className="text-xs font-bold uppercase tracking-[0.28em] text-sky-300 mb-4">SignBridge AI</p>
            <h1 className="text-4xl font-black text-white tracking-tight leading-tight max-w-md">
              Puesto de traducción LSBO para atención asistida.
            </h1>
            <p className="text-slate-400 mt-5 max-w-md leading-relaxed">
              Acceso seguro del operador al visor de inferencia, chat inteligente y herramientas de captura del modelo local.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3">
            {['Privado', 'MediaPipe', 'JWT'].map((item) => (
              <div key={item} className="rounded-2xl bg-slate-950/60 border border-white/10 p-4">
                <p className="text-2xl font-black text-white">{item}</p>
                <p className="text-xs text-slate-500 mt-1">{item === 'JWT' ? 'sesión segura' : item === 'Privado' ? 'procesamiento local' : 'tracking de manos'}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="p-6 sm:p-10 flex flex-col justify-center min-h-[620px]">
          <div className="mb-8">
            <div className="flex items-center justify-between mb-8">
              <div className="lg:hidden brand-mark h-11 w-11 rounded-2xl flex items-center justify-center text-slate-950">
                <Hand className="w-5 h-5" />
              </div>
              <div className={`ml-auto flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-bold ${backendOnline ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300' : 'border-rose-500/25 bg-rose-500/10 text-rose-300'}`}>
                {backendOnline ? <Wifi className="w-4 h-4" /> : <WifiOff className="w-4 h-4" />}
                {backendLabel}
              </div>
            </div>

            <h2 className="text-3xl font-black text-white tracking-tight">Acceso del operador</h2>
            <p className="text-sm text-slate-400 mt-2">Ingresa tus datos para abrir la consola de traducción.</p>
          </div>

          <form onSubmit={handleLogin} className="space-y-5">
            <div>
              <label className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2 block">ID de operador</label>
              <div className="relative">
                <User className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500 w-5 h-5" />
                <input
                  type="text"
                  value={operatorId}
                  onChange={(e) => setOperatorId(e.target.value)}
                  placeholder="Ej: OP-9482"
                  autoComplete="username"
                  className="w-full bg-slate-950/60 border border-slate-700/80 focus:border-sky-400 rounded-2xl pl-12 pr-4 py-4 text-white outline-none transition-all placeholder:text-slate-600"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2 block">PIN de sesión</label>
              <div className="relative">
                <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500 w-5 h-5" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="PIN seguro"
                  autoComplete="current-password"
                  className="w-full bg-slate-950/60 border border-slate-700/80 focus:border-sky-400 rounded-2xl pl-12 pr-4 py-4 text-white outline-none transition-all placeholder:text-slate-600"
                />
              </div>
            </div>

            {error && (
              <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-rose-300 text-sm font-bold">
                {error}
              </motion.p>
            )}

            <button
              type="submit"
              disabled={isLoading || !backendOnline}
              className="w-full bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 font-black py-4 rounded-2xl shadow-[0_18px_38px_rgba(14,165,233,0.28)] transition-all flex items-center justify-center gap-2"
            >
              {isLoading ? (
                <><Loader2 className="w-5 h-5 animate-spin" /> Verificando...</>
              ) : (
                <><Fingerprint className="w-5 h-5" /> Autorizar acceso <ArrowRight className="w-5 h-5" /></>
              )}
            </button>
          </form>

          <div className="mt-5 flex flex-wrap gap-2">
            <span className="rounded-full border border-sky-500/25 bg-sky-500/10 px-3 py-1.5 text-xs font-bold text-sky-200">Operador: admin</span>
            <span className="rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-200">PIN: signbridge2026</span>
            <button onClick={() => setShowHelp(true)} type="button" className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-bold text-slate-300 inline-flex items-center gap-1">
              <HelpCircle className="w-3.5 h-3.5" /> ¿Olvidaste tu PIN?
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
    </div>
  );
};

export default LoginScreen;
