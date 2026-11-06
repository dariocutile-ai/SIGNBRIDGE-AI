import { useEffect, useMemo, useState } from 'react';
import AvatarViewer3D from './AvatarViewer3D';
import { useAvatarStore } from './avatarStore';
import { AVAILABLE_GLOSSES, CLIP_LIBRARY, textToGlosses } from './clips';

const AvatarPanel = ({ appLanguage = 'es' }) => {
  const [mirror, setMirror] = useState(false);
  const [playRequest, setPlayRequest] = useState(null);
  const [currentGloss, setCurrentGloss] = useState(null);
  const utterance = useAvatarStore((state) => state.utterance);
  const en = appLanguage === 'en';

  useEffect(() => {
    if (!utterance) return;
    const glosses = textToGlosses(utterance.text);
    // Las respuestas de la IA se firman solo si contienen señas que el avatar conoce.
    if (glosses.length) setPlayRequest({ id: utterance.id, glosses });
  }, [utterance]);

  const labels = useMemo(
    () => Object.fromEntries(AVAILABLE_GLOSSES.map((gloss) => [gloss, CLIP_LIBRARY[gloss].label || gloss])),
    [],
  );

  return (
    <section className="mb-3 w-full shrink-0" aria-label={en ? '3D sign avatar' : 'Avatar 3D de señas'}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
          {en ? '3D avatar' : 'Avatar 3D'}
          <span className="ml-2 rounded border border-amber-400/30 bg-amber-400/10 px-1.5 py-0.5 text-[9px] text-amber-300">
            {en ? 'DRAFT SIGNS' : 'SEÑAS BORRADOR'}
          </span>
        </h2>
        <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-300">
          <input
            type="checkbox"
            checked={mirror}
            onChange={(event) => setMirror(event.target.checked)}
            className="accent-purple-400"
          />
          {en ? 'Mirror my movements (camera on)' : 'Imitar mis movimientos (con cámara)'}
        </label>
      </div>
      <AvatarViewer3D className="h-52" mirror={mirror} playRequest={playRequest} onGloss={setCurrentGloss} />
      <div className="mt-2 flex min-h-7 flex-wrap items-center gap-1.5" aria-live="polite">
        {currentGloss && (
          <span className="rounded-lg bg-sky-500 px-2 py-1 text-xs font-black text-slate-950">
            {labels[currentGloss] || currentGloss}
          </span>
        )}
        {AVAILABLE_GLOSSES.map((gloss) => (
          <button
            key={gloss}
            type="button"
            onClick={() => setPlayRequest({ id: `${Date.now()}`, glosses: [gloss] })}
            className="rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[11px] font-semibold text-slate-200 hover:bg-white/10"
          >
            {labels[gloss]}
          </button>
        ))}
      </div>
      <p className="mt-1 text-[10px] text-slate-500">
        {en
          ? 'Hand-animated drafts, not validated LSBO. Replace with recordings reviewed by a signer.'
          : 'Animaciones hechas a mano, no validadas como LSBO. Deben reemplazarse por grabaciones revisadas por un firmante.'}
      </p>
    </section>
  );
};

export default AvatarPanel;
