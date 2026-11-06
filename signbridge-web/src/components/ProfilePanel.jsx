import { CalendarClock, KeyRound, ShieldCheck, UserCircle, X } from 'lucide-react';
import { motion } from 'framer-motion';

const ProfilePanel = ({ operator, sessionStartedAt, stats, onClose, onLogout }) => (
  <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4 backdrop-blur-xl">
    <motion.section
      initial={{ opacity: 0, y: 18, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      className="w-full max-w-lg overflow-hidden panel-surface rounded-2xl"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-title"
    >
      <header className="flex items-start justify-between gap-4 px-5 py-4 border-b border-white/10">
        <div className="flex items-center gap-3">
          <div className="flex items-center justify-center w-12 h-12 border rounded-2xl border-sky-500/25 bg-sky-500/10">
            <UserCircle className="h-7 w-7 text-sky-300" />
          </div>
          <div>
            <h2 id="profile-title" className="text-xl font-black text-white">{operator || 'Operador'}</h2>
            <p className="text-sm text-slate-400">Perfil de sesión</p>
          </div>
        </div>
        <button aria-label="Cerrar perfil" onClick={onClose} className="icon-button control-button text-slate-300">
          <X className="w-4 h-4" />
        </button>
      </header>

      <div className="p-5 space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
            <p className="text-xs font-bold uppercase text-slate-500">Predicciones</p>
            <p className="mt-2 text-2xl font-black text-white">{stats?.total_predictions || 0}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
            <p className="text-xs font-bold uppercase text-slate-500">Confianza media</p>
            <p className="mt-2 text-2xl font-black text-white">{stats?.confidence_avg ?? 'N/D'}{stats?.confidence_avg != null ? '%' : ''}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
            <p className="text-xs font-bold uppercase text-slate-500">Top seña</p>
            <p className="mt-2 text-2xl font-black text-white truncate">{stats?.top_sign || 'N/A'}</p>
          </div>
        </div>

        <div className="p-4 border rounded-xl border-white/10 bg-slate-950/45">
          <div className="flex items-center gap-2 text-sm font-black text-slate-200">
            <CalendarClock className="w-4 h-4 text-emerald-300" /> Turno iniciado
          </div>
          <p className="mt-2 text-sm text-slate-400">{sessionStartedAt}</p>
        </div>

        <div className="p-4 border rounded-xl border-white/10 bg-slate-950/45">
          <div className="flex items-center gap-2 text-sm font-black text-slate-200">
            <KeyRound className="w-4 h-4 text-amber-300" /> Credenciales
          </div>
          <p className="mt-2 text-sm text-slate-400">El cambio de PIN queda reservado para el administrador institucional.</p>
        </div>

        <div className="flex gap-3">
          <button onClick={onClose} className="flex-1 px-4 py-3 text-sm font-black border rounded-xl border-white/10 text-slate-200">
            Volver
          </button>
          <button onClick={onLogout} className="flex-1 px-4 py-3 text-sm font-black text-white rounded-xl bg-rose-500">
            Cerrar sesión
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-500">
          <ShieldCheck className="w-4 h-4 text-sky-300" /> Sesión protegida con token JWT local.
        </div>
      </div>
    </motion.section>
  </div>
);

export default ProfilePanel;
