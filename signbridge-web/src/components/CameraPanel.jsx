import { useState, useEffect, useRef, useCallback } from 'react';
import { Camera, Lock, Unlock, Play, Square, Terminal, Hand, CheckCircle2, Lightbulb, Ruler } from 'lucide-react';
import { toast } from 'sonner';
import { useAutoAnimate } from '@formkit/auto-animate/react';
import confetti from 'canvas-confetti';

import { apiService } from '../services/api';
import { avatarBus } from '../avatar/avatarBus';
import { queryClient } from '../api/queryClient';
import { runTrainingJob } from '../api/trainingJob';
import { typedApi } from '../api/client';
import { loadLocalModel } from '../inference/localModel';
import { createPredictionRecorder } from '../inference/predictionRecorder';
import { utils } from '../utils/helpers';

// ── Subcomponentes extraídos ──────────────────────────────────
import {
  CameraModals,
  CaptureAssistant,
  DynamicMode,
  TrainMode,
  CameraFeed,
  PredictionBar,
  StatusGrid,
  ControlButtons,
  BottomPanel,
} from './camera';

// ── Constantes y utilidades ───────────────────────────────────
import {
  CAMERA_WIDTH,
  CAMERA_HEIGHT,
  HOLISTIC_FRAME_INTERVAL_MS,
  PREDICT_INTERVAL_MS,
  UI_UPDATE_INTERVAL_MS,
  SEQUENCE_SAMPLE_INTERVAL_MS,
  MIN_SEQUENCE_DURATION_MS,
  MAX_SEQUENCE_DURATION_MS,
  MIN_SEQUENCE_FRAMES,
  MAX_SEQUENCE_FRAMES,
  HAND_FEATURE_COUNT,
  POSE_FEATURE_OFFSET,
  POSE_POINT_COUNT,
  FACE_FEATURE_OFFSET,
  BLENDSHAPE_FEATURE_OFFSET,
  FRAME_FEATURE_COUNT,
  STABLE_PREDICTION_WINDOW,
  SIGN_REPEAT_DELAY_MS,
  EMPTY_HAND_RESET_MS,
  WS_RECONNECT_BASE_MS,
  WS_RECONNECT_MAX_MS,
} from './camera/constants';

import { unpackLandmarks, drawConnections, drawPoints } from './camera/utils';

// ══════════════════════════════════════════════════════════════
// CameraPanel — componente orquestador
// ══════════════════════════════════════════════════════════════
const CameraPanel = ({ onSignDetected, apiStatus, scriptsLoaded, scriptsError, onRetryMediaPipe, isLocked, setIsLocked, kioskMode, onActivity, activeWorkflow = 'translate', onWorkflowChange, modelStatus, onTelemetry, showTechnicalMode = false, settings = {} }) => {
  // ── Estado de cámara y predicción ───────────────────────────
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [prediction, setPrediction] = useState('Esperando...');
  const [confidence, setConfidence] = useState(0);
  const [handsCount, setHandsCount] = useState(0);
  const [poseVisible, setPoseVisible] = useState(false);
  const [faceVisible, setFaceVisible] = useState(false);
  const handsCountRef = useRef(0);
  
  // ── Modo de operación ───────────────────────────────────────
  const [mode, setMode] = useState('IDLE'); 
  const modeRef = useRef('IDLE');
  useEffect(() => { modeRef.current = mode; }, [mode]);

  // ── Estado de captura ───────────────────────────────────────
  const [captureLabel, setCaptureLabel] = useState('');
  const captureLabelRef = useRef('');
  useEffect(() => { captureLabelRef.current = captureLabel; }, [captureLabel]);
  const [participantCode, setParticipantCode] = useState('');
  const participantCodeRef = useRef('');
  const [captureConsent, setCaptureConsent] = useState(false);
  const [captureDatasetSplit, setCaptureDatasetSplit] = useState('development');
  const [captureAssistantCollapsed, setCaptureAssistantCollapsed] = useState(false);
  const [sequenceSummary, setSequenceSummary] = useState({ sequences: 0, participants: 0, classes: [] });
  const [sequenceRecords, setSequenceRecords] = useState([]);
  const [sequenceModelStatus, setSequenceModelStatus] = useState({ model_ready: false });
  const [sequencePrediction, setSequencePrediction] = useState(null);
  const [isSequenceTraining, setIsSequenceTraining] = useState(false);
  const [deletingSequenceId, setDeletingSequenceId] = useState('');

  // ── Estado de academia (gamificado) ─────────────────────────
  const [academyWords, setAcademyWords] = useState(['HOLA', 'AYUDA', 'GRACIAS']);
  const [academyTarget, setAcademyTarget] = useState('');
  const academyTargetRef = useRef('');
  const [academyScore, setAcademyScore] = useState(0);
  const [showAcademySuccess, setShowAcademySuccess] = useState(false);
  const academySuccessRef = useRef(false);
  
  const [comboStreak, setComboStreak] = useState(0);
  const [userLevel, setUserLevel] = useState(1);
  const xpNeeded = userLevel * 500;
  const comboStreakRef = useRef(0);
  const xpNeededRef = useRef(xpNeeded);
  useEffect(() => { comboStreakRef.current = comboStreak; }, [comboStreak]);
  useEffect(() => { xpNeededRef.current = xpNeeded; }, [xpNeeded]);
  
  // ── Estado de UI ────────────────────────────────────────────
  const [captureCount, setCaptureCount] = useState(0);
  const [captureElapsedMs, setCaptureElapsedMs] = useState(0);
  const [confidenceThreshold, setConfidenceThreshold] = useState(60);
  const [modelAlgorithm, setModelAlgorithm] = useState('random_forest');
  const predictIntervalRef = useRef(PREDICT_INTERVAL_MS);
  const stableWindowRef = useRef(STABLE_PREDICTION_WINDOW);
  const showLandmarks = settings.show_landmarks !== false;

  const [modal, setModal] = useState(null); 
  const [promptInput, setPromptInput] = useState('');
  useEffect(() => {
    if (
      activeWorkflow === 'capture'
      && mode === 'IDLE'
      && promptInput.trim()
      && participantCode.trim().length >= 3
      && captureConsent
    ) {
      setCaptureAssistantCollapsed(true);
    }
  }, [activeWorkflow, captureConsent, mode, participantCode, promptInput]);
  
  const [wordBuffer, setWordBuffer] = useState('');
  const wordBufferRef = useRef('');
  const lastSignRef = useRef({ sign: '', time: 0 });
  const wordTimeoutRef = useRef(null);
  const academySuccessTimeoutRef = useRef(null);
  const confettiAnimationFrameRef = useRef(null);

  const [subtitle, setSubtitle] = useState('');
  const subtitleTimeoutRef = useRef(null);

  const [showHUD, setShowHUD] = useState(false);
  const showFps = showHUD || Boolean(settings.show_fps);
  const [fps, setFps] = useState(0);
  const [inferenceTime, setInferenceTime] = useState(0);
  
  // ── Refs internos ───────────────────────────────────────────
  const lastFrameTimeRef = useRef(performance.now());
  const frameCountRef = useRef(0);
  const lastUiUpdateRef = useRef(0);
  const lastHandsUiUpdateRef = useRef(0);
  const lastActivityTimeRef = useRef(0);
  const lastEmptyHandTimeRef = useRef(0);

  const [bufferAnimationRef] = useAutoAnimate();

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const cameraRef = useRef(null);
  const holisticWorkerRef = useRef(null);
  const handConnectionsRef = useRef([]);
  const poseConnectionsRef = useRef([]);
  const holisticReadyRef = useRef(false);
  const frameInFlightRef = useRef(false);
  const frameRequestIdRef = useRef(0);
  const animationFrameRef = useRef(0);
  const wsRef = useRef(null);
  const wsModeRef = useRef('PREDICTING');
  const wsStartRef = useRef(0);
  const wsReconnectTimerRef = useRef(null);
  const processPredictionResultRef = useRef(null);
  const localModelRef = useRef(null);
  const logPredictionsRef = useRef(true);
  const predictionRecorderRef = useRef(null);
  
  const lastPredictTime = useRef(0);
  const inferenceInFlightRef = useRef(false);
  const sequenceFramesRef = useRef([]);
  const sequenceStartTimeRef = useRef(0);
  const lastSequenceSampleTimeRef = useRef(0);
  const sequenceFinalizingRef = useRef(false);
  const finalizeSequenceRef = useRef(null);
  const predictionBuffer = useRef([]);
  const thresholdRef = useRef(60); 
  const currentConfidenceRef = useRef(0);
  const particlesRef = useRef([]); 
  const onResultsRef = useRef(null);

  // ══════════════════════════════════════════════════════════════
  // Callbacks y efectos (lógica sin cambios)
  // ══════════════════════════════════════════════════════════════

  const showToast = useCallback((message, type = 'info') => {
    if (type === 'success') toast.success(message);
    else if (type === 'error') toast.error(message);
    else toast.info(message);
  }, []);

  const refreshSequenceStatus = useCallback(async () => {
    const [summary, status, records] = await Promise.all([
      apiService.getSignSequenceSummary(),
      apiService.getSignSequenceModelStatus(),
      apiService.getSignSequenceRecords(),
    ]);
    setSequenceSummary(summary);
    setSequenceModelStatus(status);
    setSequenceRecords(records);
    return { summary, status, records };
  }, []);

  useEffect(() => {
    refreshSequenceStatus().catch(() => {});
  }, [refreshSequenceStatus]);

  const getCameraErrorMessage = useCallback((error) => {
    if (error?.name === 'NotAllowedError') {
      return 'Chrome bloqueó el acceso a la cámara. Permite Cámara en la configuración del sitio y en la privacidad de Windows, luego vuelve a intentarlo.';
    }
    if (error?.name === 'NotFoundError') {
      return 'El navegador no encontró una cámara disponible. Conéctala o selecciónala en la configuración del sitio.';
    }
    if (error?.name === 'OverconstrainedError') {
      return 'La cámara no soporta la resolución requerida. Se usará la configuración por defecto.';
    }
    if (error?.name === 'NotReadableError') {
      return 'Windows encontró la cámara, pero no pudo abrirla. Cierra Cámara, Zoom, Teams u otra aplicación que la esté usando y prueba otra vez.';
    }
    if (error?.name === 'AbortError') {
      return 'Windows interrumpió el inicio de la cámara. Cierra otras aplicaciones que puedan usarla y vuelve a intentarlo.';
    }
    if (error?.name === 'SecurityError') {
      return 'El navegador o Windows bloqueó el acceso a la cámara. Revisa la privacidad de Windows y los permisos de este sitio.';
    }
    if (error?.name === 'InvalidStateError') {
      return 'La pestaña no está activa. Vuelve a esta pestaña e intenta encender la cámara.';
    }
    if (error?.name === 'MediaDevicesUnavailableError') {
      return 'Este navegador no permite acceder a la cámara desde esta dirección. Abre SignBridge en localhost o 127.0.0.1 y usa Chrome o Edge actualizado.';
    }
    const reason = error?.name ? ` (${error.name})` : '';
    return `No se pudo abrir el dispositivo de cámara${reason}. Comprueba que no esté ocupado y vuelve a intentarlo.`;
  }, []);

  const stopStream = useCallback((stream) => {
    stream?.getTracks?.().forEach((track) => track.stop());
  }, []);

  const toggleCamera = useCallback(() => {
    if (!isCameraActive) setCameraError('');
    setIsCameraActive((active) => !active);
  }, [isCameraActive]);

  const handleThresholdChange = (val) => { setConfidenceThreshold(val); thresholdRef.current = val; };

  useEffect(() => {
    const threshold = Number(settings.confidence_threshold || 70);
    setConfidenceThreshold(threshold);
    thresholdRef.current = threshold;
    predictIntervalRef.current = Number(settings.predict_interval || PREDICT_INTERVAL_MS);
    stableWindowRef.current = Number(settings.stable_window || STABLE_PREDICTION_WINDOW);
  }, [settings.confidence_threshold, settings.predict_interval, settings.stable_window]);

  useEffect(() => {
    let cancelled = false;
    apiService.getDictionaryLabels()
      .then((labels) => {
        if (!cancelled && labels.length) setAcademyWords(labels);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    onTelemetry?.({
      active: isCameraActive,
      hands: handsCount,
      confidence,
      mode,
      sampleCount: captureCount,
    });
  }, [captureCount, confidence, handsCount, isCameraActive, mode, onTelemetry]);

  useEffect(() => {
    if (activeWorkflow === 'translate' && isCameraActive && apiStatus && mode !== 'PREDICTING') {
      setMode('PREDICTING');
      return;
    }
    if (activeWorkflow === 'academy' && isCameraActive && apiStatus && mode !== 'ACADEMY') {
      setMode('ACADEMY');
      const randomWord = academyWords[Math.floor(Math.random() * academyWords.length)];
      setAcademyTarget(randomWord);
      academyTargetRef.current = randomWord;
      return;
    }
    if ((activeWorkflow === 'capture' || activeWorkflow === 'train' || activeWorkflow === 'review' || activeWorkflow === 'dynamic') && mode === 'PREDICTING') {
      setMode('IDLE');
    }
  }, [activeWorkflow, academyWords, apiStatus, isCameraActive, mode]);

  useEffect(() => {
    const recordingInWrongWorkflow = (modeRef.current === 'CAPTURING' && activeWorkflow !== 'capture')
      || (modeRef.current === 'DYNAMIC_CAPTURE' && activeWorkflow !== 'dynamic');
    if (!recordingInWrongWorkflow) return;
    sequenceFramesRef.current = [];
    sequenceFinalizingRef.current = false;
    modeRef.current = 'IDLE';
    setMode('IDLE');
    setCaptureCount(0);
    setCaptureElapsedMs(0);
    showToast('Grabación cancelada al cambiar de modo.', 'error');
  }, [activeWorkflow, showToast]);

  const updateSubtitle = useCallback((text) => {
    setSubtitle(text);
    if (subtitleTimeoutRef.current) clearTimeout(subtitleTimeoutRef.current);
    subtitleTimeoutRef.current = setTimeout(() => setSubtitle(''), 3500);
  }, []);

  const triggerSendBuffer = useCallback(() => {
    if (wordBufferRef.current) { 
      onSignDetected(wordBufferRef.current); 
      setWordBuffer(''); 
      wordBufferRef.current = ''; 
      setSubtitle(''); 
    }
  }, [onSignDetected]);

  const handleManualSend = () => { triggerSendBuffer(); if (wordTimeoutRef.current) clearTimeout(wordTimeoutRef.current); };

  const handleManualDelete = useCallback(() => {
     const newVal = wordBufferRef.current.slice(0, -1);
     setWordBuffer(newVal); wordBufferRef.current = newVal;
     updateSubtitle(newVal);
     if (wordTimeoutRef.current) clearTimeout(wordTimeoutRef.current);
     wordTimeoutRef.current = setTimeout(triggerSendBuffer, 3000); 
  }, [triggerSendBuffer, updateSubtitle]);

  // Funcion para disparar confeti
  const fireConfetti = () => {
    try {
      const duration = 2000;
      const end = Date.now() + duration;
      const frame = () => {
        confetti({ particleCount: 4, angle: 60, spread: 55, origin: { x: 0 }, colors: ['#0ea5e9', '#10b981', '#a855f7'] });
        confetti({ particleCount: 4, angle: 120, spread: 55, origin: { x: 1 }, colors: ['#f43f5e', '#f59e0b', '#3b82f6'] });
        if (Date.now() < end) {
          confettiAnimationFrameRef.current = requestAnimationFrame(frame);
        } else {
          confettiAnimationFrameRef.current = null;
        }
      };
      frame();
    } catch { console.log("Confetti not available"); }
  };

  const toggleAcademyMode = () => {
    if (mode === 'ACADEMY') {
        setMode('IDLE');
        onWorkflowChange?.('translate');
        setAcademyTarget('');
        showToast("Modo Academia finalizado", "info");
    } else {
        onWorkflowChange?.('academy');
        setMode('ACADEMY');
        const randomWord = academyWords[Math.floor(Math.random() * academyWords.length)];
        setAcademyTarget(randomWord);
        academyTargetRef.current = randomWord;
        setAcademyScore(0);
        setComboStreak(0);
        showToast("Modo Academia activado. Demuestra lo que sabes.", "success");
    }
  };

  // ── Efecto principal de cámara + worker holístico ───────────
  useEffect(() => {
    const videoElement = videoRef.current;
    if (!scriptsLoaded || !isCameraActive || !videoElement || !canvasRef.current) return;
    let cancelled = false;
    let stream = null;
    let worker = null;
    let lastSentAt = 0;
    let cameraWarning = '';
    let resolveWorkerReady;
    let rejectWorkerReady;
    const workerReady = new Promise((resolve, reject) => {
      resolveWorkerReady = resolve;
      rejectWorkerReady = reject;
    });
    workerReady.catch(() => {});

    const startCamera = async () => {
      try {
        if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
          const unavailable = new Error('Camera access is unavailable in this browser context.');
          unavailable.name = 'MediaDevicesUnavailableError';
          throw unavailable;
        }
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              width: { ideal: CAMERA_WIDTH },
              height: { ideal: CAMERA_HEIGHT },
              frameRate: { ideal: 30, max: 30 },
              facingMode: 'user',
            },
            audio: false,
          });
        } catch (error) {
          if (error?.name !== 'OverconstrainedError') throw error;
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
          cameraWarning = 'La cámara usa su resolución predeterminada; encuadra rostro, torso y manos.';
        }
        if (cancelled || !videoRef.current) {
          stopStream(stream);
          return;
        }

        videoElement.srcObject = stream;
        cameraRef.current = stream;
        await videoElement.play();
        setCameraError(cameraWarning);
      } catch (error) {
        if (cancelled) return;
        const message = getCameraErrorMessage(error);
        setCameraError(message);
        showToast(message, 'error');
        setIsCameraActive(false);
        return;
      }

      try {
        worker = new Worker(new URL('../workers/holistic.worker.js', import.meta.url), {
          type: 'module',
          name: 'signbridge-holistic-landmarker',
        });
        holisticWorkerRef.current = worker;
        worker.onmessage = ({ data }) => {
          if (cancelled) return;
          if (data?.type === 'ready') {
            handConnectionsRef.current = Array.isArray(data.handConnections) ? data.handConnections : [];
            poseConnectionsRef.current = Array.isArray(data.poseConnections) ? data.poseConnections : [];
            holisticReadyRef.current = true;
            resolveWorkerReady();
            return;
          }
          if (data?.type === 'init-error') {
            rejectWorkerReady(new Error(data.message || 'No se pudo iniciar MediaPipe Holistic.'));
            return;
          }
          if (data?.type === 'result' || data?.type === 'frame-error') {
            frameInFlightRef.current = false;
            if (data.type === 'result') onResultsRef.current?.(data);
            else console.warn('MediaPipe skipped a camera frame:', data.message);
          }
        };
        const handleWorkerFailure = (message) => {
          const error = new Error(message || 'El trabajador de MediaPipe falló.');
          if (!holisticReadyRef.current) {
            rejectWorkerReady(error);
            return;
          }
          if (cancelled) return;
          setCameraError(`El detector de señas se interrumpió: ${error.message}`);
          showToast(`El detector de señas se interrumpió: ${error.message}`, 'error');
          setIsCameraActive(false);
        };
        worker.onerror = (event) => handleWorkerFailure(event.message);
        worker.onmessageerror = () => handleWorkerFailure('No se pudo leer la respuesta del trabajador.');

        const appBase = new URL(import.meta.env.BASE_URL, window.location.origin);
        worker.postMessage({
          type: 'init',
          wasmBaseUrl: new URL('mediapipe/wasm/', appBase).href,
          modelUrl: new URL('models/holistic_landmarker.task', appBase).href,
        });

        await workerReady;
        if (cancelled) return;
        setCameraError(cameraWarning);

        const sendFrame = async () => {
          if (cancelled) return;
          const now = performance.now();
          if (videoElement?.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA
            && !frameInFlightRef.current
            && holisticReadyRef.current
            && now - lastSentAt >= HOLISTIC_FRAME_INTERVAL_MS) {
            lastSentAt = now;
            frameInFlightRef.current = true;
            const requestId = ++frameRequestIdRef.current;
            try {
              const bitmap = await createImageBitmap(videoElement);
              if (cancelled) {
                bitmap.close();
                frameInFlightRef.current = false;
              } else {
                worker.postMessage({ type: 'frame', bitmap, timestampMs: Math.round(now), requestId }, [bitmap]);
              }
            } catch (error) {
              frameInFlightRef.current = false;
              console.warn('Camera frame could not be prepared:', error);
            }
          }
          animationFrameRef.current = requestAnimationFrame(sendFrame);
        };
        sendFrame();
      } catch (error) {
        if (cancelled) return;
        const detail = String(error?.message || '').trim();
        const message = detail
          ? `La cámara está encendida, pero el detector no pudo cargarse: ${detail}`
          : 'La cámara está encendida, pero el detector de señas no pudo cargarse. Recarga la página e inténtalo de nuevo.';
        worker?.terminate();
        if (holisticWorkerRef.current === worker) holisticWorkerRef.current = null;
        worker = null;
        holisticReadyRef.current = false;
        handConnectionsRef.current = [];
        poseConnectionsRef.current = [];
        stopStream(stream);
        if (videoElement?.srcObject === stream) videoElement.srcObject = null;
        if (cameraRef.current === stream) cameraRef.current = null;
        setIsCameraActive(false);
        setCameraError(message);
        showToast(message, 'error');
      }
    };

    startCamera();

    return () => {
      cancelled = true;
      if (modeRef.current === 'CAPTURING' || modeRef.current === 'DYNAMIC_CAPTURE') {
        sequenceFramesRef.current = [];
        sequenceFinalizingRef.current = false;
        modeRef.current = 'IDLE';
        setMode('IDLE');
        setCaptureCount(0);
        setCaptureElapsedMs(0);
        showToast('Grabación cancelada porque se cerró la cámara.', 'error');
      }
      cancelAnimationFrame(animationFrameRef.current);
      stopStream(stream);
      if (videoElement?.srcObject === stream) videoElement.srcObject = null;
      if (cameraRef.current === stream) cameraRef.current = null;
      holisticReadyRef.current = false;
      handConnectionsRef.current = [];
      poseConnectionsRef.current = [];
      frameInFlightRef.current = false;
      rejectWorkerReady(new Error('La cámara se cerró.'));
      worker?.postMessage({ type: 'close' });
      worker?.terminate();
      if (holisticWorkerRef.current === worker) holisticWorkerRef.current = null;
      if (wordTimeoutRef.current) clearTimeout(wordTimeoutRef.current);
      if (subtitleTimeoutRef.current) clearTimeout(subtitleTimeoutRef.current);
    };
  }, [getCameraErrorMessage, isCameraActive, scriptsLoaded, showToast, stopStream]);

  // ── Procesamiento de resultados de predicción ───────────────
  const processPredictionResult = useCallback((data, currentMode, startInference) => {
    setInferenceTime((performance.now() - startInference).toFixed(1));

    const probPercent = data.prediction ? Math.round((data.probability || 0) * 100) : 0;
    const now = performance.now();
    if (now - lastUiUpdateRef.current >= UI_UPDATE_INTERVAL_MS) {
      lastUiUpdateRef.current = now;
      setPrediction(data.prediction || 'Detectando...');
      setConfidence(probPercent);
    }
    currentConfidenceRef.current = probPercent;

    if (!data.prediction || probPercent < thresholdRef.current) return;

    predictionBuffer.current.push(data.prediction);
    if (predictionBuffer.current.length < stableWindowRef.current) return;

    const counts = predictionBuffer.current.reduce((acc, val) => {
      acc[val] = (acc[val] || 0) + 1;
      return acc;
    }, {});
    const mostFrequent = Object.keys(counts).reduce((a, b) => counts[a] > counts[b] ? a : b);
    predictionBuffer.current = [];

    const currentTime = Date.now();
    if (mostFrequent === lastSignRef.current.sign && currentTime - lastSignRef.current.time <= SIGN_REPEAT_DELAY_MS) return;

    lastSignRef.current = { sign: mostFrequent, time: currentTime };

    if (currentMode === 'ACADEMY') {
      if (mostFrequent === academyTargetRef.current && !academySuccessRef.current) {
        academySuccessRef.current = true;
        setShowAcademySuccess(true);
        utils.playSound('receive', false);

        setComboStreak((currentCombo) => {
          const newCombo = currentCombo + 1;
          const pointsEarned = 100 * (newCombo > 1 ? 1.5 : 1);

          setAcademyScore((score) => {
            const newScore = score + pointsEarned;
            if (newScore >= xpNeededRef.current) {
              setUserLevel((level) => level + 1);
              fireConfetti();
              utils.playSound('success', false);
            } else if (newCombo % 3 === 0) {
              fireConfetti();
            }
            return newScore;
          });

          return newCombo;
        });

        if (academySuccessTimeoutRef.current) clearTimeout(academySuccessTimeoutRef.current);
        academySuccessTimeoutRef.current = setTimeout(() => {
          academySuccessTimeoutRef.current = null;
          setShowAcademySuccess(false);
          academySuccessRef.current = false;
          const nextWord = academyWords[Math.floor(Math.random() * academyWords.length)];
          setAcademyTarget(nextWord);
          academyTargetRef.current = nextWord;
        }, 1800);
      } else if (mostFrequent !== academyTargetRef.current && probPercent > 70 && comboStreakRef.current > 0) {
        setComboStreak(0);
      }
      return;
    }

    if (mostFrequent === 'ESPACIO' || mostFrequent === 'SPACE') {
      triggerSendBuffer();
      return;
    }

    if (mostFrequent === 'BORRAR' || mostFrequent === 'DELETE') {
      handleManualDelete();
      return;
    }

    const prefix = (mostFrequent.length > 1 && wordBufferRef.current.length > 0) ? ' ' : '';
    const newVal = wordBufferRef.current + prefix + mostFrequent;
    setWordBuffer(newVal);
    wordBufferRef.current = newVal;
    updateSubtitle(newVal);
    if (wordTimeoutRef.current) clearTimeout(wordTimeoutRef.current);
    wordTimeoutRef.current = setTimeout(triggerSendBuffer, 2200);
  }, [academyWords, handleManualDelete, triggerSendBuffer, updateSubtitle]);

  useEffect(() => {
    processPredictionResultRef.current = processPredictionResult;
  }, [processPredictionResult]);

  // ── Modelo local (ONNX en el navegador) ─────────────────────
  const localInference = Boolean(settings.local_inference);
  useEffect(() => {
    logPredictionsRef.current = settings.log_predictions !== false;
  }, [settings.log_predictions]);

  useEffect(() => {
    localModelRef.current = null;
    if (!localInference || !apiStatus) return undefined;
    let cancelled = false;
    predictionRecorderRef.current = createPredictionRecorder((record) => typedApi.recordPrediction(record));
    loadLocalModel()
      .then((model) => {
        if (cancelled) return;
        localModelRef.current = model;
        toast.success('Reconocimiento en este equipo activado.');
      })
      .catch((error) => {
        if (cancelled) return;
        console.warn('Modelo local no disponible; se usa el servidor.', error);
        toast.info(`Se usa el servidor: ${error.message || 'el modelo local no está disponible.'}`);
      });
    return () => {
      cancelled = true;
      localModelRef.current = null;
    };
  }, [localInference, apiStatus]);

  // ── Limpieza de timers ──────────────────────────────────────
  useEffect(() => () => {
    if (wordTimeoutRef.current) clearTimeout(wordTimeoutRef.current);
    if (subtitleTimeoutRef.current) clearTimeout(subtitleTimeoutRef.current);
    if (academySuccessTimeoutRef.current) clearTimeout(academySuccessTimeoutRef.current);
    if (wsReconnectTimerRef.current) clearTimeout(wsReconnectTimerRef.current);
    if (confettiAnimationFrameRef.current) cancelAnimationFrame(confettiAnimationFrameRef.current);
  }, []);

  // ── WebSocket de predicción ─────────────────────────────────
  useEffect(() => {
    if (!apiStatus) return;

    let disposed = false;
    let reconnectAttempt = 0;

    const clearReconnectTimer = () => {
      if (wsReconnectTimerRef.current) {
        clearTimeout(wsReconnectTimerRef.current);
        wsReconnectTimerRef.current = null;
      }
    };

    const connectPredictionSocket = () => {
      if (disposed) return;

      const socket = apiService.createPredictSocket();
      wsRef.current = socket;

      socket.onopen = () => {
        reconnectAttempt = 0;
      };

      socket.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          inferenceInFlightRef.current = false;
          if (!data.error) {
            processPredictionResultRef.current?.(data, wsModeRef.current, wsStartRef.current || performance.now());
          }
        } catch (error) {
          console.error(error);
          inferenceInFlightRef.current = false;
        }
      };

      socket.onerror = () => {
        inferenceInFlightRef.current = false;
      };

      socket.onclose = () => {
        if (wsRef.current === socket) wsRef.current = null;
        inferenceInFlightRef.current = false;

        if (!disposed) {
          reconnectAttempt += 1;
          const delay = Math.min(WS_RECONNECT_BASE_MS * reconnectAttempt, WS_RECONNECT_MAX_MS);
          clearReconnectTimer();
          wsReconnectTimerRef.current = setTimeout(connectPredictionSocket, delay);
        }
      };
    };

    connectPredictionSocket();

    return () => {
      disposed = true;
      clearReconnectTimer();
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [apiStatus]);

  // ── Finalización de secuencia de captura ────────────────────
  const finalizeCaptureSequence = useCallback(async () => {
    const captureMode = modeRef.current;
    if (sequenceFinalizingRef.current || !['CAPTURING', 'DYNAMIC_CAPTURE'].includes(captureMode)) return;
    const isPrediction = captureMode === 'DYNAMIC_CAPTURE';
    sequenceFinalizingRef.current = true;
    modeRef.current = isPrediction ? 'PREDICTING_SEQUENCE' : 'SAVING';
    setMode(isPrediction ? 'PREDICTING_SEQUENCE' : 'SAVING');
    const frames = sequenceFramesRef.current;
    const label = captureLabelRef.current;
    const signer = participantCodeRef.current;
    const durationMs = frames.length > 1 ? frames[frames.length - 1].timestamp_ms - frames[0].timestamp_ms : 0;
    const handCoverage = frames.length ? frames.filter((frame) => frame.hand_count > 0).length / frames.length : 0;
    const poseCoverage = frames.length ? frames.filter((frame) => frame.pose_visible).length / frames.length : 0;
    const faceCoverage = frames.length ? frames.filter((frame) => frame.face_visible && frame.blendshapes_visible).length / frames.length : 0;

    const resetCapture = () => {
      sequenceFramesRef.current = [];
      setCaptureLabel('');
      captureLabelRef.current = '';
      setCaptureAssistantCollapsed(false);
      setCaptureCount(0);
      setCaptureElapsedMs(0);
      modeRef.current = 'IDLE';
      setMode('IDLE');
      sequenceFinalizingRef.current = false;
    };

    if (frames.length < MIN_SEQUENCE_FRAMES || durationMs < MIN_SEQUENCE_DURATION_MS) {
      resetCapture();
      showToast('La grabación fue demasiado corta; repite la seña con un movimiento completo.', 'error');
      return;
    }
    if (handCoverage < 0.8 || poseCoverage < 0.65 || faceCoverage < 0.65) {
      resetCapture();
      showToast('No se guardó: mantén manos, rostro y torso visibles durante toda la seña.', 'error');
      return;
    }

    try {
      if (isPrediction) {
        const response = await apiService.predictSignSequence(frames);
        setSequencePrediction(response);
        showToast(
          response.accepted
            ? `Seña reconocida: ${response.prediction} (${Math.round(response.probability * 100)}%).`
            : `No estoy seguro. Mejor confianza: ${Math.round(response.probability * 100)}%.`,
          response.accepted ? 'success' : 'info',
        );
      } else {
        const response = await apiService.captureSignSequence({
          label,
          participantCode: signer,
          consentToStore: true,
          datasetSplit: captureDatasetSplit,
          frames,
        });
        showToast(`Grabación segura guardada: ${response.frames} fotogramas de ${label}.`, 'success');
        await refreshSequenceStatus().catch(() => {});
      }
    } catch (error) {
      showToast(error?.message || (isPrediction ? 'No se pudo reconocer la seña dinámica.' : 'No se pudo guardar la grabación cifrada.'), 'error');
    } finally {
      resetCapture();
    }
  }, [captureDatasetSplit, refreshSequenceStatus, showToast]);

  useEffect(() => {
    finalizeSequenceRef.current = finalizeCaptureSequence;
  }, [finalizeCaptureSequence]);

  // ── onResults — procesa cada frame del worker holístico ─────
  const onResults = useCallback((results) => {
    avatarBus.publish(results);
    const nowMs = performance.now();
    frameCountRef.current++;
    if (nowMs - lastFrameTimeRef.current >= 1000) { setFps(frameCountRef.current); frameCountRef.current = 0; lastFrameTimeRef.current = nowMs; }

    const canvasCtx = canvasRef.current?.getContext('2d');
    if (!canvasCtx || !canvasRef.current) return;

    if (canvasRef.current.width !== (videoRef.current?.videoWidth || CAMERA_WIDTH)) {
      canvasRef.current.width = videoRef.current?.videoWidth || CAMERA_WIDTH;
    }
    if (canvasRef.current.height !== (videoRef.current?.videoHeight || CAMERA_HEIGHT)) {
      canvasRef.current.height = videoRef.current?.videoHeight || CAMERA_HEIGHT;
    }

    canvasCtx.save();
    canvasCtx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);

    const currentMode = modeRef.current;
    const currentLabel = captureLabelRef.current;
    const features = results.features;
    if (!(features instanceof Float32Array) || features.length !== FRAME_FEATURE_COUNT) {
      canvasCtx.restore();
      return;
    }

    if ((currentMode === 'CAPTURING' || currentMode === 'DYNAMIC_CAPTURE')
      && (currentMode === 'DYNAMIC_CAPTURE' || currentLabel)
      && !sequenceFinalizingRef.current) {
      const timestampMs = Math.round(results.timestampMs - sequenceStartTimeRef.current);
      if (timestampMs >= 0 && timestampMs <= MAX_SEQUENCE_DURATION_MS && timestampMs - lastSequenceSampleTimeRef.current >= SEQUENCE_SAMPLE_INTERVAL_MS) {
        sequenceFramesRef.current.push({
          timestamp_ms: timestampMs,
          hands: Array.from(features.subarray(0, HAND_FEATURE_COUNT)),
          pose: Array.from(features.subarray(POSE_FEATURE_OFFSET, FACE_FEATURE_OFFSET)),
          face: Array.from(features.subarray(FACE_FEATURE_OFFSET, BLENDSHAPE_FEATURE_OFFSET)),
          face_blendshapes: Array.from(features.subarray(BLENDSHAPE_FEATURE_OFFSET, FRAME_FEATURE_COUNT)),
          hand_count: results.handCount,
          face_visible: results.faceVisible,
          pose_visible: results.poseVisible,
          blendshapes_visible: results.blendshapesVisible,
        });
        lastSequenceSampleTimeRef.current = timestampMs;
        setCaptureCount(sequenceFramesRef.current.length);
        setCaptureElapsedMs(timestampMs);
      }
      if (timestampMs >= MAX_SEQUENCE_DURATION_MS || sequenceFramesRef.current.length >= MAX_SEQUENCE_FRAMES) {
        void finalizeSequenceRef.current?.();
      }
    }

    const leftHand = unpackLandmarks(features, 0, 21);
    const rightHand = unpackLandmarks(features, 63, 21);
    const poseLandmarks = unpackLandmarks(features, POSE_FEATURE_OFFSET, POSE_POINT_COUNT);
    const numHandsDetected = results.handCount || 0;
    const anyHandVisible = numHandsDetected > 0;

    if (handsCountRef.current !== numHandsDetected || nowMs - lastHandsUiUpdateRef.current > UI_UPDATE_INTERVAL_MS) {
      handsCountRef.current = numHandsDetected;
      lastHandsUiUpdateRef.current = nowMs;
      setHandsCount(numHandsDetected);
      setPoseVisible(Boolean(results.poseVisible));
      setFaceVisible(Boolean(results.faceVisible && results.blendshapesVisible));
    }

    if (anyHandVisible && onActivity && nowMs - lastActivityTimeRef.current > 1000) {
      lastActivityTimeRef.current = nowMs;
      onActivity();
    }

    if (showLandmarks) {
      const connectionColor = currentMode === 'CAPTURING' ? '#fb7185' : '#38bdf8';
      const pointColor = currentMode === 'CAPTURING' ? '#fecdd3' : '#bae6fd';
      if (results.leftVisible) {
        drawConnections(canvasCtx, leftHand, handConnectionsRef.current, canvasRef.current.width, canvasRef.current.height, connectionColor, 3);
        drawPoints(canvasCtx, leftHand, canvasRef.current.width, canvasRef.current.height, pointColor, 2.5);
      }
      if (results.rightVisible) {
        drawConnections(canvasCtx, rightHand, handConnectionsRef.current, canvasRef.current.width, canvasRef.current.height, '#a78bfa', 3);
        drawPoints(canvasCtx, rightHand, canvasRef.current.width, canvasRef.current.height, '#ddd6fe', 2.5);
      }
      if (results.poseVisible) {
        drawConnections(canvasCtx, poseLandmarks, poseConnectionsRef.current, canvasRef.current.width, canvasRef.current.height, '#34d399', 2);
        drawPoints(canvasCtx, poseLandmarks, canvasRef.current.width, canvasRef.current.height, '#a7f3d0', 2);
      }
    }

    if (anyHandVisible && (currentMode === 'PREDICTING' || currentMode === 'ACADEMY')) {
      const zeroHand = Array(63).fill(0);
      const orderedHands = results.leftVisible && results.rightVisible
        ? [...leftHand, ...rightHand]
        : results.leftVisible
          ? [...leftHand, ...zeroHand]
          : [...rightHand, ...zeroHand];
      const flatLandmarks = orderedHands.flatMap((point) => [point.x, point.y, point.z]);
      const now = Date.now();
      if (!inferenceInFlightRef.current && now - lastPredictTime.current > predictIntervalRef.current) {
        lastPredictTime.current = now;
        const startInference = performance.now();
        inferenceInFlightRef.current = true;
        const localModel = localModelRef.current;
        if (localModel) {
          localModel.predict(flatLandmarks)
            .then((result) => {
              processPredictionResult({ prediction: result.prediction, probability: result.probability }, currentMode, startInference);
              if (logPredictionsRef.current) predictionRecorderRef.current?.record(result.prediction, result.probability, result.inferenceMs);
            })
            .catch((error) => {
              // Si el modelo local falla se vuelve al servidor en la siguiente lectura.
              console.warn('Falló el modelo local; se usa el servidor.', error);
              localModelRef.current = null;
            })
            .finally(() => { inferenceInFlightRef.current = false; });
        } else if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsModeRef.current = currentMode;
          wsStartRef.current = startInference;
          wsRef.current.send(JSON.stringify({ landmarks: flatLandmarks }));
        } else {
          apiService.predictSign(flatLandmarks)
            .then((data) => processPredictionResult(data, currentMode, startInference))
            .catch((error) => console.error(error))
            .finally(() => { inferenceInFlightRef.current = false; });
        }
      }
    }

    if (!anyHandVisible) {
      if (nowMs - lastEmptyHandTimeRef.current > EMPTY_HAND_RESET_MS) {
        lastEmptyHandTimeRef.current = nowMs;
        if (handsCountRef.current !== 0) {
          handsCountRef.current = 0;
          setHandsCount(0);
        }
        setPoseVisible(Boolean(results.poseVisible));
        setFaceVisible(Boolean(results.faceVisible && results.blendshapesVisible));
        setPrediction("Esperando...");
        setConfidence(0);
        currentConfidenceRef.current = 0;
        predictionBuffer.current = [];
      }
      particlesRef.current = []; 
    }
    canvasCtx.restore();
  }, [onActivity, processPredictionResult, showLandmarks]);

  useEffect(() => {
    onResultsRef.current = onResults;
  }, [onResults]);

  // ── Handlers de entrenamiento ───────────────────────────────
  const handleTrainModel = async () => {
    setMode('IDLE');
    setPrediction("Entrenando...");
    // El entrenamiento corre en segundo plano en el servidor: la app sigue respondiendo y el aviso se actualiza.
    const toastId = toast.loading(`Entrenando modelo ${modelAlgorithm}… puedes seguir usando la app`);
    try {
      const job = await runTrainingJob(modelAlgorithm, {
        onUpdate: (update) => {
          if (update.status === 'running' && update.started_at) {
            const seconds = Math.max(0, Math.round((Date.now() - Date.parse(update.started_at)) / 1000));
            toast.loading(`Entrenando ${modelAlgorithm}… ${seconds} s`, { id: toastId });
          }
        },
      });
      toast.success(job.message || 'Modelo entrenado.', { id: toastId });
      setPrediction("Esperando...");
      queryClient.invalidateQueries({ queryKey: ['model'] });
      queryClient.invalidateQueries({ queryKey: ['training'] });
      queryClient.invalidateQueries({ queryKey: ['stats'] });
    } catch (error) {
      console.error(error);
      toast.error(error?.message || 'Error al entrenar.', { id: toastId });
      setPrediction("Error al entrenar");
    }
  };

  const handleTrainSequenceModel = async () => {
    setIsSequenceTraining(true);
    setSequencePrediction(null);
    showToast('Validando y entrenando el modelo temporal…', 'info');
    try {
      const result = await apiService.trainSignSequenceModel();
      showToast(result.message || 'Modelo de señas dinámicas activado.', 'success');
      await refreshSequenceStatus();
    } catch (error) {
      showToast(error?.message || 'No se pudo entrenar el modelo de señas dinámicas.', 'error');
      await refreshSequenceStatus().catch(() => {});
    } finally {
      setIsSequenceTraining(false);
    }
  };

  const handleRollbackSequenceModel = async () => {
    const confirmed = window.confirm('¿Restaurar la versión dinámica anterior que superó la validación?');
    if (!confirmed) return;
    try {
      const result = await apiService.rollbackSignSequenceModel();
      await refreshSequenceStatus();
      showToast(result.message || 'Se restauró la versión dinámica anterior.', 'success');
    } catch (error) {
      showToast(error?.message || 'No se pudo restaurar la versión dinámica anterior.', 'error');
    }
  };

  const handleDeleteSequence = async (sequence) => {
    const confirmed = window.confirm(
      `¿Eliminar permanentemente la muestra ${sequence.label}? La eliminación también borrará las versiones de recuperación del modelo, ya que podrían depender de esta captura.`,
    );
    if (!confirmed) return;
    setDeletingSequenceId(sequence.id);
    try {
      await apiService.deleteSignSequence(sequence.id);
      setSequencePrediction(null);
      await refreshSequenceStatus();
      showToast(`Muestra de ${sequence.label} eliminada; el modelo requiere una nueva validación.`, 'success');
    } catch (error) {
      showToast(error?.message || 'No se pudo eliminar la muestra.', 'error');
    } finally {
      setDeletingSequenceId('');
    }
  };

  const confirmResetData = async () => {
    setModal(null);
    try { const data = await apiService.resetData(); showToast(data.message || "Base borrada.", "success"); } 
    catch { showToast("Error al borrar.", "error"); }
  };

  const confirmStartCapture = () => {
    const label = promptInput.trim().toUpperCase();
    const signer = participantCode.trim().toUpperCase();
    if (!label) return;
    if (!/^[A-Z0-9_-]{3,32}$/.test(signer)) {
      showToast('Usa un código anónimo de participante de 3 a 32 letras o números.', 'error');
      return;
    }
    if (!captureConsent) {
      showToast('Confirma el consentimiento antes de guardar datos de manos, rostro y postura.', 'error');
      return;
    }
    setCaptureLabel(label);
    captureLabelRef.current = label;
    participantCodeRef.current = signer;
    sequenceFramesRef.current = [];
    sequenceStartTimeRef.current = performance.now();
    lastSequenceSampleTimeRef.current = 0;
    sequenceFinalizingRef.current = false;
    setCaptureCount(0);
    setCaptureElapsedMs(0);
    setSequencePrediction(null);
    setCaptureAssistantCollapsed(true);
    modeRef.current = 'CAPTURING';
    setMode('CAPTURING');
    setModal(null);
    setPromptInput('');
  };

  const startDynamicPrediction = () => {
    if (!sequenceModelStatus.model_ready) {
      showToast('Entrena y valida primero el modelo de señas dinámicas.', 'error');
      return;
    }
    sequenceFramesRef.current = [];
    sequenceStartTimeRef.current = performance.now();
    lastSequenceSampleTimeRef.current = 0;
    sequenceFinalizingRef.current = false;
    setSequencePrediction(null);
    setCaptureCount(0);
    setCaptureElapsedMs(0);
    modeRef.current = 'DYNAMIC_CAPTURE';
    setMode('DYNAMIC_CAPTURE');
  };

  const stopCapture = () => {
    if (modeRef.current === 'CAPTURING' || modeRef.current === 'DYNAMIC_CAPTURE') void finalizeSequenceRef.current?.();
  };

  const togglePredictMode = () => {
    onWorkflowChange?.(mode === 'PREDICTING' ? 'review' : 'translate');
    const newMode = mode === 'PREDICTING' ? 'IDLE' : 'PREDICTING'; setMode(newMode);
    if (newMode === 'IDLE') { setPrediction("Esperando..."); setConfidence(0); currentConfidenceRef.current = 0; if (wordTimeoutRef.current) clearTimeout(wordTimeoutRef.current); }
  };

  // ── Valores derivados para TrainMode ────────────────────────
  const developmentClasses = sequenceSummary.partitions?.development?.classes || [];
  const independentTestClasses = sequenceSummary.partitions?.independent_test?.classes || [];
  const developmentLabels = developmentClasses.map((item) => item.label).sort();
  const independentTestLabels = independentTestClasses.map((item) => item.label).sort();
  const sequenceTrainingReady = sequenceSummary.partition_status === 'available'
    && developmentLabels.length >= 2
    && developmentLabels.join('\0') === independentTestLabels.join('\0')
    && developmentClasses.every((item) => item.sequences >= 9 && item.participants >= 3)
    && independentTestClasses.every((item) => item.sequences >= 9 && item.participants >= 3);

  // ══════════════════════════════════════════════════════════════
  // RENDER — JSX delegado a subcomponentes
  // ══════════════════════════════════════════════════════════════
  return (
    <div className={`camera-panel-root camera-workflow-${activeWorkflow} ${activeWorkflow === 'capture' && captureAssistantCollapsed ? 'camera-capture-assistant-collapsed' : ''} panel-surface flex flex-col p-3 sm:p-4 transition-all duration-500 h-full min-h-0 w-full relative rounded-2xl overflow-hidden ${kioskMode ? 'camera-panel-kiosk' : ''}`}>
      
      {/* MODALES */}
      <CameraModals
        modal={modal}
        kioskMode={kioskMode}
        setModal={setModal}
        promptInput={promptInput}
        setPromptInput={setPromptInput}
        confirmStartCapture={confirmStartCapture}
        confirmResetData={confirmResetData}
      />

      {/* CABECERA */}
      <div className="flex justify-between items-center mb-3 flex-none">
        <div>
          <h2 className="text-lg sm:text-xl font-black text-white flex items-center gap-2 tracking-tight">
            <Camera className="w-5 h-5 text-sky-400" /> Visor de inferencia
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            {activeWorkflow === 'translate' && 'Reconoce señas aisladas; la secuencia de etiquetas requiere revisión y no es traducción gramatical LSBO.'}
            {activeWorkflow === 'capture' && 'Modo captura: crea muestras limpias para escalar el vocabulario'}
            {activeWorkflow === 'dynamic' && 'Modo dinámico: reconoce secuencias completas y se abstiene si duda'}
            {activeWorkflow === 'train' && 'Modo entrenar: actualiza el modelo local con el dataset'}
            {activeWorkflow === 'academy' && 'Modo academia: práctica guiada con feedback inmediato'}
            {activeWorkflow === 'review' && 'Modo revisión: verifica calidad, luz y compatibilidad'}
          </p>
        </div>
        <div className="flex gap-2">
          {showTechnicalMode && !kioskMode && (
             <button type="button" onClick={() => setShowHUD(!showHUD)} aria-pressed={showHUD} aria-label={showHUD ? 'Ocultar panel técnico de la cámara' : 'Mostrar panel técnico de la cámara'} title="Panel técnico" className={`icon-button control-button transition-colors ${showHUD ? 'text-purple-300 border-purple-500/50' : 'text-slate-400 hover:text-purple-300'}`}>
                <Terminal className="w-4 h-4" />
             </button>
          )}
          {!kioskMode && (
            <button type="button" onClick={() => setIsLocked(!isLocked)} aria-pressed={isLocked} aria-label={isLocked ? 'Desbloquear controles' : 'Bloquear controles'} title={isLocked ? 'Desbloquear controles' : 'Bloquear controles'} className={`icon-button control-button transition-colors ${isLocked ? 'text-amber-300 border-amber-500/50' : 'text-slate-400'}`}>
              {isLocked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
            </button>
          )}
          <button type="button" data-tour="camera-power" aria-label={isCameraActive ? 'Apagar cámara' : 'Encender cámara'} disabled={!scriptsLoaded} aria-describedby={scriptsError ? 'mediapipe-status' : undefined} onClick={toggleCamera} className={`flex items-center gap-2 px-3 py-2 rounded-xl border font-bold transition-all text-sm disabled:cursor-not-allowed disabled:opacity-50 ${isCameraActive ? 'bg-rose-500/15 border-rose-500/40 text-rose-300' : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'}`}>
            {isCameraActive ? <Square className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            <span className="hidden sm:inline">{isCameraActive ? "Apagar" : "Encender"}</span>
          </button>
        </div>
      </div>

      {/* ALERTAS */}
      {!scriptsLoaded && !scriptsError && (
        <div className="sr-only" role="status" aria-live="polite">Preparando el módulo de cámara.</div>
      )}

      {scriptsError && (
        <div id="mediapipe-status" className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-sm font-semibold text-amber-100" role="alert">
          <span>{scriptsError}</span>
          <button type="button" onClick={onRetryMediaPipe} className="rounded-lg border border-amber-200/30 px-3 py-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-200">Reintentar carga</button>
        </div>
      )}

      {cameraError && (
        <div className="mb-3 flex-none rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-sm font-semibold text-amber-100" role="alert">
          {cameraError}
        </div>
      )}

      {/* GRID DE ESTADO TÉCNICO */}
      {showTechnicalMode && (
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-2 mb-3 flex-none">
        {[
          { label: 'Mano', value: handsCount > 0 ? `${handsCount} detectada(s)` : 'No detectada', ok: handsCount > 0, icon: Hand },
          { label: 'Luz', value: isCameraActive ? (handsCount > 0 ? 'Adecuada' : 'Revisar') : 'Cámara apagada', ok: isCameraActive && handsCount > 0, icon: Lightbulb },
          { label: 'Distancia', value: handsCount > 0 ? 'En rango' : 'Ajustar mano', ok: handsCount > 0, icon: Ruler },
          { label: 'Modelo', value: modelStatus?.ready ? `${modelStatus.expected_features || '--'} features` : 'Pendiente', ok: modelStatus?.ready, icon: CheckCircle2 },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.label} className={`rounded-xl border px-3 py-2 ${item.ok ? 'border-emerald-500/25 bg-emerald-500/10' : 'border-amber-500/25 bg-amber-500/10'}`}>
              <div className="flex items-center gap-2 text-xs font-bold">
                <Icon className={`w-4 h-4 ${item.ok ? 'text-emerald-300' : 'text-amber-300'}`} />
                <span className="text-slate-400">{item.label}</span>
              </div>
              <p className="text-sm font-black text-white mt-1">{item.value}</p>
            </div>
          );
        })}
      </div>
      )}

      {/* PANELES DE WORKFLOW */}
      <CaptureAssistant
        activeWorkflow={activeWorkflow} kioskMode={kioskMode}
        captureAssistantCollapsed={captureAssistantCollapsed} setCaptureAssistantCollapsed={setCaptureAssistantCollapsed}
        mode={mode} captureLabel={captureLabel} captureCount={captureCount} captureElapsedMs={captureElapsedMs}
        promptInput={promptInput} setPromptInput={setPromptInput}
        participantCode={participantCode} setParticipantCode={setParticipantCode}
        captureDatasetSplit={captureDatasetSplit} setCaptureDatasetSplit={setCaptureDatasetSplit}
        captureConsent={captureConsent} setCaptureConsent={setCaptureConsent}
        confirmStartCapture={confirmStartCapture} stopCapture={stopCapture}
        isCameraActive={isCameraActive} apiStatus={apiStatus}
        handsCount={handsCount} faceVisible={faceVisible} poseVisible={poseVisible}
      />

      <DynamicMode
        activeWorkflow={activeWorkflow} kioskMode={kioskMode} mode={mode}
        sequenceModelStatus={sequenceModelStatus} sequenceSummary={sequenceSummary}
        sequencePrediction={sequencePrediction}
        captureCount={captureCount} captureElapsedMs={captureElapsedMs}
        handsCount={handsCount} faceVisible={faceVisible} poseVisible={poseVisible}
        isCameraActive={isCameraActive} apiStatus={apiStatus}
        stopCapture={stopCapture} startDynamicPrediction={startDynamicPrediction}
      />

      <TrainMode
        activeWorkflow={activeWorkflow} kioskMode={kioskMode} mode={mode}
        modelStatus={modelStatus} modelAlgorithm={modelAlgorithm} setModelAlgorithm={setModelAlgorithm}
        handleTrainModel={handleTrainModel} apiStatus={apiStatus}
        sequenceModelStatus={sequenceModelStatus} sequenceSummary={sequenceSummary}
        sequenceRecords={sequenceRecords} sequenceTrainingReady={sequenceTrainingReady}
        isSequenceTraining={isSequenceTraining} deletingSequenceId={deletingSequenceId}
        developmentClasses={developmentClasses} independentTestClasses={independentTestClasses}
        handleTrainSequenceModel={handleTrainSequenceModel}
        handleRollbackSequenceModel={handleRollbackSequenceModel}
        handleDeleteSequence={handleDeleteSequence}
      />

      {/* FEED DE CÁMARA */}
      <CameraFeed
        videoRef={videoRef} canvasRef={canvasRef}
        isCameraActive={isCameraActive} kioskMode={kioskMode}
        confidence={confidence} confidenceThreshold={confidenceThreshold}
        handsCount={handsCount} mode={mode}
        academyTarget={academyTarget} showAcademySuccess={showAcademySuccess} comboStreak={comboStreak}
        subtitle={subtitle}
        showFps={showFps} fps={fps} inferenceTime={inferenceTime}
      />

      {/* BARRA DE PREDICCIÓN */}
      <PredictionBar
        mode={mode} wordBuffer={wordBuffer}
        bufferAnimationRef={bufferAnimationRef}
        handleManualDelete={handleManualDelete} handleManualSend={handleManualSend}
      />

      {/* GRID DE ESTADO */}
      <StatusGrid
        activeWorkflow={activeWorkflow} prediction={prediction}
        confidence={confidence} wordBuffer={wordBuffer}
      />

      {/* CONTROLES + TABLERO INFERIOR */}
      <div className="camera-controls mt-3 flex-none flex flex-col gap-3 pr-0 sm:pr-2">
        <ControlButtons
          isLocked={isLocked} kioskMode={kioskMode} mode={mode}
          isCameraActive={isCameraActive} apiStatus={apiStatus}
          captureLabel={captureLabel} captureCount={captureCount}
          setModal={setModal} stopCapture={stopCapture}
          handleTrainModel={handleTrainModel}
          togglePredictMode={togglePredictMode} toggleAcademyMode={toggleAcademyMode}
        />

        <BottomPanel
          showTechnicalMode={showTechnicalMode} kioskMode={kioskMode} mode={mode}
          prediction={prediction} confidence={confidence}
          academyScore={academyScore} xpNeeded={xpNeeded} userLevel={userLevel} comboStreak={comboStreak}
          confidenceThreshold={confidenceThreshold} handleThresholdChange={handleThresholdChange}
        />
      </div>
    </div>
  );
};
export default CameraPanel;
