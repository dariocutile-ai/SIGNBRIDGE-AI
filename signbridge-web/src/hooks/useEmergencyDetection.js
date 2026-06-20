import { useCallback, useState } from 'react';
import { utils } from '../utils/helpers';

const CRITICAL_WORDS = ['AYUDA', 'DOLOR', 'ROBO', 'SANGRE', 'EMERGENCIA', 'HELP', 'PAIN', 'EMERGENCY', 'POLICIA'];

export const useEmergencyDetection = ({ isMuted, operator }) => {
  const [isEmergency, setIsEmergency] = useState(false);

  const triggerTriageNLP = useCallback((text) => {
    const textUpper = text.toUpperCase();
    if (!CRITICAL_WORDS.some((word) => textUpper.includes(word))) return;

    setIsEmergency(true);
    utils.playSound('alarm', isMuted);
    navigator.vibrate?.([500, 200, 500]);
    localStorage.setItem('signbridge_last_emergency', JSON.stringify({
      text,
      timestamp: new Date().toISOString(),
      operator,
    }));
    setTimeout(() => setIsEmergency(false), 8000);
  }, [isMuted, operator]);

  return { isEmergency, triggerTriageNLP };
};

