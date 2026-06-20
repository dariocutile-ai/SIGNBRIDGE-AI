import { useState, useEffect, useRef, useCallback } from 'react';
import { Camera, Lock, Unlock, Play, Square, Activity, Cpu, Sliders, AlertTriangle, X, Send, Eraser, Terminal, GraduationCap, Flame, Star, Hand, CheckCircle2, Lightbulb, Ruler, ClipboardCheck } from 'lucide-react';
import { Toaster, toast } from 'sonner'; 
import { useAutoAnimate } from '@formkit/auto-animate/react';
import { motion, AnimatePresence } from 'framer-motion';
// Se importa una utilidad ligera de confeti (ya viene con canvas-confetti en muchos proyectos Vite, o usaremos un emulador nativo)
import confetti from 'canvas-confetti';

import { apiService } from '../services/api';
import { utils } from '../utils/helpers';

const CAMERA_WIDTH = 480;
const CAMERA_HEIGHT = 360;
const HANDS_FRAME_INTERVAL_MS = 16;
const PREDICT_INTERVAL_MS = 120;
const CAPTURE_INTERVAL_MS = 220;
const UI_UPDATE_INTERVAL_MS = 100;
const STABLE_PREDICTION_WINDOW = 3;
const SIGN_REPEAT_DELAY_MS = 900;
const EMPTY_HAND_RESET_MS = 250;
const WS_RECONNECT_BASE_MS = 1200;
const WS_RECONNECT_MAX_MS = 8000;
const EMPTY_LANDMARK = { x: 0, y: 0, z: 0 };

const CameraPanel = ({ onSignDetected, apiStatus, scriptsLoaded, isLocked, setIsLocked, kioskMode, onActivity, activeWorkflow = 'translate', onWorkflowChange, modelStatus, onTelemetry, showTechnicalMode = false, settings = {} }) => {
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [prediction, setPrediction] = useState('Esperando...');
  const [confidence, setConfidence] = useState(0);
  const [handsCount, setHandsCount] = useState(0);
  const handsCountRef = useRef(0);
  
  const [mode, setMode] = useState('IDLE'); 
  const modeRef = useRef('IDLE');
  useEffect(() => { modeRef.current = mode; }, [mode]);

  const [captureLabel, setCaptureLabel] = useState('');
  const captureLabelRef = useRef('');
  useEffect(() => { captureLabelRef.current = captureLabel; }, [captureLabel]);

  // ==========================================
  // ESTADOS DEL MODULO ACADEMIA (GAMIFICADO)
  // ==========================================
  const [academyWords, setAcademyWords] = useState(['HOLA', 'AYUDA', 'GRACIAS']);
  const [academyTarget, setAcademyTarget] = useState('');
  const academyTargetRef = useRef('');
  const [academyScore, setAcademyScore] = useState(0);
  const [showAcademySuccess, setShowAcademySuccess] = useState(false);
  const academySuccessRef = useRef(false);
  
  // NUEVO: Variables de gamificacion
  const [comboStreak, setComboStreak] = useState(0);
  const [userLevel, setUserLevel] = useState(1);
  const xpNeeded = userLevel * 500; // 500pts para lvl 2, 1000 para lvl 3, etc.
  const comboStreakRef = useRef(0);
  const xpNeededRef = useRef(xpNeeded);
  useEffect(() => { comboStreakRef.current = comboStreak; }, [comboStreak]);
  useEffect(() => { xpNeededRef.current = xpNeeded; }, [xpNeeded]);
  
  const [captureCount, setCaptureCount] = useState(0);
  const [confidenceThreshold, setConfidenceThreshold] = useState(60);
  const [modelAlgorithm, setModelAlgorithm] = useState('random_forest');
  const predictIntervalRef = useRef(PREDICT_INTERVAL_MS);
  const stableWindowRef = useRef(STABLE_PREDICTION_WINDOW);
  const showLandmarks = settings.show_landmarks !== false;

  const [modal, setModal] = useState(null); 
  const [promptInput, setPromptInput] = useState('');
  
  const [wordBuffer, setWordBuffer] = useState('');
  const wordBufferRef = useRef('');
  const lastSignRef = useRef({ sign: '', time: 0 });
  const wordTimeoutRef = useRef(null);

  const [subtitle, setSubtitle] = useState('');
  const subtitleTimeoutRef = useRef(null);

  const [showHUD, setShowHUD] = useState(false);
  const showFps = showHUD || Boolean(settings.show_fps);
  const [fps, setFps] = useState(0);
  const [inferenceTime, setInferenceTime] = useState(0);
  
  const lastFrameTimeRef = useRef(performance.now());
  const frameCountRef = useRef(0);
  const lastUiUpdateRef = useRef(0);
  const lastHandsUiUpdateRef = useRef(0);
  const lastActivityTimeRef = useRef(0);
  const lastEmptyHandTimeRef = useRef(0);

  const [bufferAnimationRef] = useAutoAnimate();

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const handsRef = useRef(null);
  const cameraRef = useRef(null);
  const useDefaultCameraConstraintsRef = useRef(false);
  const wsRef = useRef(null);
  const wsModeRef = useRef('PREDICTING');
  const wsStartRef = useRef(0);
  const wsReconnectTimerRef = useRef(null);
  const processPredictionResultRef = useRef(null);
  
  const lastPredictTime = useRef(0);
  const lastCaptureTime = useRef(0);
  const inferenceInFlightRef = useRef(false);
  const captureInFlightRef = useRef(false);
  const predictionBuffer = useRef([]);
  const captureCountRef = useRef(0);
  const thresholdRef = useRef(60); 
  const currentConfidenceRef = useRef(0);
  const particlesRef = useRef([]); 
  const onResultsRef = useRef(null);

  const showToast = useCallback((message, type = 'info') => {
    if (type === 'success') toast.success(message);
    else if (type === 'error') toast.error(message);
    else toast.info(message);
  }, []);

  const getCameraErrorMessage = useCallback((error) => {
    if (error?.name === 'NotAllowedError') {
      return 'Permiso de cámara denegado. Ve a Configuración del navegador y permite el acceso.';
    }
    if (error?.name === 'NotFoundError') {
      return 'No se encontró ninguna cámara. Conecta una cámara e intenta de nuevo.';
    }
    if (error?.name === 'OverconstrainedError') {
      return 'La cámara no soporta la resolución requerida. Se usará la configuración por defecto.';
    }
    return 'No se pudo iniciar la cámara. Revisa el permiso del navegador e intenta de nuevo.';
  }, []);

  const stopStream = useCallback((stream) => {
    stream?.getTracks?.().forEach((track) => track.stop());
  }, []);

  const verifyCameraAccess = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new DOMException('Camera API unavailable', 'NotFoundError');
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: CAMERA_WIDTH },
          height: { ideal: CAMERA_HEIGHT },
        },
        audio: false,
      });
      stopStream(stream);
      useDefaultCameraConstraintsRef.current = false;
      return '';
    } catch (error) {
      if (error?.name !== 'OverconstrainedError') throw error;

      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      stopStream(stream);
      useDefaultCameraConstraintsRef.current = true;
      return getCameraErrorMessage(error);
    }
  }, [getCameraErrorMessage, stopStream]);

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
    if ((activeWorkflow === 'capture' || activeWorkflow === 'train' || activeWorkflow === 'review') && mode === 'PREDICTING') {
      setMode('IDLE');
    }
  }, [activeWorkflow, academyWords, apiStatus, isCameraActive, mode]);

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
        if (Date.now() < end) requestAnimationFrame(frame);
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

  useEffect(() => {
    if (!scriptsLoaded || !isCameraActive || !videoRef.current || !canvasRef.current) return;
    const hands = new window.Hands({ locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}` });
    hands.setOptions({ maxNumHands: 2, modelComplexity: 0, minDetectionConfidence: 0.6, minTrackingConfidence: 0.65 });
    hands.onResults((results) => onResultsRef.current?.(results));
    handsRef.current = hands;

    let lastHandsFrameTime = 0;
    let isSendingFrame = false;
    let cancelled = false;
    let camera = null;

    const startCamera = async () => {
      try {
        const cameraWarning = await verifyCameraAccess();
        if (cancelled || !videoRef.current) return;

        const cameraOptions = {
          onFrame: async () => {
            const now = performance.now();
            if (!videoRef.current || isSendingFrame || now - lastHandsFrameTime < HANDS_FRAME_INTERVAL_MS) return;
            lastHandsFrameTime = now;
            isSendingFrame = true;
            try {
              await hands.send({ image: videoRef.current });
            } finally {
              isSendingFrame = false;
            }
          },
        };

        if (!useDefaultCameraConstraintsRef.current) {
          cameraOptions.width = CAMERA_WIDTH;
          cameraOptions.height = CAMERA_HEIGHT;
        }

        camera = new window.Camera(videoRef.current, cameraOptions);
        await camera.start();
        if (cancelled) {
          camera.stop();
          return;
        }

        cameraRef.current = camera;
        if (cameraWarning) {
          setCameraError(cameraWarning);
          showToast(cameraWarning, 'info');
        } else {
          setCameraError('');
        }
      } catch (error) {
        if (cancelled) return;
        const message = getCameraErrorMessage(error);
        setCameraError(message);
        showToast(message, 'error');
        setIsCameraActive(false);
      }
    };

    startCamera();

    return () => {
      cancelled = true;
      camera?.stop();
      if (cameraRef.current === camera) cameraRef.current = null;
      if (handsRef.current) handsRef.current.close();
      if (wordTimeoutRef.current) clearTimeout(wordTimeoutRef.current);
      if (subtitleTimeoutRef.current) clearTimeout(subtitleTimeoutRef.current);
    };
  }, [getCameraErrorMessage, isCameraActive, scriptsLoaded, showToast, verifyCameraAccess]);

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

        setTimeout(() => {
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

  const onResults = useCallback((results) => {
    const nowMs = performance.now();
    frameCountRef.current++;
    if (nowMs - lastFrameTimeRef.current >= 1000) { setFps(frameCountRef.current); frameCountRef.current = 0; lastFrameTimeRef.current = nowMs; }

    const canvasCtx = canvasRef.current?.getContext('2d');
    if (!canvasCtx || !canvasRef.current) return;

    canvasCtx.save();
    canvasCtx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);

    const currentMode = modeRef.current;
    const currentLabel = captureLabelRef.current;

    if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
      const numHandsDetected = results.multiHandLandmarks.length;
      if (handsCountRef.current !== numHandsDetected || nowMs - lastHandsUiUpdateRef.current > UI_UPDATE_INTERVAL_MS) {
        handsCountRef.current = numHandsDetected;
        lastHandsUiUpdateRef.current = nowMs;
        setHandsCount(numHandsDetected);
      }

      if (onActivity && nowMs - lastActivityTimeRef.current > 1000) {
        lastActivityTimeRef.current = nowMs;
        onActivity();
      }

      if (showLandmarks) {
        results.multiHandLandmarks.forEach((landmarks, index) => {
          let connectionColor = index === 0 ? '#0ea5e9' : '#8b5cf6';
          let landmarkColor = index === 0 ? '#38bdf8' : '#a78bfa';

          if (currentMode === 'CAPTURING') { connectionColor = '#f43f5e'; landmarkColor = '#fb7185'; }
          else if (currentMode === 'PREDICTING' || currentMode === 'ACADEMY') {
            const currentConf = currentConfidenceRef.current;
            if (currentConf >= 85) {
               connectionColor = '#10b981'; landmarkColor = '#34d399';
               const randomLandmark = landmarks[Math.floor(Math.random() * landmarks.length)];
               if(Math.random() > 0.9 && particlesRef.current.length < 20) {
                   particlesRef.current.push({ x: randomLandmark.x * canvasRef.current.width, y: randomLandmark.y * canvasRef.current.height, vx: (Math.random() - 0.5) * 5, vy: (Math.random() - 1) * 5, life: 1.0, color: index === 0 ? '#10b981' : '#34d399' });
               }
            }
            else if (currentConf >= 60) { connectionColor = '#eab308'; landmarkColor = '#fde047'; }
            else { connectionColor = '#ef4444'; landmarkColor = '#f87171'; }
          }
          window.drawConnectors(canvasCtx, landmarks, window.HAND_CONNECTIONS, { color: connectionColor, lineWidth: 3 });
          window.drawLandmarks(canvasCtx, landmarks, { color: landmarkColor, lineWidth: 2, radius: 4 });
        });

        for (let i = particlesRef.current.length - 1; i >= 0; i--) {
            let p = particlesRef.current[i];
            p.x += p.vx; p.y += p.vy; p.life -= 0.05;
            if (p.life <= 0) particlesRef.current.splice(i, 1);
            else { canvasCtx.beginPath(); canvasCtx.arc(p.x, p.y, 3 * p.life, 0, 2 * Math.PI); canvasCtx.fillStyle = `${p.color}${Math.floor(p.life * 255).toString(16).padStart(2, '0')}`; canvasCtx.fill(); }
        }
      }

      const hand1 = results.multiHandLandmarks[0];
      const hand2 = numHandsDetected > 1 ? results.multiHandLandmarks[1] : Array(21).fill(EMPTY_LANDMARK);
      const combinedLandmarks = [...hand1, ...hand2];
      const flatLandmarks = combinedLandmarks.flatMap(lm => [lm.x, lm.y, lm.z]);

      if (currentMode === 'CAPTURING' && currentLabel) {
        const now = Date.now();
        if (!captureInFlightRef.current && now - lastCaptureTime.current > CAPTURE_INTERVAL_MS) {
            lastCaptureTime.current = now;
            if (captureCountRef.current < 100) {
                captureInFlightRef.current = true;
                apiService.captureSign(currentLabel, flatLandmarks)
                .then(() => {
                  captureCountRef.current += 1; setCaptureCount(captureCountRef.current);
                })
                .catch((e) => { console.error(e); })
                .finally(() => { captureInFlightRef.current = false; });
            } else { setMode('IDLE'); setCaptureLabel(''); showToast("Captura finalizada.", "success"); }
        }
      }
      else if (currentMode === 'PREDICTING' || currentMode === 'ACADEMY') {
        const now = Date.now();
        if (!inferenceInFlightRef.current && now - lastPredictTime.current > predictIntervalRef.current) {
          lastPredictTime.current = now;
          const startInference = performance.now();
          inferenceInFlightRef.current = true;
          if (wsRef.current?.readyState === WebSocket.OPEN) {
            wsModeRef.current = currentMode;
            wsStartRef.current = startInference;
            wsRef.current.send(JSON.stringify({ landmarks: flatLandmarks }));
          } else {
            apiService.predictSign(flatLandmarks)
              .then((data) => processPredictionResult(data, currentMode, startInference))
              .catch((e) => { console.error(e); })
              .finally(() => { inferenceInFlightRef.current = false; });
          }
        }
      }
    } else {
      if (nowMs - lastEmptyHandTimeRef.current > EMPTY_HAND_RESET_MS) {
        lastEmptyHandTimeRef.current = nowMs;
        if (handsCountRef.current !== 0) {
          handsCountRef.current = 0;
          setHandsCount(0);
        }
        setPrediction("Esperando...");
        setConfidence(0);
        currentConfidenceRef.current = 0;
        predictionBuffer.current = [];
      }
      particlesRef.current = []; 
    }
    canvasCtx.restore();
  }, [onActivity, processPredictionResult, showLandmarks, showToast]); 

  useEffect(() => {
    onResultsRef.current = onResults;
  }, [onResults]);

  const handleTrainModel = async () => {
    setMode('IDLE');
    setPrediction("Entrenando...");
    showToast(`Entrenando modelo ${modelAlgorithm}...`, "info");
    try {
      const data = await apiService.trainModel(modelAlgorithm);
      showToast(data.message || "Modelo entrenado.", "success");
      setPrediction("Esperando...");
    } catch (error) {
      console.error(error);
      showToast(error?.message || "Error al entrenar.", "error");
      setPrediction("Error al entrenar");
    }
  };

  const confirmResetData = async () => {
    setModal(null);
    try { const data = await apiService.resetData(); showToast(data.message || "Base borrada.", "success"); } 
    catch { showToast("Error al borrar.", "error"); }
  };

  const confirmStartCapture = () => {
    if (!promptInput.trim()) return;
    setCaptureLabel(promptInput.toUpperCase()); setCaptureCount(0); captureCountRef.current = 0; 
    setMode('CAPTURING'); setModal(null); setPromptInput('');
  };

  const stopCapture = () => { setMode('IDLE'); setCaptureLabel(''); showToast(`Sesión detenida.`, "info"); };

  const togglePredictMode = () => {
    onWorkflowChange?.(mode === 'PREDICTING' ? 'review' : 'translate');
    const newMode = mode === 'PREDICTING' ? 'IDLE' : 'PREDICTING'; setMode(newMode);
    if (newMode === 'IDLE') { setPrediction("Esperando..."); setConfidence(0); currentConfidenceRef.current = 0; if (wordTimeoutRef.current) clearTimeout(wordTimeoutRef.current); }
  };

  return (
    <div className={`camera-panel-root camera-workflow-${activeWorkflow} panel-surface flex flex-col p-3 sm:p-4 transition-all duration-500 h-full min-h-0 w-full relative rounded-2xl overflow-hidden ${kioskMode ? 'camera-panel-kiosk' : ''}`}>
      
      {/* NOTIFICACIONES TOASTER */}
      <Toaster 
         richColors 
         position="top-center" 
         theme="dark" 
         offset="80px" 
         style={{ zIndex: 99999 }} 
      />

      {/* MODALES FLOTANTES NUEVOS (REBOTE) */}
      <AnimatePresence>
        {modal && !kioskMode && (
          <motion.div 
            initial={{ opacity: 0 }} 
            animate={{ opacity: 1 }} 
          onKeyDown={(e) => e.key === 'Escape' && setModal(null)}
            exit={{ opacity: 0 }}
            className="absolute inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
          >
            <motion.div 
              initial={{ scale: 0.7, y: 40, opacity: 0, rotateX: 20 }} 
              animate={{ scale: 1, y: 0, opacity: 1, rotateX: 0 }} 
              exit={{ scale: 0.8, y: -20, opacity: 0 }} 
              transition={{ type: "spring", stiffness: 350, damping: 25 }} 
              className="bg-slate-900/80 backdrop-blur-2xl border border-white/10 p-7 rounded-3xl shadow-[0_20px_60px_-15px_rgba(0,0,0,0.7)] max-w-sm w-full mx-4 flex flex-col relative overflow-hidden"
            >
              <div className="absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-transparent via-white/30 to-transparent"></div>

              {modal === 'PROMPT_SIGN' && (
                <>
                  <div className="flex justify-between items-center mb-5">
                    <h3 className="text-xl font-black text-white flex items-center gap-2 tracking-wide drop-shadow-md">
                      <Camera className="text-sky-400 w-6 h-6"/> Nueva Seña
                    </h3>
                    <button onClick={() => setModal(null)} className="p-1 rounded-full hover:bg-white/10 text-slate-400 hover:text-white transition-colors">
                      <X className="w-5 h-5"/>
                    </button>
                  </div>
                  <input type="text" autoFocus value={promptInput} onChange={(e) => setPromptInput(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && confirmStartCapture()} placeholder="Ej: HOLA, AYUDA..." className="bg-black/40 border border-white/10 focus:border-sky-500 rounded-2xl px-5 py-4 text-white outline-none mb-6 uppercase tracking-widest font-bold shadow-inner placeholder-slate-500 transition-colors"/>
                  <motion.button whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }} onClick={confirmStartCapture} className="w-full bg-gradient-to-r from-sky-500 to-blue-600 text-white font-bold py-4 rounded-2xl shadow-[0_10px_25px_rgba(14,165,233,0.4)] transition-all">
                    Iniciar Grabación
                  </motion.button>
                </>
              )}
              
              {modal === 'CONFIRM_RESET' && (
                <>
                  <div className="flex justify-between items-center mb-5">
                    <h3 className="text-xl font-black text-rose-400 flex items-center gap-2 drop-shadow-md">
                      <AlertTriangle className="w-6 h-6"/> Restablecer BD
                    </h3>
                    <button onClick={() => setModal(null)} className="p-1 rounded-full hover:bg-white/10 text-slate-400 hover:text-white transition-colors">
                      <X className="w-5 h-5"/>
                    </button>
                  </div>
                  <p className="text-sm text-slate-300 mb-8 leading-relaxed">Al actualizar a 2 manos, el modelo antiguo es incompatible. ¿Deseas borrar los datos y empezar a grabar con ambas manos?</p>
                  <div className="flex gap-3">
                    <motion.button whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }} onClick={() => setModal(null)} className="flex-1 bg-white/5 hover:bg-white/10 text-white font-bold py-4 rounded-2xl border border-white/10 transition-colors backdrop-blur-md">
                      Cancelar
                    </motion.button>
                    <motion.button whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }} onClick={confirmResetData} className="flex-1 bg-gradient-to-r from-rose-500 to-red-600 text-white font-bold py-4 rounded-2xl shadow-[0_10px_25px_rgba(225,29,72,0.4)] transition-all">
                      Sí, borrar
                    </motion.button>
                  </div>
                </>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="flex justify-between items-center mb-3 flex-none">
        <div>
          <h2 className="text-lg sm:text-xl font-black text-white flex items-center gap-2 tracking-tight">
            <Camera className="w-5 h-5 text-sky-400" /> Visor de inferencia
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            {activeWorkflow === 'translate' && 'Modo traducir: detección, frase y envío al chat'}
            {activeWorkflow === 'capture' && 'Modo captura: crea muestras limpias para escalar el vocabulario'}
            {activeWorkflow === 'train' && 'Modo entrenar: actualiza el modelo local con el dataset'}
            {activeWorkflow === 'academy' && 'Modo academia: práctica guiada con feedback inmediato'}
            {activeWorkflow === 'review' && 'Modo revisión: verifica calidad, luz y compatibilidad'}
          </p>
        </div>
        <div className="flex gap-2">
          {showTechnicalMode && !kioskMode && (
             <button onClick={() => setShowHUD(!showHUD)} className={`icon-button control-button transition-colors ${showHUD ? 'text-purple-300 border-purple-500/50' : 'text-slate-400 hover:text-purple-300'}`}>
                <Terminal className="w-4 h-4" />
             </button>
          )}
          {!kioskMode && (
            <button onClick={() => setIsLocked(!isLocked)} className={`icon-button control-button transition-colors ${isLocked ? 'text-amber-300 border-amber-500/50' : 'text-slate-400'}`}>
              {isLocked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
            </button>
          )}
          <button onClick={toggleCamera} className={`flex items-center gap-2 px-3 py-2 rounded-xl border font-bold transition-all text-sm ${isCameraActive ? 'bg-rose-500/15 border-rose-500/40 text-rose-300' : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'}`}>
            {isCameraActive ? <Square className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            <span className="hidden sm:inline">{isCameraActive ? "Apagar" : "Encender"}</span>
          </button>
        </div>
      </div>

      {cameraError && (
        <div className="mb-3 flex-none rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-sm font-semibold text-amber-100" role="alert">
          {cameraError}
        </div>
      )}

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

      {activeWorkflow === 'capture' && !kioskMode && (
        <div className="mb-3 rounded-xl border border-sky-500/25 bg-sky-500/10 p-4 flex-none">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3 className="text-white font-black flex items-center gap-2">
                <ClipboardCheck className="w-5 h-5 text-sky-300" /> Asistente de captura
              </h3>
              <p className="text-xs text-slate-300 mt-1">
                1. Escribe la seña. 2. Prepara la mano dentro del marco. 3. Captura 100 muestras limpias. 4. Entrena.
              </p>
            </div>
            <span className={`text-xs font-black rounded-full border px-3 py-1 ${mode === 'CAPTURING' ? 'border-rose-400 text-rose-200 bg-rose-500/10' : 'border-slate-600 text-slate-300 bg-slate-900/70'}`}>
              {mode === 'CAPTURING' ? `${captureCount}/100` : 'Listo'}
            </span>
          </div>
          {mode !== 'CAPTURING' && (
            <div className="mt-4 flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && confirmStartCapture()}
                placeholder="Nombre de la seña: HOLA, GRACIAS..."
                className="flex-1 bg-slate-950/70 border border-white/10 focus:border-sky-400 rounded-xl px-4 py-3 text-white outline-none uppercase font-bold placeholder-slate-500"
              />
              <button onClick={confirmStartCapture} disabled={!isCameraActive || !apiStatus || !promptInput.trim()} className="rounded-xl bg-sky-500 px-4 py-3 font-black text-slate-950 disabled:opacity-40">
                Iniciar captura
              </button>
            </div>
          )}
          {mode === 'CAPTURING' && (
            <div className="mt-4">
              <div className="h-2 rounded-full bg-slate-900 overflow-hidden border border-white/10">
                <div className="h-full bg-sky-400 transition-all" style={{ width: `${captureCount}%` }} />
              </div>
              <p className="text-xs text-slate-300 mt-2">Calidad: {handsCount > 0 ? 'mano visible y estable' : 'esperando mano visible'}</p>
            </div>
          )}
        </div>
      )}

      {activeWorkflow === 'train' && !kioskMode && (
        <div className="mb-3 rounded-xl border border-amber-500/25 bg-amber-500/10 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 flex-none">
          <div>
            <h3 className="text-white font-black flex items-center gap-2"><Cpu className="w-5 h-5 text-amber-300" /> Entrenamiento del modelo</h3>
            <p className="text-xs text-slate-300 mt-1">Dataset actual: {modelStatus?.dataset_samples || 0} muestras, {modelStatus?.dataset_classes || 0} clases, balance {Math.round((modelStatus?.dataset_balance_ratio || 0) * 100)}%.</p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <select value={modelAlgorithm} onChange={(e) => setModelAlgorithm(e.target.value)} className="rounded-xl border border-amber-500/25 bg-slate-950 px-3 py-3 text-sm font-black text-white outline-none">
              <option value="random_forest">Random Forest</option>
              <option value="tensorflow">TensorFlow</option>
              <option value="svm">SVM</option>
              <option value="mlp">MLP</option>
            </select>
            <button onClick={handleTrainModel} disabled={!apiStatus || mode === 'CAPTURING'} className="rounded-xl bg-amber-500 px-4 py-3 font-black text-slate-950 disabled:opacity-40">
              Entrenar ahora
            </button>
          </div>
        </div>
      )}

      <div className={`camera-video-frame video-frame subtle-grid relative w-full bg-black rounded-2xl overflow-hidden border flex flex-1 min-h-[200px] items-center justify-center transition-all duration-500 ${kioskMode ? 'border-sky-500/30' : 'border-slate-700/70'}`}>
        <video ref={videoRef} aria-label="Feed de cámara en tiempo real para detección de señas" className={`absolute inset-0 w-full h-full object-cover transform scale-x-[-1] transition-opacity duration-500 ${isCameraActive ? 'opacity-100' : 'opacity-0'}`} playsInline autoPlay muted />
        <canvas ref={canvasRef} className={`absolute inset-0 w-full h-full object-cover transform scale-x-[-1] z-10 pointer-events-none transition-opacity duration-500 ${isCameraActive ? 'opacity-100' : 'opacity-0'}`} width="640" height="480" />
        {isCameraActive && (
          <svg className="absolute inset-0 z-20 h-full w-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
            <rect
              x="1"
              y="1"
              width="98"
              height="98"
              rx="4"
              fill="none"
              stroke={confidence >= confidenceThreshold ? '#10b981' : confidence >= Math.max(40, confidenceThreshold - 15) ? '#eab308' : '#ef4444'}
              strokeWidth="1.4"
              strokeDasharray={`${Math.max(1, confidence) * 3.9} 390`}
              strokeLinecap="round"
              className="transition-all duration-150"
            />
          </svg>
        )}
        {isCameraActive && (
          <div className="absolute left-4 top-4 z-30 flex flex-wrap items-center gap-2 pointer-events-none">
            <span className={`rounded-full border px-3 py-1.5 text-xs font-black backdrop-blur-md ${handsCount > 0 ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200' : 'border-amber-400/40 bg-amber-500/15 text-amber-200'}`}>
              {handsCount > 0 ? `${handsCount} mano(s) detectada(s)` : 'Buscando mano'}
            </span>
            <span className="rounded-full border border-sky-400/30 bg-sky-500/15 px-3 py-1.5 text-xs font-black text-sky-100 backdrop-blur-md">
              {mode === 'PREDICTING' ? 'Traducción activa' : mode === 'CAPTURING' ? 'Captura activa' : mode === 'ACADEMY' ? 'Academia activa' : 'Listo'}
            </span>
          </div>
        )}
        {isCameraActive && handsCount === 0 && (
          <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none">
            <div className="flex flex-col items-center gap-4 rounded-2xl border border-white/10 bg-black/45 p-6 text-center backdrop-blur-md">
              <div className="flex h-24 w-24 items-center justify-center rounded-full border-2 border-dashed border-sky-400/50 animate-pulse">
                <Hand className="h-12 w-12 text-sky-300/70" />
              </div>
              <p className="text-sm font-bold text-slate-300">
                Coloca tu mano frente a la cámara<br />
                <span className="text-sky-300">30-50 cm de distancia recomendada</span>
              </p>
            </div>
          </div>
        )}
        
        {/* BANNER ACADEMIA GAMIFICADO */}
        <AnimatePresence>
          {mode === 'ACADEMY' && isCameraActive && (
            <motion.div 
              initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }}
              className="absolute top-4 left-0 right-0 z-30 flex justify-center pointer-events-none px-4"
            >
               <div className={`px-6 py-3 rounded-2xl border-2 shadow-2xl transition-all duration-300 ${showAcademySuccess ? 'bg-emerald-500/90 border-emerald-300 text-white scale-110 shadow-[0_0_30px_rgba(16,185,129,0.8)]' : 'bg-slate-900/90 border-purple-500 text-slate-200 backdrop-blur-md'}`}>
                  {showAcademySuccess ? (
                     <div className="font-black text-xl flex items-center gap-2">
                        CORRECTO +{comboStreak > 1 ? 150 : 100}pts
                        {comboStreak > 1 && <span className="bg-amber-500 text-white text-xs px-2 py-1 rounded-full animate-bounce">x{comboStreak} Combo!</span>}
                     </div>
                  ) : (
                     <div className="font-bold text-lg flex items-center gap-2">
                        <GraduationCap className="w-6 h-6 text-purple-400"/> Haz la seña: 
                        <span className="text-purple-400 font-black text-2xl tracking-widest ml-2">{academyTarget}</span>
                     </div>
                  )}
               </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* SUBTITULOS NORMALES */}
        <AnimatePresence>
          {subtitle && isCameraActive && mode !== 'ACADEMY' && (
            <motion.div 
              initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 20 }}
              className="absolute bottom-6 left-0 right-0 z-30 flex justify-center pointer-events-none px-4"
            >
              <div className="bg-black/70 backdrop-blur-md px-6 py-2 sm:py-3 rounded-2xl border border-white/20 shadow-[0_10px_30px_rgba(0,0,0,0.8)]">
                 <span className="text-white font-black text-xl sm:text-3xl tracking-wider text-center drop-shadow-lg">
                   {subtitle}
                 </span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {showFps && isCameraActive && (
          <div className="absolute top-0 left-0 w-full h-full z-20 pointer-events-none bg-[radial-gradient(ellipse_at_center,_transparent_50%,_rgba(0,0,0,0.4))]">
             <div className="absolute top-2 left-2 bg-black/60 backdrop-blur-md border border-purple-500/50 p-2 rounded-lg text-xs font-mono text-purple-400 flex flex-col gap-1">
                <span>SYS_FPS: <span className="text-white">{fps}</span></span>
                <span>LATENCIA: <span className="text-white">{inferenceTime}ms</span></span>
             </div>
          </div>
        )}

        {!isCameraActive && (
          <div className="flex flex-col items-center text-slate-500 z-20 absolute">
            <div className="w-16 h-16 rounded-2xl bg-slate-900/80 border border-slate-700 flex items-center justify-center mb-3">
              <Camera className="w-8 h-8 text-sky-400/70" />
            </div>
            <p className="text-sm font-bold text-slate-300">Cámara en espera</p>
            <p className="text-xs text-slate-500 mt-1">Activa el visor para comenzar</p>
          </div>
        )}
      </div>

      {mode === 'PREDICTING' && (
        <motion.div initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }} className="w-full bg-slate-900 border border-sky-500/50 rounded-xl p-3 mt-3 flex items-center justify-between shadow-[0_0_20px_rgba(14,165,233,0.15)] flex-none">
           <div className="flex flex-col flex-1 overflow-hidden pr-2">
              <span className="text-[10px] text-sky-400 font-bold uppercase tracking-wider mb-1">Frase en construcción</span>
              <div ref={bufferAnimationRef} className="flex items-center gap-1.5 overflow-x-auto pb-1" style={{scrollbarWidth: 'none'}}>
                 {wordBuffer ? wordBuffer.split('').map((char, i) => (
                      <span key={`${char}-${i}`} className="bg-slate-800 text-white font-black text-lg px-2.5 py-1 rounded-lg border border-slate-600 shadow-sm flex-shrink-0">{char === ' ' ? '\u00A0' : char}</span>
                   )) : <span className="text-slate-500 italic text-sm py-1">Haz señas...</span>}
                 <motion.span animate={{ opacity: [1, 0, 1] }} transition={{ repeat: Infinity, duration: 1 }} className="w-2 h-6 bg-sky-500 rounded-full ml-1 flex-shrink-0"></motion.span>
              </div>
           </div>
           <div className="flex gap-2 flex-none">
              <button onClick={handleManualDelete} className="p-2 bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 rounded-lg border border-slate-700"><Eraser className="w-4 h-4" /></button>
              <button onClick={handleManualSend} disabled={!wordBuffer} className="p-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:bg-slate-800 text-white rounded-lg shadow-lg"><Send className="w-4 h-4" /></button>
           </div>
        </motion.div>
      )}

      {(activeWorkflow === 'translate' || activeWorkflow === 'review') && (
        <>
        <div role="status" aria-live="assertive" aria-atomic="true" className="sr-only">
          {prediction !== 'Esperando...' ? `Seña detectada: ${prediction}, confianza ${confidence}%` : ''}
        </div>
        <div className="camera-status-grid grid grid-cols-3 gap-2 mt-3 flex-none">
          <div className="camera-status-card rounded-xl border border-white/10 bg-slate-950/50 p-3">
            <p className="text-[10px] uppercase font-bold text-slate-500 mb-1">Seña actual</p>
            <p className="text-xl font-black text-emerald-300 truncate">{prediction}</p>
          </div>
          <div className="camera-status-card rounded-xl border border-white/10 bg-slate-950/50 p-3">
            <p className="text-[10px] uppercase font-bold text-slate-500 mb-1">Confianza</p>
            <p className="text-xl font-black text-sky-300">{confidence}%</p>
          </div>
          <div className="camera-status-card rounded-xl border border-white/10 bg-slate-950/50 p-3">
            <p className="text-[10px] uppercase font-bold text-slate-500 mb-1">Frase en construcción</p>
            <p className="text-sm font-bold text-white truncate">{wordBuffer || 'Sin palabras todavía'}</p>
          </div>
        </div>
        </>
      )}

      <div className="camera-controls mt-3 flex-none flex flex-col gap-3 pr-0 sm:pr-2">
        {!isLocked && !kioskMode && (
          <div className="grid grid-cols-2 gap-2 flex-none">
            {mode === 'CAPTURING' ? (
               <button onClick={stopCapture} className="col-span-2 bg-rose-600 text-white py-2.5 rounded-xl font-bold shadow-md relative overflow-hidden flex items-center justify-center transition-all">
                  <div className="absolute left-0 top-0 h-full bg-rose-800 transition-all duration-150" style={{ width: `${captureCount}%` }}></div>
                  <span className="relative z-10 flex items-center gap-2">
                     <Activity className="w-5 h-5 animate-pulse text-white" /> 
                     Grabando '{captureLabel}': {captureCount}/100 (Clic para cancelar)
                  </span>
               </button>
            ) : (
               <button onClick={() => setModal('PROMPT_SIGN')} disabled={!isCameraActive || !apiStatus || mode === 'ACADEMY'} className="bg-sky-600 text-white py-2.5 rounded-xl font-bold disabled:opacity-50"><Camera className="inline w-4 h-4 mr-2"/> Nueva Seña</button>
            )}
            <button onClick={handleTrainModel} disabled={mode === 'CAPTURING' || !apiStatus || mode === 'ACADEMY'} className="bg-amber-600 text-white py-2.5 rounded-xl font-bold disabled:opacity-50"><Cpu className="inline w-4 h-4 mr-2"/> Entrenar</button>
            
            <button onClick={togglePredictMode} disabled={!isCameraActive || mode === 'CAPTURING' || !apiStatus || mode === 'ACADEMY'} className={`${mode === 'PREDICTING' ? 'bg-rose-600' : 'bg-emerald-600'} text-white py-2.5 rounded-xl font-bold col-span-1 disabled:opacity-50 shadow-lg`}>
              {mode === 'PREDICTING' ? 'Detener traducción' : 'Iniciar traducción'}
            </button>
            
            <button onClick={toggleAcademyMode} disabled={!isCameraActive || mode === 'CAPTURING' || mode === 'PREDICTING' || !apiStatus} className={`${mode === 'ACADEMY' ? 'bg-rose-600' : 'bg-purple-600 hover:bg-purple-500'} text-white py-2.5 rounded-xl font-bold col-span-1 disabled:opacity-50 shadow-lg flex items-center justify-center gap-2 transition-colors`}>
              <GraduationCap className="w-5 h-5" /> {mode === 'ACADEMY' ? 'Salir' : 'Academia'}
            </button>

            <button onClick={() => setModal('CONFIRM_RESET')} disabled={mode === 'CAPTURING' || !apiStatus || mode === 'ACADEMY'} className="col-span-2 bg-slate-800 hover:bg-rose-900/50 text-rose-400 py-1.5 rounded-xl font-bold border border-slate-700 text-sm mt-1 transition-colors">
              Resetear Base de Datos (Modo 2 Manos)
            </button>
          </div>
        )}

        {/* TABLERO INFERIOR (TRADUCCION O GAMIFICACION) */}
        <div className={`${showTechnicalMode || mode === 'ACADEMY' ? 'flex' : 'hidden'} bg-slate-800/80 border border-slate-700 rounded-xl p-4 flex-col justify-center shadow-inner relative overflow-hidden flex-none mt-auto`}>
           <div className="flex justify-between items-end mb-2 z-10">
              {mode === 'ACADEMY' ? (
                 <>
                   {/* ESTADISTICAS DEL ESTUDIANTE */}
                   <div className="flex flex-col gap-1 w-full">
                       <div className="flex justify-between w-full">
                           <div>
                             <p className="text-slate-400 text-[10px] font-bold uppercase tracking-wider">Nivel {userLevel}</p>
                             <div className="font-black text-amber-400 text-2xl flex items-center gap-1">
                               <Star className="w-5 h-5 fill-amber-400 text-amber-400"/> {academyScore} <span className="text-sm text-slate-500">/ {xpNeeded}</span>
                             </div>
                           </div>
                           <div className="text-right">
                             <p className="text-slate-400 text-[10px] font-bold uppercase tracking-wider">Racha</p>
                             <div className={`font-black text-2xl flex items-center justify-end gap-1 ${comboStreak > 1 ? 'text-orange-500 animate-pulse' : 'text-slate-500'}`}>
                               {comboStreak}x <Flame className={`w-5 h-5 ${comboStreak > 1 ? 'fill-orange-500 text-orange-500' : 'text-slate-500'}`}/>
                             </div>
                           </div>
                       </div>
                       {/* Barra de Experiencia (XP) */}
                       <div className="w-full bg-slate-900 rounded-full h-1.5 mt-1 border border-slate-700 overflow-hidden relative">
                           <motion.div 
                             initial={{ width: 0 }}
                             animate={{ width: `${(academyScore / xpNeeded) * 100}%` }}
                             className="bg-gradient-to-r from-amber-600 to-yellow-400 h-full transition-all duration-300 shadow-[0_0_10px_rgba(251,191,36,0.8)]" 
                           />
                       </div>
                   </div>
                 </>
              ) : (
                 <>
                   <div>
                       <p className="text-slate-400 text-xs font-bold uppercase">Última seña</p>
                       <div className="font-black text-emerald-400 text-2xl sm:text-3xl">{prediction}</div>
                   </div>
                   <div className="text-right">
                       <p className="text-slate-400 text-xs font-bold uppercase">Certeza</p>
                       <p className="font-bold text-sky-400 text-lg sm:text-xl">{confidence}%</p>
                   </div>
                 </>
              )}
           </div>
           
           {mode !== 'ACADEMY' && (
             <div className="w-full bg-slate-900 rounded-full h-2 mt-2 border border-slate-700 overflow-hidden relative z-10">
                <div className="bg-gradient-to-r from-emerald-500 to-sky-400 h-full transition-all duration-300" style={{ width: `${confidence}%` }}></div>
             </div>
           )}

           {!kioskMode && mode !== 'ACADEMY' && (
             <div className="mt-4 pt-3 border-t border-slate-700/50 flex items-center gap-3 z-10">
                <Sliders className="w-4 h-4 text-slate-400" />
                <span className="text-xs font-bold text-slate-400 whitespace-nowrap">Sensibilidad ({confidenceThreshold}%)</span>
                <input type="range" min="40" max="95" value={confidenceThreshold} onChange={(e) => handleThresholdChange(e.target.value)} className="w-full h-1 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-sky-500"/>
             </div>
           )}
        </div>
      </div>
    </div>
  );
};
export default CameraPanel;

