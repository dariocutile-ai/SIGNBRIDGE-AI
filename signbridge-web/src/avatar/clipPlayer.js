import { Euler, Quaternion } from 'three';
import { handShape } from './clips/handShapes';

const GAP_SECONDS = 0.18;
const smooth = (t) => t * t * (3 - 2 * t);

/**
 * Pose de reposo (euler por hueso). Brazos abajo; el VRM llega en T-pose.
 * Ejes derivados para VRM 1.0 (mira a +Z, izquierda del personaje en +X).
 */
export const IDLE_POSE = {
  leftUpperArm: [0, 0, -1.15],
  rightUpperArm: [0, 0, 1.15],
  leftLowerArm: [0, 0, -0.12],
  rightLowerArm: [0, 0, 0.12],
  chest: [0, 0, 0],
  spine: [0, 0, 0],
  neck: [0, 0, 0],
  head: [0, 0, 0],
  leftHand: [0, 0, 0],
  rightHand: [0, 0, 0],
  ...handShape('left', 'relaxed'),
  ...handShape('right', 'relaxed'),
};

const toQuat = ([x, y, z]) => new Quaternion().setFromEuler(new Euler(x, y, z));
const IDLE_QUATS = Object.fromEntries(Object.entries(IDLE_POSE).map(([name, e]) => [name, toQuat(e)]));
export const ANIMATED_BONES = Object.keys(IDLE_POSE);

/**
 * Compila un clip: { gloss, duration, keys: [{ t, bones, left, right, expr }] }
 * `left`/`right` son nombres de formas de mano; `bones` son eulers por hueso.
 */
export const compileClip = (clip) => {
  const tracks = {};
  const exprTracks = {};
  [...clip.keys].sort((a, b) => a.t - b.t).forEach((key) => {
    const bones = {
      ...(key.left ? handShape('left', key.left) : {}),
      ...(key.right ? handShape('right', key.right) : {}),
      ...(key.bones || {}),
    };
    Object.entries(bones).forEach(([name, euler]) => {
      (tracks[name] ||= []).push({ t: key.t, q: toQuat(euler) });
    });
    Object.entries(key.expr || {}).forEach(([name, value]) => {
      (exprTracks[name] ||= []).push({ t: key.t, v: value });
    });
  });
  return { gloss: clip.gloss, duration: clip.duration, tracks, exprTracks };
};

const sampleTrack = (track, t, restQuat, out) => {
  // Antes de la primera clave y después de la última se vuelve al reposo; el suavizado del rig hace la transición.
  if (t < track[0].t) return out.copy(restQuat);
  const last = track[track.length - 1];
  if (t >= last.t) return out.copy(t > last.t + 0.35 ? restQuat : last.q);
  for (let i = 0; i < track.length - 1; i += 1) {
    const a = track[i];
    const b = track[i + 1];
    if (t >= a.t && t < b.t) return out.slerpQuaternions(a.q, b.q, smooth((t - a.t) / (b.t - a.t)));
  }
  return out.copy(restQuat);
};

export class ClipPlayer {
  constructor(clipLibrary) {
    this.library = clipLibrary;
    this.queue = [];
    this.current = null;
    this.time = 0;
    this.gap = 0;
    this.onGloss = null;
    this.onIdle = null;
    this.freeze = null;
    this.speed = 1; // multiplicador de reproducción (0.5 = mitad de velocidad)
  }

  play(glosses) {
    this.queue = glosses.filter((gloss) => this.library[gloss]);
    this.current = null;
    this.gap = 0;
    this._next();
  }

  /** Reproduce un clip compilado que no está en la biblioteca (vista previa de una grabación). */
  playClip(clip) {
    this.queue = [];
    this.current = clip;
    this.time = 0;
    this.gap = 0;
    this.onGloss?.(clip.gloss || 'VISTA_PREVIA');
  }

  stop() {
    this.queue = [];
    this.current = null;
    this.onGloss?.(null);
  }

  get busy() {
    return Boolean(this.current) || this.gap > 0 || this.queue.length > 0;
  }

  _next() {
    const gloss = this.queue.shift();
    if (!gloss) {
      this.current = null;
      this.onGloss?.(null);
      this.onIdle?.();
      return;
    }
    this.current = this.library[gloss];
    this.time = 0;
    this.onGloss?.(gloss);
  }

  /** Avanza el reloj y devuelve { quats: {hueso: Quaternion}, expr: {nombre: valor} } de este fotograma. */
  update(delta) {
    if (this.current) {
      // `freeze` (solo depuración): fija el reloj del clip en un instante para inspeccionar poses.
      this.time = this.freeze ?? this.time + delta * this.speed;
      if (this.freeze == null && this.time >= this.current.duration) {
        this.current = null;
        this.gap = GAP_SECONDS;
      }
    } else if (this.gap > 0) {
      this.gap -= delta * this.speed;
      if (this.gap <= 0) this._next();
    } else if (this.queue.length) {
      this._next();
    }

    const quats = {};
    const expr = {};
    if (this.current) {
      Object.entries(this.current.tracks).forEach(([name, track]) => {
        quats[name] = sampleTrack(track, this.time, IDLE_QUATS[name] || new Quaternion(), new Quaternion());
      });
      Object.entries(this.current.exprTracks).forEach(([name, track]) => {
        let value = track[0].v;
        for (let i = 0; i < track.length - 1; i += 1) {
          if (this.time >= track[i].t && this.time < track[i + 1].t) {
            value = track[i].v + (track[i + 1].v - track[i].v) * smooth((this.time - track[i].t) / (track[i + 1].t - track[i].t));
          } else if (this.time >= track[track.length - 1].t) value = track[track.length - 1].v;
        }
        expr[name] = value;
      });
    }
    return { quats, expr, idleQuats: IDLE_QUATS };
  }
}
