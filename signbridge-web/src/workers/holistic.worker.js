import { FilesetResolver, HolisticLandmarker } from '@mediapipe/tasks-vision';

const HAND_POINTS = 21;
const POSE_POINTS = 33;
const FACE_POINTS = 478;
const BLENDSHAPE_COUNT = 52;
const HAND_FEATURES = HAND_POINTS * 3 * 2;
const POSE_FEATURES = POSE_POINTS * 3;
const FACE_FEATURES = FACE_POINTS * 3;
const FRAME_FEATURES = HAND_FEATURES + POSE_FEATURES + FACE_FEATURES + BLENDSHAPE_COUNT;
const MODEL_SHA256 = 'e2dab61191e2dcd0a15f943d8e3ed1dce13c82dfa597b9dd39f562975a50c3f8';

let landmarker = null;

const flattenPoints = (landmarks, expectedCount, target, offset) => {
  const points = landmarks?.length === expectedCount ? landmarks : [];
  for (let index = 0; index < expectedCount; index += 1) {
    const point = points[index];
    const pointOffset = offset + index * 3;
    target[pointOffset] = point?.x ?? 0;
    target[pointOffset + 1] = point?.y ?? 0;
    target[pointOffset + 2] = point?.z ?? 0;
  }
  return points.length === expectedCount;
};

const sha256Hex = async (buffer) => {
  const digest = await self.crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, '0')).join('');
};

const initialize = async ({ wasmBaseUrl, modelUrl }) => {
  const [fileset, modelResponse] = await Promise.all([
    FilesetResolver.forVisionTasks(wasmBaseUrl, true),
    fetch(modelUrl, { cache: 'force-cache' }),
  ]);
  if (!modelResponse.ok) throw new Error('No se pudo cargar el modelo holístico local.');
  const modelBuffer = await modelResponse.arrayBuffer();
  if ((await sha256Hex(modelBuffer)) !== MODEL_SHA256) {
    throw new Error('La verificación de integridad del modelo holístico falló.');
  }

  landmarker = await HolisticLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetBuffer: new Uint8Array(modelBuffer) },
    runningMode: 'VIDEO',
    outputFaceBlendshapes: true,
    minFaceDetectionConfidence: 0.6,
    minFacePresenceConfidence: 0.6,
    minPoseDetectionConfidence: 0.6,
    minPosePresenceConfidence: 0.6,
    minHandLandmarksConfidence: 0.55,
  });
  self.postMessage({
    type: 'ready',
    handConnections: HolisticLandmarker.HAND_CONNECTIONS,
    poseConnections: HolisticLandmarker.POSE_CONNECTIONS,
  });
};

const processFrame = ({ bitmap, timestampMs, requestId }) => {
  try {
    if (!landmarker) throw new Error('El detector holístico todavía no está listo.');
    const result = landmarker.detectForVideo(bitmap, timestampMs);
    const features = new Float32Array(FRAME_FEATURES);
    const leftHand = result.leftHandLandmarks?.[0] ?? [];
    const rightHand = result.rightHandLandmarks?.[0] ?? [];
    const pose = result.poseLandmarks?.[0] ?? [];
    const face = result.faceLandmarks?.[0] ?? [];
    const leftVisible = flattenPoints(leftHand, HAND_POINTS, features, 0);
    const rightVisible = flattenPoints(rightHand, HAND_POINTS, features, HAND_POINTS * 3);
    const poseVisible = flattenPoints(pose, POSE_POINTS, features, HAND_FEATURES);
    const faceVisible = flattenPoints(face, FACE_POINTS, features, HAND_FEATURES + POSE_FEATURES);

    const categories = result.faceBlendshapes?.[0]?.categories ?? [];
    const sortedCategories = [...categories].sort((left, right) => (
      left.categoryName < right.categoryName ? -1 : left.categoryName > right.categoryName ? 1 : 0
    ));
    const blendshapeOffset = HAND_FEATURES + POSE_FEATURES + FACE_FEATURES;
    sortedCategories.slice(0, BLENDSHAPE_COUNT).forEach((category, index) => {
      features[blendshapeOffset + index] = category.score ?? 0;
    });

    // Landmarks 3D de postura en metros (solo para el avatar; no forma parte del vector de rasgos del modelo).
    const poseWorld = new Float32Array(POSE_FEATURES);
    flattenPoints(result.poseWorldLandmarks?.[0], POSE_POINTS, poseWorld, 0);

    const payload = {
      type: 'result',
      requestId,
      timestampMs,
      features,
      poseWorld,
      leftVisible,
      rightVisible,
      handCount: Number(leftVisible) + Number(rightVisible),
      poseVisible,
      faceVisible,
      blendshapesVisible: sortedCategories.length === BLENDSHAPE_COUNT,
    };
    self.postMessage(payload, [features.buffer]);
  } catch (error) {
    self.postMessage({ type: 'frame-error', requestId, message: error?.message || 'No se pudo procesar el fotograma.' });
  } finally {
    bitmap?.close?.();
  }
};

self.onmessage = async ({ data }) => {
  if (data?.type === 'init') {
    try {
      await initialize(data);
    } catch (error) {
      self.postMessage({ type: 'init-error', message: error?.message || 'No se pudo iniciar MediaPipe Holistic.' });
    }
    return;
  }
  if (data?.type === 'frame') processFrame(data);
  if (data?.type === 'close') {
    landmarker?.close();
    landmarker = null;
    self.close();
  }
};
