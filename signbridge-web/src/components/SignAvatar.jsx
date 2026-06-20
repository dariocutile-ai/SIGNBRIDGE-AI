import { useEffect, useMemo, useState } from 'react';
import { Gauge, Pause, Play, RotateCcw } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';

const WORD_GIFS = {
  HOLA: '/assets/senas/HOLA.gif',
};

const onlyLetters = (text) => text.toUpperCase().replace(/[^A-ZÑ ]/g, '').split('');

const SignAvatar = ({ text = '', onComplete }) => {
  const chars = useMemo(() => onlyLetters(text), [text]);
  const normalized = text.trim().toUpperCase();
  const wordGif = WORD_GIFS[normalized];
  const [currentIndex, setCurrentIndex] = useState(0);
  const [letterDelay, setLetterDelay] = useState(700);
  const [isPaused, setIsPaused] = useState(false);

  useEffect(() => {
    setCurrentIndex(0);
    setIsPaused(false);
  }, [text]);

  useEffect(() => {
    if (wordGif || isPaused || chars.length === 0) return undefined;
    if (currentIndex >= chars.length - 1) {
      onComplete?.();
      return undefined;
    }
    const timer = setTimeout(() => setCurrentIndex((index) => index + 1), letterDelay);
    return () => clearTimeout(timer);
  }, [chars.length, currentIndex, isPaused, letterDelay, onComplete, wordGif]);

  const currentChar = chars[currentIndex] || '';
  const imageSrc = wordGif || (currentChar.trim() ? `/assets/senas/${currentChar}.png` : null);
  const progress = wordGif ? 100 : chars.length ? ((currentIndex + 1) / chars.length) * 100 : 0;

  const repeat = () => {
    setCurrentIndex(0);
    setIsPaused(false);
  };

  return (
    <div className="w-full overflow-hidden rounded-xl border border-slate-700 bg-slate-900/80 shadow-inner">
      <div className="flex items-center justify-between border-b border-slate-700 bg-slate-800/80 px-3 py-2">
        <div className="flex items-center gap-2">
          <Gauge className="h-3.5 w-3.5 text-purple-400" />
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Módulo Avatar LSBO</span>
        </div>
        <span className="rounded border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5 font-mono text-[9px] text-emerald-400">
          REPRODUCIENDO
        </span>
      </div>

      <div className="flex flex-col items-center gap-3 p-3">
        <div className="flex h-36 w-full items-center justify-center rounded-2xl border border-white/10 bg-slate-950/60">
          <AnimatePresence mode="wait">
            {imageSrc ? (
              <motion.img
                key={`${imageSrc}-${currentIndex}`}
                src={imageSrc}
                alt={wordGif ? normalized : currentChar}
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.92 }}
                className="h-full max-h-32 w-full object-contain"
              />
            ) : (
              <motion.div key="blank" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-xs font-bold text-slate-500">
                Sin imagen de seña
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
          <motion.div className="h-full rounded-full bg-sky-400" animate={{ width: `${progress}%` }} />
        </div>

        {!wordGif && (
          <div className="flex max-w-full flex-wrap justify-center gap-1">
            {chars.map((char, index) => (
              <span
                key={`${char}-${index}`}
                className={`flex h-7 min-w-7 items-center justify-center rounded-lg px-2 text-xs font-black transition-all ${
                  index === currentIndex
                    ? 'scale-110 bg-sky-500 text-slate-950'
                    : index < currentIndex
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-slate-800 text-slate-500'
                }`}
              >
                {char === ' ' ? '·' : char}
              </span>
            ))}
          </div>
        )}

        <div className="flex w-full items-center gap-2">
          <button aria-label={isPaused ? 'Reanudar avatar' : 'Pausar avatar'} onClick={() => setIsPaused((value) => !value)} className="rounded-xl border border-white/10 bg-white/5 p-2 text-slate-200">
            {isPaused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
          </button>
          <input
            aria-label="Velocidad del avatar"
            type="range"
            min="250"
            max="1500"
            step="50"
            value={letterDelay}
            onChange={(e) => setLetterDelay(Number(e.target.value))}
            className="min-w-0 flex-1 accent-purple-400"
          />
          <button aria-label="Repetir avatar" onClick={repeat} className="rounded-xl border border-white/10 bg-white/5 p-2 text-slate-200">
            <RotateCcw className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
};

export default SignAvatar;
