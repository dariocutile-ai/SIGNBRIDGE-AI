// Puente ligero entre el worker de MediaPipe (CameraPanel) y el avatar 3D.
// Guarda solo el último fotograma; no usa estado de React para no re-renderizar por frame.
import { POSE_FEATURE_OFFSET, FACE_FEATURE_OFFSET } from '../components/camera/constants';

const HAND_POINTS = 21;
const POSE_POINTS = 33;
const FACE_POINTS = 478;

let latestFrame = null;
let subscribers = 0;

const toPoints = (flat, offset, count) => {
  const points = new Array(count);
  for (let i = 0; i < count; i += 1) {
    const o = offset + i * 3;
    points[i] = { x: flat[o], y: flat[o + 1], z: flat[o + 2] };
  }
  return points;
};

export const avatarBus = {
  subscribe() {
    subscribers += 1;
    return () => {
      subscribers = Math.max(0, subscribers - 1);
      if (subscribers === 0) latestFrame = null;
    };
  },
  hasSubscribers: () => subscribers > 0,
  // `results` es el mensaje 'result' del worker holístico.
  publish(results) {
    if (subscribers === 0 || !results?.features) return;
    const f = results.features;
    const pw = results.poseWorld;
    latestFrame = {
      timestampMs: results.timestampMs,
      leftHand: results.leftVisible ? toPoints(f, 0, HAND_POINTS) : null,
      rightHand: results.rightVisible ? toPoints(f, HAND_POINTS * 3, HAND_POINTS) : null,
      pose: results.poseVisible ? toPoints(f, POSE_FEATURE_OFFSET, POSE_POINTS) : null,
      poseWorld: results.poseVisible && pw ? toPoints(pw, 0, POSE_POINTS) : null,
      face: results.faceVisible ? toPoints(f, FACE_FEATURE_OFFSET, FACE_POINTS) : null,
    };
  },
  getLatest: () => latestFrame,
};
