import { describe, expect, it } from 'vitest';
import { analyzeKeys, buildClipRequest, normalizeGloss, samplesToKeys, trimKeys } from './recording';
import { reflectSolved, solveFrame } from './solver';
import { compileClip } from './clipPlayer';

const sample = (t, bones, expr = {}) => ({ t, solved: { bones, expr } });

describe('samplesToKeys', () => {
  it('remuestrea a una cadencia fija y arranca en t = 0', () => {
    const samples = Array.from({ length: 11 }, (_, i) => sample(5 + i * 0.1, { rightHand: [i * 0.1, 0, 0] }));
    const { keys, duration } = samplesToKeys(samples, { fps: 10 });
    expect(duration).toBeCloseTo(1.0, 3);
    expect(keys[0].t).toBe(0);
    expect(keys).toHaveLength(11);
    expect(keys[10].bones.rightHand[0]).toBeCloseTo(1.0, 1);
  });

  it('no inventa movimiento en huecos largos de detección', () => {
    const samples = [
      sample(0, { rightHand: [0, 0, 0] }), sample(0.1, { rightHand: [0.1, 0, 0] }),
      // la mano desaparece 1 s
      sample(1.2, { rightHand: [0.2, 0, 0] }), sample(1.3, { rightHand: [0.3, 0, 0] }),
    ];
    const { keys } = samplesToKeys(samples, { fps: 10 });
    const middle = keys.filter((key) => key.t > 0.3 && key.t < 1.0);
    expect(middle.length).toBeGreaterThan(0);
    middle.forEach((key) => expect(key.bones.rightHand).toBeUndefined());
  });

  it('devuelve vacío sin muestras y ordena muestras desordenadas', () => {
    expect(samplesToKeys([]).keys).toEqual([]);
    const { keys } = samplesToKeys([sample(0.2, { head: [0.2, 0, 0] }), sample(0, { head: [0, 0, 0] }), sample(0.1, { head: [0.1, 0, 0] })], { fps: 10 });
    expect(keys.map((key) => key.t)).toEqual([0, 0.1, 0.2]);
  });

  it('redondea a 3 decimales y limita las expresiones a 0–1', () => {
    const { keys } = samplesToKeys([sample(0, { head: [0.123456, 0, 0] }, { blink: 1.7 }), sample(0.1, { head: [0.123456, 0, 0] }, { blink: -2 })], { fps: 10 });
    expect(keys[0].bones.head[0]).toBe(0.123);
    expect(keys[0].expr.blink).toBe(1);
    expect(keys[1].expr.blink).toBe(0);
  });

  it('los clips resultantes son compilables por el reproductor', () => {
    const samples = Array.from({ length: 16 }, (_, i) => sample(i / 15, { rightUpperArm: [0, i * 0.05, 0.2], rightIndexProximal: [0, 0, 0.3] }));
    const { keys, duration } = samplesToKeys(samples);
    const compiled = compileClip({ gloss: 'PRUEBA', duration, keys });
    expect(Object.keys(compiled.tracks)).toContain('rightUpperArm');
    expect(compiled.duration).toBeGreaterThan(0.9);
  });
});

describe('trimKeys y analyzeKeys', () => {
  const keys = [0, 0.1, 0.2, 0.3, 0.4, 0.5].map((t) => ({ t, bones: { rightHand: [0, 0, 0], rightUpperArm: [0, 0, 0] }, expr: {} }));

  it('recorta y reinicia el tiempo', () => {
    const trimmed = trimKeys(keys, 0.2, 0.4);
    expect(trimmed.map((key) => key.t)).toEqual([0, 0.1, 0.2]);
  });

  it('avisa de grabaciones cortas, sin manos o sin brazos', () => {
    expect(analyzeKeys([]).issues.length).toBeGreaterThan(0);
    const noHands = keys.map((key) => ({ ...key, bones: { rightUpperArm: [0, 0, 0] } }));
    expect(analyzeKeys(noHands).issues.join(' ')).toMatch(/manos/);
    const noArms = keys.map((key) => ({ ...key, bones: { rightHand: [0, 0, 0] } }));
    expect(analyzeKeys(noArms).issues.join(' ')).toMatch(/brazos/);
    expect(analyzeKeys(keys).issues).toEqual([]);
  });
});

describe('normalizeGloss y buildClipRequest', () => {
  it('normaliza a mayúsculas sin acentos', () => {
    expect(normalizeGloss('Buenos días!')).toBe('BUENOS_DIAS');
    expect(normalizeGloss('  ¿Cómo estás?  ')).toBe('COMO_ESTAS');
    expect(normalizeGloss('x'.repeat(80))).toHaveLength(40);
  });

  it('arma la petición con consentimiento explícito', () => {
    const keys = [{ t: 0, bones: {}, expr: {} }, { t: 1, bones: {}, expr: {} }];
    const request = buildClipRequest({ gloss: 'Hola', label: ' Hola ', keys, signerCode: ' FIRM-1 ', consent: false });
    expect(request).toMatchObject({ gloss: 'HOLA', label: 'Hola', signer_code: 'FIRM-1', consent_to_store: false, duration: 1 });
  });
});

describe('solver', () => {
  it('sin fotograma devuelve una pose vacía', () => {
    expect(solveFrame(null)).toEqual({ bones: {}, expr: {} });
    expect(solveFrame({})).toEqual({ bones: {}, expr: {} });
  });

  it('reflectSolved intercambia lados, niega y/z y es su propia inversa', () => {
    const solved = { bones: { leftUpperArm: [0.1, 0.2, 0.3], rightHand: [0.4, -0.5, 0.6], head: [0.7, 0.8, 0.9] }, expr: { blink: 0.5 } };
    const reflected = reflectSolved(solved);
    expect(reflected.bones.rightUpperArm).toEqual([0.1, -0.2, -0.3]);
    expect(reflected.bones.leftHand).toEqual([0.4, 0.5, -0.6]);
    expect(reflected.bones.head).toEqual([0.7, -0.8, -0.9]);
    expect(reflected.expr).toEqual({ blink: 0.5 });
    expect(reflectSolved(reflected)).toEqual(solved);
  });

  it('resuelve una mano sintética abierta en rotaciones finitas', () => {
    const hand = Array.from({ length: 21 }, (_, i) => ({ x: 0.5 + (i % 5) * 0.01, y: 0.8 - Math.floor(i / 5) * 0.05, z: 0 }));
    const solved = solveFrame({ rightHand: hand }, { mirror: true });
    const names = Object.keys(solved.bones);
    expect(names.some((name) => name.startsWith('left'))).toBe(true);
    Object.values(solved.bones).forEach((euler) => euler.forEach((v) => expect(Number.isFinite(v)).toBe(true)));
    // Sin espejo, la mano derecha de la persona queda en el lado derecho del avatar.
    const unmirrored = solveFrame({ rightHand: hand }, { mirror: false });
    expect(Object.keys(unmirrored.bones).some((name) => name.startsWith('right'))).toBe(true);
    expect(Object.keys(unmirrored.bones).some((name) => name.startsWith('left'))).toBe(false);
  });
});
