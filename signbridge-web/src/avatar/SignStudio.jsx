import { useEffect, useMemo, useState } from 'react';
import { BadgeCheck, Circle, Clapperboard, Eye, Play, Save, Square, Trash2, TriangleAlert, Video, X } from 'lucide-react';
import Modal from '../ui/Modal';
import { useClosableModal } from '../ui/useClosableModal';
import StatusPill from '../ui/StatusPill';
import AvatarViewer3D from './AvatarViewer3D';
import { compileClip } from './clipPlayer';
import { useAvatarClipMutations, useAvatarClipsQuery } from '../api/queries';
import { analyzeKeys, buildClipRequest, normalizeGloss, trimKeys } from './recording';
import { useSignRecorder } from './useSignRecorder';
import { useAppStore, useCanAdminister } from '../store/appStore';
import { ADMIN_ONLY_HINT, roleAllows } from '../utils/roles';

const inputClass = 'w-full rounded-xl border border-white/10 bg-slate-950/50 px-3 py-2 text-sm font-semibold text-white outline-none placeholder:text-slate-500 focus:border-sky-400';

const Field = ({ id, label, hint, children }) => (
  <div>
    <label htmlFor={id} className="mb-1 block text-xs font-black uppercase tracking-wide text-slate-300">{label}</label>
    {children}
    {hint && <p className="mt-1 text-[11px] text-slate-400">{hint}</p>}
  </div>
);

const SignStudio = ({ onClose }) => {
  const { open, requestClose } = useClosableModal(onClose);
  const role = useAppStore((state) => state.operatorRole);
  const canRecord = roleAllows(role, 'operator');
  const canAdmin = useCanAdminister();

  const clipsQuery = useAvatarClipsQuery();
  const clips = clipsQuery.data ?? [];
  const libraryError = clipsQuery.error?.message || '';
  const mutations = useAvatarClipMutations();

  const [swap, setSwap] = useState(false);
  const recorder = useSignRecorder({ swapSides: swap });
  const [form, setForm] = useState({ gloss: '', label: '', signer: '', consent: false });
  const [range, setRange] = useState([0, 0]);
  const [playRequest, setPlayRequest] = useState(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState({ type: '', text: '' });
  const [validating, setValidating] = useState({ id: null, name: '' });
  const [deletingId, setDeletingId] = useState(null);

  const reviewKeys = recorder.result?.keys;
  useEffect(() => {
    if (reviewKeys) setRange([0, reviewKeys.length - 1]);
  }, [reviewKeys]);

  const trimmed = useMemo(() => (
    reviewKeys ? trimKeys(reviewKeys, reviewKeys[range[0]]?.t ?? 0, reviewKeys[range[1]]?.t ?? 0) : []
  ), [reviewKeys, range]);
  const analysis = useMemo(() => analyzeKeys(trimmed), [trimmed]);

  const previewTrimmed = () => {
    if (!trimmed.length) return;
    const duration = trimmed[trimmed.length - 1].t;
    setPlayRequest({ id: `${Date.now()}`, clip: { ...compileClip({ gloss: 'VISTA_PREVIA', duration, keys: trimmed }), label: 'Vista previa' } });
  };

  const playSaved = (clip) => {
    setPlayRequest({ id: `${Date.now()}`, clip: { ...compileClip({ gloss: clip.gloss, duration: clip.duration, keys: clip.keys }), label: clip.label || clip.gloss } });
  };

  const glossName = normalizeGloss(form.gloss);
  const canSave = recorder.phase === 'review' && glossName && form.consent && analysis.duration >= 0.3 && !saving;

  const handleSave = async () => {
    setMessage({ type: '', text: '' });
    setSaving(true);
    try {
      await mutations.save.mutateAsync(buildClipRequest({ gloss: form.gloss, label: form.label, keys: trimmed, signerCode: form.signer, consent: form.consent }));
      setMessage({ type: 'ok', text: `«${glossName}» guardada como borrador. Una persona que firme LSBO debe validarla antes de darla por correcta.` });
      recorder.cancel();
      setForm((previous) => ({ ...previous, gloss: '', label: '' }));
    } catch (error) {
      setMessage({ type: 'error', text: error.message || 'No se pudo guardar la seña.' });
    } finally {
      setSaving(false);
    }
  };

  const runAdmin = async (action, successText) => {
    setMessage({ type: '', text: '' });
    try {
      await action();
      setMessage({ type: 'ok', text: successText });
    } catch (error) {
      setMessage({ type: 'error', text: error.message || 'No se pudo completar la acción.' });
    }
  };

  const live = recorder.phase === 'review' ? null : { mirror: swap };
  const recording = recorder.phase === 'recording';
  const counting = recorder.phase === 'countdown';

  return (
    <Modal
      open={open}
      onClose={requestClose}
      title="Estudio de señas"
      icon={Clapperboard}
      description="Graba una seña con tu cámara para que el avatar la firme. Solo se guardan rotaciones de huesos, nunca video ni imágenes."
      size="max-w-6xl"
    >
      {!canRecord && (
        <p role="alert" className="mb-4 rounded-xl border border-amber-300/30 bg-amber-300/10 p-3 text-sm text-amber-100">
          Tu rol es de solo lectura: puedes ver las señas guardadas, pero no grabar nuevas.
        </p>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section aria-label="Avatar y grabación" className="space-y-3">
          <AvatarViewer3D className="h-72" live={live} playRequest={playRequest} />
          <div className="flex flex-wrap items-center gap-2" aria-live="polite">
            <StatusPill tone={recorder.signal.receiving ? 'good' : 'bad'} live={recorder.signal.receiving} icon={Video} label="Cámara" value={recorder.signal.receiving ? 'enviando fotogramas' : 'sin señal'} />
            <StatusPill tone={recorder.signal.hands ? 'good' : 'warn'} label="Manos" value={recorder.signal.hands ? 'detectadas' : 'no se ven'} />
          </div>
          {!recorder.signal.receiving && (
            <p className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs text-slate-300">
              Cierra este estudio, enciende la cámara en «Reconocer» y vuelve a abrirlo. El avatar de arriba imitará tus movimientos tal como se guardarían.
            </p>
          )}
          <label className="switch-row">
            <input type="checkbox" checked={swap} onChange={(event) => setSwap(event.target.checked)} />
            <span className="switch-track" aria-hidden="true" />
            <span>Invertir izquierda y derecha (si el avatar usa la mano contraria)</span>
          </label>
        </section>

        <section aria-label="Nueva seña" className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="studio-gloss" label="Seña (glosa)" hint={glossName ? `Se guardará como ${glossName}` : 'Ej.: Buenos días'}>
              <input id="studio-gloss" className={inputClass} value={form.gloss} maxLength={60} disabled={!canRecord} onChange={(e) => setForm({ ...form, gloss: e.target.value })} />
            </Field>
            <Field id="studio-label" label="Nombre para mostrar" hint="Opcional">
              <input id="studio-label" className={inputClass} value={form.label} maxLength={60} disabled={!canRecord} onChange={(e) => setForm({ ...form, label: e.target.value })} />
            </Field>
          </div>
          <Field id="studio-signer" label="Código anónimo de quien firma" hint="Opcional, 3–32 letras, números, - o _. No uses nombres.">
            <input id="studio-signer" className={inputClass} value={form.signer} maxLength={32} disabled={!canRecord} onChange={(e) => setForm({ ...form, signer: e.target.value })} />
          </Field>

          {recorder.phase === 'idle' && (
            <button type="button" onClick={recorder.start} disabled={!canRecord || !recorder.signal.receiving} className="btn-primary w-full">
              <Circle className="h-4 w-4 fill-current" aria-hidden="true" /> Grabar (cuenta atrás de 3 s, máx. {recorder.maxSeconds} s)
            </button>
          )}
          {counting && (
            <div className="rounded-2xl border border-sky-400/30 bg-sky-400/10 p-4 text-center" role="status">
              <p className="text-xs font-black uppercase tracking-wide text-sky-200">Prepárate</p>
              <p className="text-5xl font-black text-white" aria-live="assertive">{recorder.countdown}</p>
              <button type="button" onClick={recorder.cancel} className="mt-2 text-xs font-bold text-slate-300 underline">Cancelar</button>
            </div>
          )}
          {recording && (
            <div className="rounded-2xl border border-rose-400/30 bg-rose-400/10 p-4" role="status">
              <p className="flex items-center gap-2 text-sm font-black text-rose-200"><span className="h-2.5 w-2.5 animate-pulse rounded-full bg-rose-400" aria-hidden="true" /> Grabando… {recorder.elapsed.toFixed(1)} s / {recorder.maxSeconds} s</p>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-800" aria-hidden="true">
                <div className="h-full rounded-full bg-rose-400" style={{ width: `${Math.min(100, (recorder.elapsed / recorder.maxSeconds) * 100)}%` }} />
              </div>
              <button type="button" onClick={recorder.stop} className="btn-primary btn-danger mt-3 w-full"><Square className="h-4 w-4" aria-hidden="true" /> Detener</button>
            </div>
          )}

          {recorder.error && <p role="alert" className="rounded-xl border border-rose-400/30 bg-rose-400/10 p-3 text-sm text-rose-100">{recorder.error}</p>}

          {recorder.phase === 'review' && recorder.result && (
            <div className="space-y-3 rounded-2xl border border-white/10 bg-slate-950/40 p-4">
              <p className="text-sm font-black text-white">Revisa la grabación · {analysis.duration.toFixed(1)} s · {analysis.frames} fotogramas</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field id="trim-start" label={`Inicio: ${(reviewKeys[range[0]]?.t ?? 0).toFixed(2)} s`}>
                  <input id="trim-start" type="range" min={0} max={Math.max(0, range[1] - 1)} value={range[0]} onChange={(e) => setRange([Number(e.target.value), range[1]])} className="w-full accent-orange-400" />
                </Field>
                <Field id="trim-end" label={`Fin: ${(reviewKeys[range[1]]?.t ?? 0).toFixed(2)} s`}>
                  <input id="trim-end" type="range" min={Math.min(reviewKeys.length - 1, range[0] + 1)} max={reviewKeys.length - 1} value={range[1]} onChange={(e) => setRange([range[0], Number(e.target.value)])} className="w-full accent-orange-400" />
                </Field>
              </div>
              {analysis.issues.length > 0 && (
                <ul className="space-y-1" role="alert">
                  {analysis.issues.map((issue) => (
                    <li key={issue} className="flex items-start gap-2 text-xs text-amber-200"><TriangleAlert className="mt-0.5 h-3.5 w-3.5 flex-none" aria-hidden="true" />{issue}</li>
                  ))}
                </ul>
              )}
              <label className="flex items-start gap-2 text-xs text-slate-300">
                <input type="checkbox" checked={form.consent} onChange={(e) => setForm({ ...form, consent: e.target.checked })} className="mt-0.5 accent-orange-400" />
                <span>La persona que firma autoriza guardar este movimiento (rotaciones de huesos, sin video ni imágenes) para animar al avatar.</span>
              </label>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={previewTrimmed} className="btn-secondary !flex-row px-4"><Play className="h-4 w-4" aria-hidden="true" /> Ver en el avatar</button>
                <button type="button" onClick={handleSave} disabled={!canSave} className="btn-primary !min-h-0 px-4 py-2 text-sm"><Save className="h-4 w-4" aria-hidden="true" /> {saving ? 'Guardando…' : 'Guardar como borrador'}</button>
                <button type="button" onClick={recorder.cancel} className="btn-quiet-danger"><X className="h-3.5 w-3.5" aria-hidden="true" /> Descartar</button>
              </div>
              {!glossName && <p className="text-[11px] text-amber-200">Escribe el nombre de la seña para poder guardarla.</p>}
            </div>
          )}

          {message.text && (
            <p role={message.type === 'error' ? 'alert' : 'status'} className={`rounded-xl border p-3 text-sm ${message.type === 'error' ? 'border-rose-400/30 bg-rose-400/10 text-rose-100' : 'border-emerald-400/30 bg-emerald-400/10 text-emerald-100'}`}>{message.text}</p>
          )}
        </section>
      </div>

      <section aria-label="Señas guardadas" className="mt-6">
        <h3 className="mb-2 text-sm font-black uppercase tracking-wide text-slate-300">Señas guardadas ({clips.length})</h3>
        {libraryError && <p role="alert" className="mb-2 text-sm text-rose-200">{libraryError}</p>}
        {clips.length === 0 ? (
          <p className="rounded-xl border border-dashed border-white/10 p-6 text-center text-sm text-slate-400">Aún no hay señas grabadas. Las predefinidas del avatar son borradores hechos a mano.</p>
        ) : (
          <ul className="space-y-2">
            {clips.map((clip) => (
              <li key={clip.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-sm font-black text-white">{clip.label || clip.gloss}{clip.label && clip.label !== clip.gloss && <span className="ml-2 font-mono text-[11px] font-semibold text-slate-400">{clip.gloss}</span>}</span>
                  {clip.status === 'validated'
                    ? <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5 text-[11px] font-black text-emerald-200"><BadgeCheck className="h-3 w-3" aria-hidden="true" /> Validada por {clip.validated_by}</span>
                    : <span className="rounded-full border border-amber-300/30 bg-amber-300/10 px-2 py-0.5 text-[11px] font-black text-amber-200">Borrador</span>}
                  <span className="text-[11px] text-slate-400">{clip.duration.toFixed(1)} s · {clip.created_by}</span>
                  <button type="button" onClick={() => playSaved(clip)} className="icon-chip" aria-label={`Ver ${clip.gloss} en el avatar`}><Eye className="h-3.5 w-3.5" aria-hidden="true" /></button>
                  {clip.status !== 'validated' && (
                    <button type="button" disabled={!canAdmin} title={canAdmin ? undefined : ADMIN_ONLY_HINT} onClick={() => setValidating({ id: clip.id, name: '' })} className="gloss-chip">Validar</button>
                  )}
                  <button type="button" disabled={!canAdmin} title={canAdmin ? undefined : ADMIN_ONLY_HINT} onClick={() => setDeletingId(clip.id)} className="icon-chip" aria-label={`Eliminar ${clip.gloss}`}><Trash2 className="h-3.5 w-3.5" aria-hidden="true" /></button>
                </div>

                {validating.id === clip.id && (
                  <form
                    className="mt-3 flex flex-wrap items-end gap-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      runAdmin(() => mutations.validate.mutateAsync({ id: clip.id, name: validating.name.trim(), note: null }), `«${clip.gloss}» validada.`).then(() => setValidating({ id: null, name: '' }));
                    }}
                  >
                    <div className="min-w-[14rem] flex-1">
                      <Field id={`validator-${clip.id}`} label="Nombre de quien la validó" hint="Persona que firma LSBO y revisó la seña (mín. 3 letras).">
                        <input id={`validator-${clip.id}`} className={inputClass} value={validating.name} maxLength={80} onChange={(e) => setValidating({ id: clip.id, name: e.target.value })} />
                      </Field>
                    </div>
                    <button type="submit" disabled={validating.name.trim().length < 3} className="btn-primary !min-h-0 px-4 py-2 text-sm">Confirmar validación</button>
                    <button type="button" onClick={() => setValidating({ id: null, name: '' })} className="btn-quiet-danger">Cancelar</button>
                  </form>
                )}

                {deletingId === clip.id && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-rose-100" role="alert">
                    <span>¿Eliminar «{clip.gloss}»? No se puede deshacer.</span>
                    <button type="button" onClick={() => runAdmin(() => mutations.remove.mutateAsync(clip.id), `«${clip.gloss}» eliminada.`).then(() => setDeletingId(null))} className="btn-primary btn-danger !min-h-0 px-3 py-1.5 text-xs">Sí, eliminar</button>
                    <button type="button" onClick={() => setDeletingId(null)} className="btn-quiet-danger">Cancelar</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </Modal>
  );
};

export default SignStudio;
