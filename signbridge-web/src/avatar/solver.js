// Convierte un fotograma de landmarks de MediaPipe en rotaciones de huesos VRM (euler, radianes).
// Es una función pura (sin three.js ni VRM): sirve tanto para imitar en vivo como para grabar señas.
import * as Kalidokit from 'kalidokit';

const CAMERA_SIZE = { width: 640, height: 480 };

// Multiplicadores por eje (x, y, z). Si el avatar gira/dobla al revés con tu modelo, cambia el signo aquí.
export const RIG_AXIS_SIGN = { x: 1, y: 1, z: 1 };

const FINGERS = ['Thumb', 'Index', 'Middle', 'Ring', 'Little'];
// Kalidokit usa nombres VRM 0.x para el pulgar; VRM 1.0 los nombra distinto.
const THUMB_BONE = { Proximal: 'Metacarpal', Intermediate: 'Proximal', Distal: 'Distal' };

const lowerFirst = (name) => name.charAt(0).toLowerCase() + name.slice(1);
const clamp01 = (value) => (Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0);
const finite = (value) => (Number.isFinite(value) ? value : 0);

/**
 * Refleja una pose como en un espejo (izquierda <-> derecha). Un giro (x, y, z) pasa a (x, -y, -z).
 * Aplicar dos veces devuelve la pose original.
 */
export const reflectSolved = (solved) => {
  const bones = {};
  Object.entries(solved.bones).forEach(([name, [x, y, z]]) => {
    const swapped = name.startsWith('left') ? `right${name.slice(4)}` : name.startsWith('right') ? `left${name.slice(5)}` : name;
    bones[swapped] = [x, -y || 0, -z || 0];
  });
  return { bones, expr: { ...solved.expr } };
};

/**
 * @param {object} frame fotograma de avatarBus (leftHand, rightHand, pose, poseWorld, face)
 * @param {{mirror?: boolean}} options `mirror: true` = como un espejo (la mano derecha de la persona mueve la
 *   izquierda del avatar), para imitar en vivo. `mirror: false` = el avatar firma como la persona (mano derecha
 *   con mano derecha), que es lo que se necesita al grabar señas.
 * @returns {{bones: Record<string, number[]>, expr: Record<string, number>}}
 */
export const solveFrame = (frame, { mirror = true } = {}) => {
  const bones = {};
  const expr = {};
  if (!frame) return { bones, expr };

  const put = (name, rotation, dampener = 1) => {
    if (!rotation) return;
    bones[lowerFirst(name)] = [
      finite(rotation.x) * dampener * RIG_AXIS_SIGN.x,
      finite(rotation.y) * dampener * RIG_AXIS_SIGN.y,
      finite(rotation.z) * dampener * RIG_AXIS_SIGN.z,
    ];
  };

  const putHand = (side, hand, wristZ) => {
    if (!hand) return;
    const wrist = hand[`${side}Wrist`];
    put(`${side}Hand`, { x: wrist?.x, y: wrist?.y, z: wristZ });
    FINGERS.forEach((finger) => {
      ['Proximal', 'Intermediate', 'Distal'].forEach((joint) => {
        const source = hand[`${side}${finger}${joint}`];
        if (!source) return;
        const target = finger === 'Thumb' ? THUMB_BONE[joint] : joint;
        put(`${side}${finger}${target}`, source);
      });
    });
  };

  let poseRig = null;
  if (frame.pose && frame.poseWorld) {
    poseRig = Kalidokit.Pose.solve(frame.poseWorld, frame.pose, {
      runtime: 'mediapipe',
      imageSize: CAMERA_SIZE,
      enableLegs: false,
    });
    put('Chest', poseRig.Spine, 0.25);
    put('Spine', poseRig.Spine, 0.45);
    put('RightUpperArm', poseRig.RightUpperArm);
    put('RightLowerArm', poseRig.RightLowerArm);
    put('LeftUpperArm', poseRig.LeftUpperArm);
    put('LeftLowerArm', poseRig.LeftLowerArm);
  }

  // Convención de Kalidokit con cámara en espejo: la mano derecha de la persona mueve la izquierda del avatar.
  if (frame.rightHand) putHand('Left', Kalidokit.Hand.solve(frame.rightHand, 'Left'), poseRig?.LeftHand?.z);
  if (frame.leftHand) putHand('Right', Kalidokit.Hand.solve(frame.leftHand, 'Right'), poseRig?.RightHand?.z);

  if (frame.face) {
    const face = Kalidokit.Face.solve(frame.face, {
      runtime: 'mediapipe',
      imageSize: CAMERA_SIZE,
      smoothBlink: false,
      blinkSettings: [0.25, 0.75],
    });
    if (face) {
      put('Neck', face.head, 0.7);
      put('Head', face.head, 0.3);
      expr.blink = clamp01(1 - Math.min(face.eye.l, face.eye.r));
      expr.aa = clamp01(face.mouth.shape.A);
      expr.ih = clamp01(face.mouth.shape.I);
      expr.ou = clamp01(face.mouth.shape.U);
      expr.ee = clamp01(face.mouth.shape.E);
      expr.oh = clamp01(face.mouth.shape.O);
    }
  }

  const solved = { bones, expr };
  return mirror ? solved : reflectSolved(solved);
};
