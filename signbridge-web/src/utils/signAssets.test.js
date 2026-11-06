import { describe, expect, it } from 'vitest';
import {
  getCompleteSignAsset,
  getFingerspellingCharacters,
  hasCompleteSignAsset,
  normalizePhraseKey,
} from './signAssets';

describe('signAssets', () => {
  it('normaliza acentos pero conserva la Ñ', () => {
    expect(normalizePhraseKey('  Niño   Ágil! ')).toBe('NIÑO AGIL');
  });

  it('deletrea sin símbolos', () => {
    expect(getFingerspellingCharacters('ok 2024!')).toEqual(['O', 'K']);
  });

  it('encuentra señas completas locales sin distinguir mayúsculas', () => {
    expect(getCompleteSignAsset('hola')).toBe('/assets/senas/HOLA.gif');
    expect(hasCompleteSignAsset('Hola')).toBe(true);
    expect(hasCompleteSignAsset('adiós')).toBe(false);
  });
});
