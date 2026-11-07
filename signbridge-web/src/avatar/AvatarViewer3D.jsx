import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import { avatarBus } from './avatarBus';
import { applyClipFrame, applyLiveFrame } from './vrmRig';
import { ClipPlayer } from './clipPlayer';
import { CLIP_LIBRARY } from './clips';

const DEFAULT_MODEL_URL = `${import.meta.env.BASE_URL}models/avatar.vrm`;

const VrmModel = ({ url, live, playRequest, speed = 1, onGloss, onLoaded, onError }) => {
  const [vrm, setVrm] = useState(null);
  const clock = useRef(0);
  const [clipPlayer] = useState(() => new ClipPlayer(CLIP_LIBRARY));

  useEffect(() => {
    const p = clipPlayer;
    p.onGloss = (gloss) => onGloss?.(gloss);
    if (import.meta.env.DEV) window.__player = p;
    return () => { p.onGloss = null; };
  }, [clipPlayer, onGloss]);

  useEffect(() => {
    clipPlayer.speed = speed;
  }, [clipPlayer, speed]);

  useEffect(() => {
    if (!playRequest) return;
    if (playRequest.stop) clipPlayer.stop();
    else if (playRequest.clip) clipPlayer.playClip(playRequest.clip);
    else if (playRequest.glosses?.length) clipPlayer.play(playRequest.glosses);
  }, [clipPlayer, playRequest]);
  const callbacks = useRef({ onLoaded, onError });
  useEffect(() => { callbacks.current = { onLoaded, onError }; });

  useEffect(() => {
    const { onLoaded, onError } = {
      onLoaded: () => callbacks.current.onLoaded?.(),
      onError: (message) => callbacks.current.onError?.(message),
    };
    let cancelled = false;
    let loaded = null;
    const loader = new GLTFLoader();
    loader.register((parser) => new VRMLoaderPlugin(parser));
    loader.load(
      url,
      (gltf) => {
        const model = gltf.userData.vrm;
        if (cancelled || !model) {
          if (!model) onError?.('El archivo no es un modelo VRM válido.');
          return;
        }
        VRMUtils.removeUnnecessaryVertices(gltf.scene);
        VRMUtils.combineSkeletons(gltf.scene);
        VRMUtils.rotateVRM0(model);
        model.scene.traverse((object) => { object.frustumCulled = false; });
        loaded = model;
        setVrm(model);
        onLoaded?.();
      },
      undefined,
      () => { if (!cancelled) onError?.('No se encontró el modelo avatar.vrm.'); },
    );
    return () => {
      cancelled = true;
      if (loaded) VRMUtils.deepDispose(loaded.scene);
    };
  }, [url]);

  useEffect(() => {
    if (!live) return undefined;
    return avatarBus.subscribe();
  }, [live]);

  useFrame((_, delta) => {
    if (!vrm) return;
    clock.current += delta;
    const frame = live ? avatarBus.getLatest() : null;
    if (frame) {
      try {
        applyLiveFrame(vrm, frame, live);
      } catch {
        // Un fotograma incompleto no debe romper el render.
      }
    } else {
      applyClipFrame(vrm, clipPlayer.update(delta), clock.current);
    }
    vrm.update(delta);
  });

  return vrm ? <primitive object={vrm.scene} /> : null;
};

const AvatarViewer3D = ({ modelUrl = DEFAULT_MODEL_URL, mirror = false, live = null, playRequest = null, speed = 1, onGloss, className = 'h-80' }) => {
  // `mirror` (compatibilidad) equivale a live = { mirror: true }.
  const liveMode = useMemo(() => live || (mirror ? { mirror: true } : null), [live, mirror]);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);

  return (
    <div className={`relative w-full overflow-hidden rounded-xl border border-slate-700 bg-slate-900/80 ${className}`}>
      <Canvas camera={{ position: [0, 1.25, 2.3], fov: 30 }} dpr={[1, 2]} gl={{ antialias: true }}>
        <ambientLight intensity={1.1} />
        <directionalLight position={[1.5, 2.5, 2]} intensity={1.6} />
        <Suspense fallback={null}>
          <VrmModel
            url={modelUrl}
            live={liveMode}
            playRequest={playRequest}
            speed={speed}
            onGloss={onGloss}
            onLoaded={() => { setReady(true); setError(''); }}
            onError={setError}
          />
        </Suspense>
        <OrbitControls target={[0, 1.2, 0]} enablePan={false} minDistance={0.8} maxDistance={4} />
      </Canvas>
      {!ready && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4 text-center text-xs font-semibold text-slate-300" role="status">
          {error
            ? `${error} Colócalo en signbridge-web/public/models/avatar.vrm.`
            : 'Cargando avatar…'}
        </div>
      )}
    </div>
  );
};

export default AvatarViewer3D;
