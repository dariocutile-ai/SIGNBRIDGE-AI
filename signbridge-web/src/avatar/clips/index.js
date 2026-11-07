import { compileClip } from '../clipPlayer';
import { compiledGreetings } from './greetings';

// Biblioteca viva: arranca con los saludos en borrador y se actualiza con las señas grabadas (ver registerClips).
// Los objetos se modifican "en sitio" para que el reproductor siempre vea la versión actual.
export const CLIP_LIBRARY = { ...compiledGreetings };
export const AVAILABLE_GLOSSES = Object.keys(CLIP_LIBRARY);

/** Estado de cada glosa: { status: 'draft'|'validated', source: 'builtin'|'recorded', validatedBy, id } */
export const CLIP_META = Object.fromEntries(AVAILABLE_GLOSSES.map((gloss) => [gloss, { status: 'draft', source: 'builtin' }]));

// Frases derivadas de las glosas grabadas ("BUENOS_DIAS" -> "buenos dias"); tienen prioridad sobre las predefinidas.
let dynamicPhrases = [];

// Frases/palabras en español -> glosa. Las más largas se evalúan primero.
const PHRASE_TO_GLOSS = [
  ['hola', 'HOLA'],
  ['buenos dias', 'HOLA'],
  ['buenas tardes', 'HOLA'],
  ['buenas noches', 'HOLA'],
  ['buenas', 'HOLA'],
  ['saludos', 'HOLA'],
  ['adios', 'ADIOS'],
  ['chao', 'ADIOS'],
  ['hasta luego', 'ADIOS'],
  ['hasta pronto', 'ADIOS'],
  ['nos vemos', 'ADIOS'],
  ['muchas gracias', 'GRACIAS'],
  ['gracias', 'GRACIAS'],
  ['por favor', 'POR_FAVOR'],
  ['si', 'SI'],
  ['claro', 'SI'],
  ['de acuerdo', 'SI'],
  ['no', 'NO'],
  ['muy bien', 'BIEN'],
  ['esta bien', 'BIEN'],
  ['bien', 'BIEN'],
].sort((a, b) => b[0].split(' ').length - a[0].split(' ').length);

const BUILTIN_GLOSSES = new Set(Object.keys(compiledGreetings));

/** Mejor clip por glosa: el más reciente validado; si no hay, el borrador más reciente. */
const pickBest = (clips) => {
  const byGloss = new Map();
  clips.forEach((clip) => {
    const current = byGloss.get(clip.gloss);
    const better = !current
      || (clip.status === 'validated' && current.status !== 'validated')
      || (clip.status === current.status && String(clip.created_at) > String(current.created_at));
    if (better) byGloss.set(clip.gloss, clip);
  });
  return byGloss;
};

/**
 * Sustituye las señas grabadas de la biblioteca por las recibidas del servidor.
 * Una seña grabada reemplaza al borrador predefinido de la misma glosa; si se borra, vuelve el predefinido.
 */
export const registerClips = (clips) => {
  Object.keys(CLIP_LIBRARY).forEach((gloss) => {
    if (CLIP_META[gloss]?.source === 'recorded') {
      delete CLIP_META[gloss];
      if (BUILTIN_GLOSSES.has(gloss)) {
        CLIP_LIBRARY[gloss] = compiledGreetings[gloss];
        CLIP_META[gloss] = { status: 'draft', source: 'builtin' };
      } else {
        delete CLIP_LIBRARY[gloss];
      }
    }
  });
  pickBest(clips).forEach((clip, gloss) => {
    CLIP_LIBRARY[gloss] = {
      ...compileClip({ gloss, duration: clip.duration, keys: clip.keys }),
      label: clip.label || gloss,
    };
    CLIP_META[gloss] = { status: clip.status, source: 'recorded', validatedBy: clip.validated_by || null, id: clip.id };
  });
  AVAILABLE_GLOSSES.length = 0;
  AVAILABLE_GLOSSES.push(...Object.keys(CLIP_LIBRARY));
  dynamicPhrases = AVAILABLE_GLOSSES
    .filter((gloss) => CLIP_META[gloss]?.source === 'recorded')
    .map((gloss) => [gloss.toLowerCase().replace(/_/g, ' '), gloss])
    .sort((a, b) => b[0].split(' ').length - a[0].split(' ').length);
};

const normalize = (text = '') => text
  .toLowerCase()
  .normalize('NFD')
  .replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9\s]/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

/** Convierte un texto en la lista de glosas que el avatar sabe firmar (sin repetir seguidas). */
export const textToGlosses = (text) => {
  const tokens = normalize(text).split(' ').filter(Boolean);
  const glosses = [];
  let i = 0;
  while (i < tokens.length) {
    const matches = ([phrase]) => phrase.split(' ').every((word, offset) => tokens[i + offset] === word);
    const match = dynamicPhrases.find(matches) || PHRASE_TO_GLOSS.find(matches);
    if (match) {
      if (glosses[glosses.length - 1] !== match[1]) glosses.push(match[1]);
      i += match[0].split(' ').length;
    } else {
      i += 1;
    }
  }
  return glosses;
};
