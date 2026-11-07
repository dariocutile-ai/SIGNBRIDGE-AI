// Aplica poses (reproductor de clips o imitación en vivo) a los huesos de un modelo VRM.
// La conversión de landmarks a rotaciones vive en solver.js (ajusta RIG_AXIS_SIGN allí si tu modelo gira al revés).
import { Euler, MathUtils, Quaternion } from 'three';
import { ANIMATED_BONES } from './clipPlayer';
import { solveFrame } from './solver';

const lerpFor = (name) => (/Thumb|Index|Middle|Ring|Little/.test(name) ? 0.5 : /Hand$/.test(name) ? 0.4 : 0.3);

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

/**
 * Imita en vivo un fotograma del bus. `mirror: true` = como un espejo; `false` = firma como la persona
 * (es lo mismo que se guardará al grabar una seña).
 */
export const applyLiveFrame = (vrm, frame, { mirror = true } = {}) => {
  if (!frame) return;
  const solved = solveFrame(frame, { mirror });
  Object.entries(solved.bones).forEach(([name, [x, y, z]]) => {
    const bone = vrm.humanoid.getNormalizedBoneNode(name);
    if (bone) bone.quaternion.slerp(new Quaternion().setFromEuler(new Euler(x, y, z)), lerpFor(name));
  });
  Object.entries(solved.expr).forEach(([name, value]) => setExpression(vrm, name, value, name === 'blink' ? 0.5 : 0.4));
};
