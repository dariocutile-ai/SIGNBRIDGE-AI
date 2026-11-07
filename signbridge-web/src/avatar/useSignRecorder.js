import { useCallback, useEffect, useRef, useState } from 'react';
import { avatarBus } from './avatarBus';
import { solveFrame } from './solver';
import { MAX_RECORD_SECONDS, RECORD_FPS, analyzeKeys, samplesToKeys } from './recording';

const COUNTDOWN_SECONDS = 3;

/**
 * Graba una seña a partir de los fotogramas de MediaPipe que ya publica la cámara.
 * Fases: idle -> countdown -> recording -> review. `swapSides` invierte izquierda/derecha
 * (úsalo si al previsualizar el avatar usa la mano contraria a la tuya).
 */
export const useSignRecorder = ({ swapSides = false } = {}) => {
  const [phase, setPhase] = useState('idle');
  const [countdown, setCountdown] = useState(COUNTDOWN_SECONDS);
  const [elapsed, setElapsed] = useState(0);
  const [result, setResult] = useState(null); // { keys, duration, analysis }
  const [error, setError] = useState('');
  const [signal, setSignal] = useState({ receiving: false, hands: false });

  const swapRef = useRef(swapSides);
  const samples = useRef([]);
  const timers = useRef({ countdown: null, capture: null });
  const lastTimestamp = useRef(null);

  useEffect(() => { swapRef.current = swapSides; }, [swapSides]);

  // Mientras el estudio está abierto, el bus publica fotogramas; aquí se vigila que lleguen.
  useEffect(() => {
    const unsubscribe = avatarBus.subscribe();
    let previous = null;
    const watcher = window.setInterval(() => {
      const frame = avatarBus.getLatest();
      const receiving = Boolean(frame) && frame.timestampMs !== previous;
      previous = frame?.timestampMs ?? null;
      setSignal({ receiving, hands: receiving && Boolean(frame.leftHand || frame.rightHand) });
    }, 400);
    return () => { window.clearInterval(watcher); unsubscribe(); };
  }, []);

  const clearTimers = useCallback(() => {
    window.clearTimeout(timers.current.countdown);
    window.clearInterval(timers.current.capture);
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  const stop = useCallback(() => {
    clearTimers();
    const { keys, duration } = samplesToKeys(samples.current, { fps: RECORD_FPS });
    if (keys.length < 2) {
      setError('No llegaron fotogramas de la cámara. Enciende la cámara, ponte frente a ella y vuelve a intentarlo.');
      setPhase('idle');
      return;
    }
    setResult({ keys, duration, analysis: analyzeKeys(keys) });
    setPhase('review');
  }, [clearTimers]);

  const beginRecording = useCallback(() => {
    samples.current = [];
    lastTimestamp.current = null;
    const startedAt = performance.now();
    setElapsed(0);
    setPhase('recording');
    timers.current.capture = window.setInterval(() => {
      const seconds = (performance.now() - startedAt) / 1000;
      const frame = avatarBus.getLatest();
      if (frame && frame.timestampMs !== lastTimestamp.current) {
        lastTimestamp.current = frame.timestampMs;
        try {
          samples.current.push({ t: seconds, solved: solveFrame(frame, { mirror: swapRef.current }) });
        } catch {
          // Un fotograma incompleto se ignora; no debe cortar la grabación.
        }
      }
      setElapsed(seconds);
      if (seconds >= MAX_RECORD_SECONDS) stop();
    }, Math.round(1000 / RECORD_FPS));
  }, [stop]);

  const start = useCallback(() => {
    setError('');
    setResult(null);
    setPhase('countdown');
    let remaining = COUNTDOWN_SECONDS;
    setCountdown(remaining);
    const tick = () => {
      remaining -= 1;
      if (remaining <= 0) { beginRecording(); return; }
      setCountdown(remaining);
      timers.current.countdown = window.setTimeout(tick, 1000);
    };
    timers.current.countdown = window.setTimeout(tick, 1000);
  }, [beginRecording]);

  const cancel = useCallback(() => {
    clearTimers();
    setPhase('idle');
    setResult(null);
    setError('');
  }, [clearTimers]);

  return { phase, countdown, elapsed, result, error, signal, start, stop, cancel, maxSeconds: MAX_RECORD_SECONDS };
};
