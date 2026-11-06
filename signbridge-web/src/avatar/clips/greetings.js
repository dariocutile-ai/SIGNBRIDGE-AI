// Clips de saludos del avatar (BORRADOR).
// Son aproximaciones animadas a mano, NO capturas de un firmante de LSBO. Deben ser revisadas y
// reemplazadas por grabaciones validadas con una persona sorda/intérprete antes de usarse en producción.
// Convenciones (VRM 1.0, personaje mira a +Z): brazo derecho = -X. Para el brazo derecho,
// z positivo baja el brazo, z negativo lo sube; y positivo lo lleva hacia adelante.
import { compileClip } from '../clipPlayer';

const wave = (t, spread) => ({
  t,
  right: 'open',
  bones: {
    rightUpperArm: [0, 0.35, -0.05],
    rightLowerArm: [-0.2 + spread * 0.05, -1.5, -1.45 + spread * 0.4],
    rightHand: [0, 0, spread * 0.5],
  },
});

export const GREETING_CLIPS = [
  {
    gloss: 'HOLA',
    label: 'Hola',
    duration: 2.2,
    keys: [
      { t: 0.0, right: 'relaxed' },
      wave(0.45, 0),
      wave(0.75, 1),
      wave(1.05, -1),
      wave(1.35, 1),
      wave(1.65, -1),
      wave(1.95, 0),
    ],
  },
  {
    gloss: 'ADIOS',
    label: 'Adiós',
    duration: 2.2,
    keys: [
      { t: 0.0, right: 'relaxed' },
      { ...wave(0.45, 0), right: 'open' },
      { ...wave(0.8, 1), right: 'claw' },
      { ...wave(1.15, -1), right: 'open' },
      { ...wave(1.5, 1), right: 'claw' },
      { ...wave(1.85, 0), right: 'open' },
    ],
  },
  {
    gloss: 'GRACIAS',
    label: 'Gracias',
    duration: 2.0,
    keys: [
      { t: 0.0, right: 'relaxed' },
      { t: 0.5, right: 'flat', bones: { rightUpperArm: [0.9, 1.45, 0], rightLowerArm: [0, 0, -2.0], rightHand: [0, 0, 0] } },
      { t: 1.3, right: 'flat', bones: { rightUpperArm: [0.45, 1.5, 0], rightLowerArm: [0, 0, -0.5], rightHand: [0, 0, 0] } },
      { t: 1.6, right: 'flat', bones: { rightUpperArm: [0.45, 1.5, 0], rightLowerArm: [0, 0, -0.5] } },
    ],
  },
  {
    gloss: 'POR_FAVOR',
    label: 'Por favor',
    duration: 2.4,
    keys: [
      { t: 0.0, right: 'relaxed' },
      { t: 0.5, right: 'flat', bones: { rightUpperArm: [0.9, 1.3, 0], rightLowerArm: [0, 0, -1.7] } },
      { t: 1.0, right: 'flat', bones: { rightUpperArm: [0.8, 1.45, 0], rightLowerArm: [0, 0, -1.5] } },
      { t: 1.5, right: 'flat', bones: { rightUpperArm: [1.0, 1.3, 0], rightLowerArm: [0, 0, -1.8] } },
      { t: 2.0, right: 'flat', bones: { rightUpperArm: [0.85, 1.4, 0], rightLowerArm: [0, 0, -1.6] } },
    ],
  },
  {
    gloss: 'SI',
    label: 'Sí',
    duration: 1.6,
    keys: [
      { t: 0.0, right: 'relaxed' },
      { t: 0.35, right: 'fist', bones: { rightUpperArm: [0.5, 1.2, 0], rightLowerArm: [0, 0, -1.4], rightHand: [0, 0, 0], head: [0, 0, 0] } },
      { t: 0.6, right: 'fist', bones: { rightUpperArm: [0.5, 1.2, 0], rightLowerArm: [0, 0, -1.4], rightHand: [0.6, 0, 0], head: [0.2, 0, 0] } },
      { t: 0.85, right: 'fist', bones: { rightUpperArm: [0.5, 1.2, 0], rightLowerArm: [0, 0, -1.4], rightHand: [0, 0, 0], head: [0, 0, 0] } },
      { t: 1.1, right: 'fist', bones: { rightUpperArm: [0.5, 1.2, 0], rightLowerArm: [0, 0, -1.4], rightHand: [0.6, 0, 0], head: [0.2, 0, 0] } },
      { t: 1.35, right: 'fist', bones: { rightUpperArm: [0.5, 1.2, 0], rightLowerArm: [0, 0, -1.4], rightHand: [0, 0, 0], head: [0, 0, 0] } },
    ],
  },
  {
    gloss: 'NO',
    label: 'No',
    duration: 1.7,
    keys: [
      { t: 0.0, right: 'relaxed' },
      { t: 0.35, right: 'point', bones: { rightUpperArm: [0.5, 1.2, 0], rightLowerArm: [0, 0, -1.5], rightHand: [0, 0, 0.35], head: [0, 0, 0] } },
      { t: 0.65, right: 'point', bones: { rightUpperArm: [0.5, 1.2, 0], rightLowerArm: [0, 0, -1.5], rightHand: [0, 0, -0.35], head: [0, 0.25, 0] } },
      { t: 0.95, right: 'point', bones: { rightUpperArm: [0.5, 1.2, 0], rightLowerArm: [0, 0, -1.5], rightHand: [0, 0, 0.35], head: [0, -0.25, 0] } },
      { t: 1.25, right: 'point', bones: { rightUpperArm: [0.5, 1.2, 0], rightLowerArm: [0, 0, -1.5], rightHand: [0, 0, -0.35], head: [0, 0.25, 0] } },
      { t: 1.5, right: 'point', bones: { rightUpperArm: [0.5, 1.2, 0], rightLowerArm: [0, 0, -1.5], head: [0, 0, 0] } },
    ],
  },
  {
    gloss: 'BIEN',
    label: 'Bien',
    duration: 1.8,
    keys: [
      { t: 0.0, right: 'relaxed' },
      { t: 0.5, right: 'thumbUp', bones: { rightUpperArm: [0.5, 1.2, 0], rightLowerArm: [0, 0, -1.5], rightHand: [0, 0, -0.4] }, expr: { happy: 0.6 } },
      { t: 1.4, right: 'thumbUp', bones: { rightUpperArm: [0.5, 1.2, 0], rightLowerArm: [0, 0, -1.5], rightHand: [0, 0, -0.4] } },
    ],
  },
].map((clip) => ({
  ...clip,
  keys: clip.keys.map((key) => ({ ...key })),
}));

export const compiledGreetings = Object.fromEntries(
  GREETING_CLIPS.map((clip) => [clip.gloss, { ...compileClip(clip), label: clip.label }]),
);
