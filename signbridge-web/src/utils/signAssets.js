const WORD_SIGN_ASSETS = Object.freeze({
  HOLA: '/assets/senas/HOLA.gif',
  'I LOVE YOU': '/assets/senas/I_LOVE_YOU.png',
});

const normalizeVisualText = (text = '') => text
  // Preserve the Spanish letter enye while removing other accents.
  .replace(/[\u00f1\u00d1]/g, '\uE000')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/\uE000/g, '\u00D1')
  .trim()
  .toLocaleUpperCase('es');

export const normalizePhraseKey = (text = '') => normalizeVisualText(text)
  .replace(/[^A-Z\u00D1 ]/g, '')
  .replace(/\s+/g, ' ')
  .trim();

export const getFingerspellingCharacters = (text = '') => normalizePhraseKey(text).split('');

export const getCompleteSignAsset = (text = '') => WORD_SIGN_ASSETS[normalizePhraseKey(text)] || null;

export const hasCompleteSignAsset = (text = '') => Boolean(getCompleteSignAsset(text));
