/** Marcador de carga con brillo suave (se detiene con "reducir movimiento"). */
export const Skeleton = ({ className = '', ...props }) => (
  <div className={`skeleton ${className}`} aria-hidden="true" {...props} />
);

export const SkeletonCard = ({ lines = 2 }) => (
  <div className="rounded-2xl border border-white/10 bg-slate-950/40 p-4">
    <Skeleton className="h-3 w-24" />
    <Skeleton className="mt-4 h-8 w-32" />
    {Array.from({ length: lines - 1 }).map((_, index) => <Skeleton key={index} className="mt-3 h-3 w-40" />)}
  </div>
);

export default Skeleton;
