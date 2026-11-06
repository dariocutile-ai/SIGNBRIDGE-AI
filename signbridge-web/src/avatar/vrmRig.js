// Convierte landmarks de MediaPipe en rotaciones de huesos VRM usando Kalidokit.
// Los signos/ejes dependen de la convención del modelo; ajusta RIG_AXIS_SIGN al probar con el .vrm real.
import * as Kalidokit from 'kalidokit';
import { Euler, MathUtils, Quaternion } from 'three';
import { ANIMATED_BONES } from './clipPlayer';

const CAMERA_SIZE = { width: 640, height: 480 };

// Multiplicadores por eje (x, y, z). Si el avatar gira/dobla al revés con tu modelo, cambia el signo aquí.
export const RIG_AXIS_SIGN = { x: 1, y: 1, z: 1 };

const FINGERS = ['Thumb', 'Index', 'Middle', 'Ring', 'Little'];
// Kalidokit usa nombres VRM 0.x para el pulgar; VRM 1.0 los nombra distinto.
const THUMB_BONE = { Proximal: 'Metacarpal', Intermediate: 'Proximal', Distal: 'Distal' };

const lowerFirst = (name) => name.charAt(0).toLowerCase() + name.slice(1);

const rigRotation = (vrm, name, rotation, dampener = 1, lerp = 0.3) => {
  if (!rotation) return;
  const bone = vrm.humanoid.getNormalizedBoneNode(lowerFirst(name));
  if (!bone) return;
  const euler = new Euler(
    (rotation.x || 0) * dampener * RIG_AXIS_SIGN.x,
    (rotation.y || 0) * dampener * RIG_AXIS_SIGN.y,
    (rotation.z || 0) * dampener * RIG_AXIS_SIGN.z,
  );
  bone.quaternion.slerp(new Quaternion().setFromEuler(euler), lerp);
};

const rigHand = (vrm, side, hand, wristZ) => {
  if (!hand) return;
  const wrist = hand[`${side}Wrist`];
  rigRotation(vrm, `${side}Hand`, { x: wrist?.x, y: wrist?.y, z: wristZ }, 1, 0.4);
  FINGERS.forEach((finger) => {
    ['Proximal', 'Intermediate', 'Distal'].forEach((joint) => {
      const source = hand[`${side}${finger}${joint}`];
      if (!source) return;
      const target = finger === 'Thumb' ? THUMB_BONE[joint] : joint;
      // Los dedos que no son el pulgar no tienen "Intermediate" duplicado: ya coinciden con VRM.
      rigRotation(vrm, `${side}${finger}${target}`, source, 1, 0.5);
    });
  });
};

const setExpression = (vrm, name, value, lerp = 0.5) => {
  const manager = vrm.expressionManager;
  if (!manager || !manager.getExpression(name)) return;
  manager.setValue(name, MathUtils.lerp(manager.getValue(name) || 0, value, lerp));
};

/**
 * Aplica un fotograma del reproductor de clips (o el reposo si no hay clip) a los huesos del VRM.
 * `frame` = { quats, expr, idleQuats } de ClipPlayer.update().
 */
export const applyClipFrame = (vrm, frame, time = 0) => {
  const breathe = Math.sin(time * 1.6) * 0.012;
  const breathQuat = new Quaternion().setFromEuler(new Euler(breathe, 0, 0));
  ANIMATED_BONES.forEach((name) => {
    const bone = vrm.humanoid.getNormalizedBoneNode(name);
    if (!bone) return;
    const target = frame.quats[name] || frame.idleQuats[name];
    const speed = frame.quats[name] ? 0.28 : 0.12;
    if (name === 'chest' && !frame.quats[name]) {
      bone.quaternion.slerp(target.clone().multiply(breathQuat), speed);
    } else {
      bone.quaternion.slerp(target, speed);
    }
  });
  const blink = Math.sin(time * 0.9) > 0.995 ? 1 : 0;
  setExpression(vrm, 'blink', frame.expr.blink ?? blink, 0.7);
  Object.entries(frame.expr).forEach(([name, value]) => {
    if (name !== 'blink') setExpression(vrm, name, value, 0.4);
  });
};

/** Imita en vivo un fotograma del bus (modo espejo). */
export const applyMirrorFrame = (vrm, frame) => {
  if (!frame) return;
  let poseRig = null;
  if (frame.pose && frame.poseWorld) {
    poseRig = Kalidokit.Pose.solve(frame.poseWorld, frame.pose, {
      runtime: 'mediapipe',
      imageSize: CAMERA_SIZE,
      enableLegs: false,
    });
    rigRotation(vrm, 'Chest', poseRig.Spine, 0.25, 0.3);
    rigRotation(vrm, 'Spine', poseRig.Spine, 0.45, 0.3);
    rigRotation(vrm, 'RightUpperArm', poseRig.RightUpperArm, 1, 0.3);
    rigRotation(vrm, 'RightLowerArm', poseRig.RightLowerArm, 1, 0.3);
    rigRotation(vrm, 'LeftUpperArm', poseRig.LeftUpperArm, 1, 0.3);
    rigRotation(vrm, 'LeftLowerArm', poseRig.LeftLowerArm, 1, 0.3);
  }

  // La cámara va en espejo: la mano derecha de la persona controla la izquierda del avatar.
  if (frame.rightHand) {
    rigHand(vrm, 'Left', Kalidokit.Hand.solve(frame.rightHand, 'Left'), poseRig?.LeftHand?.z);
  }
  if (frame.leftHand) {
    rigHand(vrm, 'Right', Kalidokit.Hand.solve(frame.leftHand, 'Right'), poseRig?.RightHand?.z);
  }

  if (frame.face) {
    const face = Kalidokit.Face.solve(frame.face, {
      runtime: 'mediapipe',
      imageSize: CAMERA_SIZE,
      smoothBlink: false,
      blinkSettings: [0.25, 0.75],
    });
    if (face) {
      rigRotation(vrm, 'Neck', face.head, 0.7, 0.3);
      rigRotation(vrm, 'Head', face.head, 0.3, 0.3);
      setExpression(vrm, 'blink', 1 - Math.min(face.eye.l, face.eye.r), 0.5);
      setExpression(vrm, 'aa', face.mouth.shape.A, 0.4);
      setExpression(vrm, 'ih', face.mouth.shape.I, 0.4);
      setExpression(vrm, 'ou', face.mouth.shape.U, 0.4);
      setExpression(vrm, 'ee', face.mouth.shape.E, 0.4);
      setExpression(vrm, 'oh', face.mouth.shape.O, 0.4);
    }
  }
};
