import { afterEach, describe, expect, it } from 'vitest';
import { AVAILABLE_GLOSSES, CLIP_LIBRARY, CLIP_META, registerClips, textToGlosses } from './clips';

const recorded = (overrides = {}) => ({
  id: 'id-1',
  gloss: 'BUENOS_DIAS',
  label: 'Buenos días',
  status: 'draft',
  duration: 1,
  created_at: '2026-11-07T10:00:00+00:00',
  validated_by: null,
  keys: [
    { t: 0, bones: { rightUpperArm: [0, 0.5, 0.2] }, expr: {} },
    { t: 0.5, bones: { rightUpperArm: [0, 0.9, 0.1] }, expr: {} },
    { t: 1, bones: { rightUpperArm: [0, 0.5, 0.2] }, expr: {} },
  ],
  ...overrides,
});

afterEach(() => registerClips([]));

describe('registerClips', () => {
  it('añade glosas grabadas, las marca como borrador y las enlaza con el texto', () => {
    registerClips([recorded()]);
    expect(AVAILABLE_GLOSSES).toContain('BUENOS_DIAS');
    expect(CLIP_META.BUENOS_DIAS).toMatchObject({ status: 'draft', source: 'recorded' });
    expect(CLIP_LIBRARY.BUENOS_DIAS.label).toBe('Buenos días');
    // La frase grabada tiene prioridad sobre la regla predefinida "buenos dias" -> HOLA.
    expect(textToGlosses('Buenos días, gracias')).toEqual(['BUENOS_DIAS', 'GRACIAS']);
  });

  it('una seña grabada reemplaza al borrador predefinido y al borrarla vuelve el predefinido', () => {
    const builtinDuration = CLIP_LIBRARY.HOLA.duration;
    registerClips([recorded({ gloss: 'HOLA', label: 'Hola grabada', duration: 3 })]);
    expect(CLIP_META.HOLA.source).toBe('recorded');
    expect(CLIP_LIBRARY.HOLA.duration).toBeCloseTo(3);
    registerClips([]);
    expect(CLIP_META.HOLA).toMatchObject({ source: 'builtin', status: 'draft' });
    expect(CLIP_LIBRARY.HOLA.duration).toBe(builtinDuration);
    expect(AVAILABLE_GLOSSES).toContain('HOLA');
  });

  it('prefiere la versión validada y, entre iguales, la más reciente', () => {
    registerClips([
      recorded({ id: 'viejo', status: 'validated', validated_by: 'Ana', created_at: '2026-11-01T00:00:00+00:00', duration: 2 }),
      recorded({ id: 'nuevo-borrador', status: 'draft', created_at: '2026-11-07T00:00:00+00:00', duration: 5 }),
    ]);
    expect(CLIP_META.BUENOS_DIAS).toMatchObject({ id: 'viejo', status: 'validated', validatedBy: 'Ana' });
    registerClips([
      recorded({ id: 'a', created_at: '2026-11-01T00:00:00+00:00', duration: 2 }),
      recorded({ id: 'b', created_at: '2026-11-07T00:00:00+00:00', duration: 4 }),
    ]);
    expect(CLIP_META.BUENOS_DIAS.id).toBe('b');
  });

  it('al vaciar la biblioteca desaparecen las glosas no predefinidas', () => {
    registerClips([recorded()]);
    registerClips([]);
    expect(AVAILABLE_GLOSSES).not.toContain('BUENOS_DIAS');
    expect(CLIP_LIBRARY.BUENOS_DIAS).toBeUndefined();
    expect(textToGlosses('buenos dias')).toEqual(['HOLA']);
  });
});
