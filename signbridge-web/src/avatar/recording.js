// Procesamiento (puro) de una grabación de seña: de muestras de pose a las claves de un clip.
// Nada aquí inventa movimiento: los huecos sin detección se omiten y el reproductor vuelve al reposo.

export const RECORD_FPS = 15;
export const MAX_RECORD_SECONDS = 6;
export const MIN_CLIP_SECONDS = 0.3;
const MAX_GAP_SECONDS = 0.35; // si una mano desaparece más tiempo que esto, no se interpola a través del hueco

const round = (value) => Math.round(value * 1000) / 1000;

/** Interpola linealmente una serie [{t, v:[x,y,z]}] en el instante t (null si t cae en un hueco o fuera de la serie). */
const sampleVector = (series, t) => {
  if (series.length === 0 || t < series[0].t - 1e-6 || t > series[series.length - 1].t + 1e-6) return null;
  for (let i = 0; i < series.length - 1; i += 1) {
    const a = series[i];
    const b = series[i + 1];
    if (t >= a.t - 1e-6 && t <= b.t + 1e-6) {
      if (b.t - a.t > MAX_GAP_SECONDS) {
        // Hueco: solo se acepta si t está pegado a una de las dos muestras.
        const near = Math.min(Math.abs(t - a.t), Math.abs(t - b.t)) <= 1 / RECORD_FPS;
        if (!near) return null;
        return Math.abs(t - a.t) <= Math.abs(t - b.t) ? a.v : b.v;
      }
      const span = b.t - a.t || 1;
      const k = (t - a.t) / span;
      return a.v.map((value, index) => value + (b.v[index] - value) * k);
    }
  }
  return series[series.length - 1].v;
};

const sampleScalar = (series, t) => {
  const vectors = series.map((s) => ({ t: s.t, v: [s.v] }));
  const out = sampleVector(vectors, t);
  return out ? out[0] : null;
};

/** Suaviza una pista [[x,y,z]|null,...] con un promedio de 3 puntos (conserva extremos y huecos). */
const smoothTrack = (values) => values.map((value, index) => {
  if (!value) return null;
  const prev = values[index - 1];
  const next = values[index + 1];
  if (!prev || !next) return value;
  return value.map((component, axis) => 0.25 * prev[axis] + 0.5 * component + 0.25 * next[axis]);
});

/**
 * @param {{t:number, solved:{bones:Record<string,number[]>, expr:Record<string,number>}}[]} samples t en segundos desde el inicio
 * @param {{fps?:number}} options
 * @returns {{keys: {t:number, bones:Record<string,number[]>, expr:Record<string,number>}[], duration:number}}
 */
export const samplesToKeys = (samples, { fps = RECORD_FPS } = {}) => {
  const valid = [...samples].filter((s) => Number.isFinite(s.t)).sort((a, b) => a.t - b.t);
  if (valid.length === 0) return { keys: [], duration: 0 };
  const start = valid[0].t;
  const duration = valid[valid.length - 1].t - start;
  const count = Math.max(1, Math.floor(duration * fps) + 1);

  const boneSeries = {};
  const exprSeries = {};
  valid.forEach((sample) => {
    const t = sample.t - start;
    Object.entries(sample.solved.bones).forEach(([name, v]) => (boneSeries[name] ||= []).push({ t, v }));
    Object.entries(sample.solved.expr).forEach(([name, v]) => (exprSeries[name] ||= []).push({ t, v }));
  });

  const times = Array.from({ length: count }, (_, i) => i / fps);
  const boneTracks = {};
  Object.entries(boneSeries).forEach(([name, series]) => {
    boneTracks[name] = smoothTrack(times.map((t) => sampleVector(series, t)));
  });

  const keys = times.map((t, index) => {
    const bones = {};
    Object.entries(boneTracks).forEach(([name, track]) => {
      if (track[index]) bones[name] = track[index].map(round);
    });
    const expr = {};
    Object.entries(exprSeries).forEach(([name, series]) => {
      const value = sampleScalar(series, t);
      if (value != null) expr[name] = round(Math.max(0, Math.min(1, value)));
    });
    return { t: round(t), bones, expr };
  });

  return { keys, duration: round(duration) };
};

/** Recorta las claves al intervalo [start, end] (segundos) y reinicia el tiempo en 0. */
export const trimKeys = (keys, start, end) => {
  const kept = keys.filter((key) => key.t >= start - 1e-6 && key.t <= end + 1e-6);
  return kept.map((key) => ({ ...key, t: round(key.t - (kept[0]?.t ?? 0)) }));
};

/** Resumen de calidad de una grabación para avisar al usuario antes de guardar. */
export const analyzeKeys = (keys) => {
  if (keys.length === 0) return { frames: 0, duration: 0, handCoverage: 0, issues: ['No se detectó ningún fotograma.'] };
  const withHands = keys.filter((key) => Object.keys(key.bones).some((name) => /Hand$|Index|Thumb/.test(name))).length;
  const handCoverage = withHands / keys.length;
  const duration = keys[keys.length - 1].t - keys[0].t;
  const issues = [];
  if (duration < MIN_CLIP_SECONDS) issues.push('La seña es demasiado corta (menos de 0,3 s).');
  if (handCoverage < 0.6) issues.push('Las manos se vieron en menos del 60 % de los fotogramas: repite con las manos dentro del encuadre.');
  const hasArms = keys.some((key) => key.bones.leftUpperArm || key.bones.rightUpperArm);
  if (!hasArms) issues.push('No se detectaron los brazos: aléjate un poco para que se vea el torso.');
  return { frames: keys.length, duration: Math.round(duration * 100) / 100, handCoverage, issues };
};

/** Normaliza el nombre de la glosa (mayúsculas, sin acentos, guiones bajos). */
export const normalizeGloss = (text = '') => text
  .normalize('NFD')
  .replace(/[̀-ͯ]/g, '')
  .toUpperCase()
  .replace(/[^A-Z0-9]+/g, '_')
  .replace(/^_+|_+$/g, '')
  .slice(0, 40);

export const buildClipRequest = ({ gloss, label, keys, signerCode, consent }) => {
  const duration = keys.length ? keys[keys.length - 1].t : 0;
  return {
    gloss: normalizeGloss(gloss),
    label: label?.trim() || null,
    duration: Math.max(duration, MIN_CLIP_SECONDS),
    fps: RECORD_FPS,
    signer_code: signerCode?.trim() || null,
    consent_to_store: Boolean(consent),
    keys,
  };
};
