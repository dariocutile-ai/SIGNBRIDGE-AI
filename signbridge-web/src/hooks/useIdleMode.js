import { useCallback, useEffect, useRef, useState } from 'react';

export const useIdleMode = (idleTimeout = 60000) => {
  const [isIdle, setIsIdle] = useState(false);
  const idleTimerRef = useRef(null);

  const resetIdleTimer = useCallback(() => {
    setIsIdle(false);
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    if (idleTimeout > 0) {
      idleTimerRef.current = setTimeout(() => setIsIdle(true), idleTimeout);
    }
  }, [idleTimeout]);

  useEffect(() => {
    resetIdleTimer();
    window.addEventListener('mousemove', resetIdleTimer);
    window.addEventListener('keydown', resetIdleTimer);
    window.addEventListener('click', resetIdleTimer);
    return () => {
      window.removeEventListener('mousemove', resetIdleTimer);
      window.removeEventListener('keydown', resetIdleTimer);
      window.removeEventListener('click', resetIdleTimer);
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    };
  }, [resetIdleTimer]);

  return { isIdle, resetIdleTimer };
};

