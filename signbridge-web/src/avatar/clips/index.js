import { compiledGreetings } from './greetings';

export const CLIP_LIBRARY = { ...compiledGreetings };
export const AVAILABLE_GLOSSES = Object.keys(CLIP_LIBRARY);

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
    const match = PHRASE_TO_GLOSS.find(([phrase]) => {
      const words = phrase.split(' ');
      return words.every((word, offset) => tokens[i + offset] === word);
    });
    if (match) {
      if (glosses[glosses.length - 1] !== match[1]) glosses.push(match[1]);
      i += match[0].split(' ').length;
    } else {
      i += 1;
    }
  }
  return glosses;
};
