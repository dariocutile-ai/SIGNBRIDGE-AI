// Formas de mano como rotaciones de los dedos (euler z, en radianes) sobre huesos VRM normalizados.
// En T-pose la mano izquierda apunta a +X: flexionar hacia la palma = z negativo; la derecha usa el signo opuesto.
const FINGERS = ['Index', 'Middle', 'Ring', 'Little'];

// [proximal, intermedio, distal] de flexión (positivo = cerrar) y pulgar [metacarpo, proximal, distal].
const SHAPES = {
  open: { fingers: [0.0, 0.0, 0.0], thumb: [0.0, 0.0, 0.0] },
  relaxed: { fingers: [0.12, 0.12, 0.12], thumb: [0.05, 0.05, 0.05] },
  flat: { fingers: [0.0, 0.0, 0.0], thumb: [0.0, 0.0, 0.0] },
  fist: { fingers: [1.45, 1.65, 1.0], thumb: [0.5, 0.7, 0.5] },
  point: { fingers: [1.45, 1.65, 1.0], thumb: [0.5, 0.7, 0.5], override: { Index: [0, 0, 0] } },
  thumbUp: { fingers: [1.45, 1.65, 1.0], thumb: [-0.15, 0, 0] },
  pinch: { fingers: [0.9, 0.9, 0.5], thumb: [0.4, 0.4, 0.3], override: { Index: [0.6, 0.7, 0.4] } },
  claw: { fingers: [0.5, 0.7, 0.4], thumb: [0.2, 0.3, 0.2] },
  closedFlat: { fingers: [0.0, 0.0, 0.0], thumb: [0.25, 0.1, 0.0] },
};

export const HAND_SHAPE_NAMES = Object.keys(SHAPES);

/** Devuelve { boneName: [x,y,z] } para una mano ('left' | 'right') y una forma. */
export const handShape = (side, shapeName) => {
  const shape = SHAPES[shapeName];
  if (!shape) return {};
  const sign = side === 'left' ? -1 : 1;
  const bones = {};
  FINGERS.forEach((finger) => {
    const curls = shape.override?.[finger] || shape.fingers;
    ['Proximal', 'Intermediate', 'Distal'].forEach((joint, index) => {
      bones[`${side}${finger}${joint}`] = [0, 0, sign * curls[index]];
    });
  });
  ['Metacarpal', 'Proximal', 'Distal'].forEach((joint, index) => {
    bones[`${side}Thumb${joint}`] = [0, 0, sign * shape.thumb[index]];
  });
  return bones;
};
