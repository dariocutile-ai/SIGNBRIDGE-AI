import { describe, expect, it } from 'vitest';
import { AVAILABLE_GLOSSES, CLIP_LIBRARY, textToGlosses } from './clips';
import { ANIMATED_BONES, ClipPlayer, IDLE_POSE } from './clipPlayer';
import { handShape } from './clips/handShapes';

describe('textToGlosses', () => {
  it('reconoce saludos con tildes y puntuación', () => {
    expect(textToGlosses('¡Hola! ¿Cómo está?')).toEqual(['HOLA']);
    expect(textToGlosses('Buenos días')).toEqual(['HOLA']);
  });

  it('prioriza frases largas sobre palabras sueltas', () => {
    expect(textToGlosses('Muchas gracias, por favor')).toEqual(['GRACIAS', 'POR_FAVOR']);
    expect(textToGlosses('muy bien')).toEqual(['BIEN']);
  });

  it('no repite la misma glosa consecutiva', () => {
    expect(textToGlosses('hola hola buenas')).toEqual(['HOLA']);
  });

  it('ignora textos sin señas conocidas', () => {
    expect(textToGlosses('El motor requiere mantenimiento')).toEqual([]);
    expect(textToGlosses('')).toEqual([]);
    expect(textToGlosses(undefined)).toEqual([]);
  });

  it('no confunde palabras que contienen una seña (p. ej. "nombre" o "sinónimo")', () => {
    expect(textToGlosses('nombre sinonimo')).toEqual([]);
  });
});

describe('biblioteca de clips', () => {
  it('cada glosa tiene duración positiva, claves ordenables y huesos válidos', () => {
    expect(AVAILABLE_GLOSSES.length).toBeGreaterThan(0);
    AVAILABLE_GLOSSES.forEach((gloss) => {
      const clip = CLIP_LIBRARY[gloss];
      expect(clip.duration).toBeGreaterThan(0.5);
      Object.entries(clip.tracks).forEach(([bone, track]) => {
        expect(ANIMATED_BONES).toContain(bone);
        track.forEach((key) => expect(key.t).toBeLessThanOrEqual(clip.duration));
      });
    });
  });

  it('las formas de mano usan el signo opuesto en cada lado', () => {
    const left = handShape('left', 'fist');
    const right = handShape('right', 'fist');
    expect(left.leftIndexProximal[2]).toBeLessThan(0);
    expect(right.rightIndexProximal[2]).toBeGreaterThan(0);
  });

  it('la pose de reposo define todos los huesos animados', () => {
    expect(Object.keys(IDLE_POSE).sort()).toEqual([...ANIMATED_BONES].sort());
  });
});

describe('ClipPlayer', () => {
  it('encadena clips y avisa la glosa actual', () => {
    const player = new ClipPlayer(CLIP_LIBRARY);
    const seen = [];
    player.onGloss = (gloss) => seen.push(gloss);
    player.play(['HOLA', 'ADIOS', 'INEXISTENTE']);
    expect(seen).toEqual(['HOLA']);
    expect(player.busy).toBe(true);
    for (let i = 0; i < 400 && player.busy; i += 1) player.update(0.05);
    expect(seen).toEqual(['HOLA', 'ADIOS', null]);
    expect(player.busy).toBe(false);
  });

  it('devuelve cuaterniones solo para los huesos con pista mientras suena un clip', () => {
    const player = new ClipPlayer(CLIP_LIBRARY);
    player.play(['HOLA']);
    const frame = player.update(0.5);
    expect(Object.keys(frame.quats).length).toBeGreaterThan(0);
    expect(frame.quats.rightUpperArm).toBeDefined();
    expect(frame.quats.leftUpperArm).toBeUndefined();
  });

  it('la velocidad escala el reloj del clip', () => {
    const slow = new ClipPlayer(CLIP_LIBRARY);
    const fast = new ClipPlayer(CLIP_LIBRARY);
    slow.speed = 0.5;
    fast.speed = 2;
    slow.play(['HOLA']);
    fast.play(['HOLA']);
    slow.update(1);
    fast.update(1);
    expect(slow.time).toBeCloseTo(0.5);
    expect(fast.time).toBeCloseTo(2);
  });

  it('stop() vacía la cola', () => {
    const player = new ClipPlayer(CLIP_LIBRARY);
    player.play(['HOLA', 'ADIOS']);
    player.stop();
    expect(player.busy).toBe(false);
  });
});
