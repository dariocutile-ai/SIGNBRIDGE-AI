import { CalendarClock, KeyRound, ShieldCheck, UserCircle } from 'lucide-react';
import Modal from '../ui/Modal';
import { useClosableModal } from '../ui/useClosableModal';
import { useAppStore } from '../store/appStore';
import { ROLE_LABELS } from '../utils/roles';

const ProfilePanel = ({ operator, sessionStartedAt, stats, onClose, onLogout }) => {
  const { open, requestClose } = useClosableModal(onClose);
  const role = useAppStore((state) => state.operatorRole);
  return (
    <Modal open={open} onClose={requestClose} title={operator || 'Operador'} description={role ? `Perfil de sesión · ${ROLE_LABELS[role] || role}` : 'Perfil de sesión'} icon={UserCircle} size="max-w-lg">
    <div className="space-y-4">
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
        <button onClick={requestClose} className="flex-1 px-4 py-3 text-sm font-black border rounded-xl border-white/10 text-slate-200">
          Volver
        </button>
        <button onClick={onLogout} className="flex-1 px-4 py-3 text-sm font-black text-white rounded-xl bg-rose-600">
          Cerrar sesión
        </button>
      </div>
  
      <div className="flex items-center gap-2 text-xs text-slate-500">
        <ShieldCheck className="w-4 h-4 text-sky-300" /> Sesión protegida con token JWT local.
      </div>
    </div>
    </Modal>
  );
};

export default ProfilePanel;
