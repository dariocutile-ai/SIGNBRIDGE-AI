import { useCallback, useEffect, useRef, useState } from 'react';
import { utils } from '../utils/helpers';

const CRITICAL_WORDS = ['AYUDA', 'DOLOR', 'ROBO', 'SANGRE', 'EMERGENCIA', 'HELP', 'PAIN', 'EMERGENCY', 'POLICIA'];

export const useEmergencyDetection = ({ isMuted }) => {
  const [isEmergency, setIsEmergency] = useState(false);
  const alertTimeoutRef = useRef(null);

  const triggerTriageNLP = useCallback((text) => {
    const textUpper = text.toUpperCase();
    if (!CRITICAL_WORDS.some((word) => textUpper.includes(word))) return;

    setIsEmergency(true);
    utils.playSound('alarm', isMuted);
    navigator.vibrate?.([500, 200, 500]);
    if (alertTimeoutRef.current) clearTimeout(alertTimeoutRef.current);
    alertTimeoutRef.current = setTimeout(() => {
      alertTimeoutRef.current = null;
      setIsEmergency(false);
    }, 8000);
  }, [isMuted]);

  useEffect(() => () => {
    if (alertTimeoutRef.current) clearTimeout(alertTimeoutRef.current);
  }, []);

  return { isEmergency, triggerTriageNLP };
};

