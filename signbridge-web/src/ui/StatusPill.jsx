const TONES = {
  good: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200',
  warn: 'border-amber-300/30 bg-amber-300/10 text-amber-200',
  bad: 'border-rose-400/30 bg-rose-400/10 text-rose-200',
  idle: 'border-white/10 bg-white/5 text-slate-300',
};
const DOTS = { good: 'bg-emerald-400', warn: 'bg-amber-300', bad: 'bg-rose-400', idle: 'bg-slate-500' };

/** Estado con punto (el halo pulsa solo si `live`). */
const StatusPill = ({ tone = 'idle', label, value, live = false, icon: Icon }) => (
  <div className={`inline-flex min-w-0 items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-bold ${TONES[tone]}`}>
    <span className="relative flex h-2 w-2 flex-none" aria-hidden="true">
      {live && <span className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-60 ${DOTS[tone]}`} />}
      <span className={`relative inline-flex h-2 w-2 rounded-full ${DOTS[tone]}`} />
    </span>
    {Icon && <Icon className="h-3.5 w-3.5 flex-none" aria-hidden="true" />}
    <span className="truncate text-slate-400">{label}</span>
    {value && <span className="truncate text-white">{value}</span>}
  </div>
);

export default StatusPill;
