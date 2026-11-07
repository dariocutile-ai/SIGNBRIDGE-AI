import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { BadgeCheck, Clapperboard, Info, RotateCcw, Square } from 'lucide-react';
import AvatarViewer3D from './AvatarViewer3D';
import { useAvatarStore } from './avatarStore';
import { useClipStore } from './clipStore';
import { AVAILABLE_GLOSSES, CLIP_LIBRARY, CLIP_META, textToGlosses } from './clips';

const SignStudio = lazy(() => import('./SignStudio'));

const SPEEDS = [0.5, 0.75, 1, 1.25];

const AvatarPanel = ({ appLanguage = 'es', compact = false }) => {
  const [mirror, setMirror] = useState(false);
  const [playRequest, setPlayRequest] = useState(null);
  const [lastGlosses, setLastGlosses] = useState([]);
  const [currentGloss, setCurrentGloss] = useState(null);
  const [speed, setSpeed] = useState(1);
  const [showNote, setShowNote] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const clipVersion = useClipStore((state) => state.version);
  const utterance = useAvatarStore((state) => state.utterance);
  const en = appLanguage === 'en';

  const stop = useCallback(() => {
    setPlayRequest({ id: `${Date.now()}-${Math.random()}`, glosses: [], stop: true });
  }, []);

  const play = useCallback((glosses) => {
    if (!glosses.length) return;
    setLastGlosses(glosses);
    setPlayRequest({ id: `${Date.now()}-${Math.random()}`, glosses });
  }, []);

  // Señas grabadas y guardadas en el servidor (reemplazan a los borradores predefinidos).
  useEffect(() => { useClipStore.getState().load(); }, []);

  useEffect(() => {
    if (!utterance) return;
    // Las respuestas de la IA se firman solo si contienen señas que el avatar conoce.
    play(textToGlosses(utterance.text));
  }, [utterance, play]);

  // eslint-disable-next-line react-hooks/exhaustive-deps -- la biblioteca es un objeto vivo; `clipVersion` indica que cambió
  const labels = useMemo(() => Object.fromEntries(AVAILABLE_GLOSSES.map((gloss) => [gloss, CLIP_LIBRARY[gloss].label || gloss])), [clipVersion]);
  const glossList = [...AVAILABLE_GLOSSES];
  const validatedCount = glossList.filter((gloss) => CLIP_META[gloss]?.status === 'validated').length;

  const status = mirror
    ? (en ? 'Mirroring you' : 'Imitándote')
    : currentGloss
      ? (en ? 'Signing' : 'Firmando')
      : (en ? 'Ready' : 'Listo');

  return (
    <section data-tour="interpreter" className="interpreter-card mb-3 w-full shrink-0" aria-label={en ? 'LSBO interpreter avatar' : 'Intérprete avatar LSBO'}>
      <header className="flex items-center justify-between gap-2 px-3 pt-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`status-dot ${mirror || currentGloss ? 'bg-[var(--lake)] animate-pulse' : 'bg-slate-500'}`}
            aria-hidden="true"
          />
          <h2 className="truncate text-sm font-extrabold tracking-tight text-white">
            {en ? 'Interpreter' : 'Intérprete'}
            <span className="ml-1.5 text-xs font-semibold text-slate-400">{status}{currentGloss && !mirror ? ` · ${labels[currentGloss] || currentGloss}` : ''}</span>
          </h2>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setStudioOpen(true)}
            aria-label={en ? 'Open sign studio' : 'Abrir el estudio de señas'}
            title={en ? 'Record and manage signs' : 'Grabar y administrar señas'}
            className="icon-chip"
          >
            <Clapperboard className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setShowNote((value) => !value)}
            aria-expanded={showNote}
            aria-label={en ? 'About these signs' : 'Sobre estas señas'}
            className={`interpreter-badge ${validatedCount === glossList.length && glossList.length > 0 ? 'interpreter-badge-ok' : ''}`}
          >
            {validatedCount === glossList.length && glossList.length > 0
              ? <BadgeCheck className="h-3 w-3" aria-hidden="true" />
              : <Info className="h-3 w-3" aria-hidden="true" />}
            {validatedCount === glossList.length && glossList.length > 0
              ? (en ? 'Validated' : 'Validadas')
              : `${en ? 'Draft' : 'Borrador'} ${validatedCount}/${glossList.length}`}
          </button>
        </div>
      </header>

      {showNote && (
        <p className="mx-3 mt-2 rounded-lg border border-amber-300/20 bg-amber-300/10 p-2 text-[11px] leading-snug text-amber-100">
          {en
            ? `${validatedCount} of ${glossList.length} signs were validated by a person who signs LSBO. The rest are drafts (hand-animated or recorded but not reviewed): do not treat them as correct LSBO.`
            : `${validatedCount} de ${glossList.length} señas fueron validadas por una persona que firma LSBO. El resto son borradores (hechos a mano o grabados sin revisar): no las tomes como LSBO correcto.`}
        </p>
      )}

      <div className="px-3 pt-2">
        <AvatarViewer3D
          className={compact ? 'h-64' : 'h-[clamp(7.5rem,21vh,16rem)]'}
          mirror={mirror}
          playRequest={playRequest}
          speed={speed}
          onGloss={setCurrentGloss}
        />
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 pt-2">
        <label className="switch-row">
          <input type="checkbox" checked={mirror} onChange={(event) => setMirror(event.target.checked)} />
          <span className="switch-track" aria-hidden="true" />
          <span>{en ? 'Mirror me (camera on)' : 'Imitarme (cámara activa)'}</span>
        </label>

        <button
          type="button"
          onClick={() => setSpeed((value) => SPEEDS[(SPEEDS.indexOf(value) + 1) % SPEEDS.length])}
          aria-label={`${en ? 'Signing speed' : 'Velocidad de señado'}: ${speed}×`}
          title={en ? 'Change signing speed' : 'Cambiar velocidad de señado'}
          className="speed-chip speed-chip-active ml-auto"
        >
          {speed}×
        </button>
      </div>

      <div className="flex items-center gap-1.5 px-3 pb-3 pt-2">
        <div className="gloss-row flex min-w-0 flex-1 gap-1.5 overflow-x-auto">
          {glossList.map((gloss) => (
            <button
              key={gloss}
              type="button"
              onClick={() => play([gloss])}
              className={`gloss-chip ${currentGloss === gloss ? 'gloss-chip-active' : ''}`}
            >
              {labels[gloss]}
              {CLIP_META[gloss]?.status === 'validated' && <BadgeCheck className="ml-1 inline h-3 w-3 text-emerald-300" aria-label={en ? 'validated' : 'validada'} />}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => (currentGloss ? stop() : play(lastGlosses))}
          disabled={!currentGloss && lastGlosses.length === 0}
          aria-label={currentGloss ? (en ? 'Stop' : 'Detener') : (en ? 'Repeat last' : 'Repetir última')}
          title={currentGloss ? (en ? 'Stop' : 'Detener') : (en ? 'Repeat last' : 'Repetir última')}
          className="icon-chip"
        >
          {currentGloss ? <Square className="h-3.5 w-3.5" aria-hidden="true" /> : <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
        </button>
      </div>
      {studioOpen && (
        <Suspense fallback={null}>
          <SignStudio onClose={() => setStudioOpen(false)} />
        </Suspense>
      )}
    </section>
  );
};

export default AvatarPanel;
