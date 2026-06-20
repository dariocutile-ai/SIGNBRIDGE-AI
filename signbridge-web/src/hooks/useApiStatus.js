import { useEffect } from 'react';
import { apiService } from '../services/api';
import { useAppStore } from '../store/appStore';

export const useApiStatus = (enabled = true) => {
  const apiStatus = useAppStore((state) => state.apiStatus);
  const setApiStatus = useAppStore((state) => state.setApiStatus);
  const modelStatus = useAppStore((state) => state.modelStatus);
  const setModelStatus = useAppStore((state) => state.setModelStatus);

  useEffect(() => {
    if (!enabled) return undefined;

    let cancelled = false;
    let retryTimer = null;
    let nextOfflineDelay = 1000;

    const scheduleNextCheck = (delay) => {
      retryTimer = window.setTimeout(checkApiStatus, delay);
    };

    async function checkApiStatus() {
      try {
        const status = await apiService.checkStatus();
        if (cancelled) return;

        setApiStatus(status);
        if (status) {
          nextOfflineDelay = 1000;
          try {
            const model = await apiService.getModelStatus();
            if (!cancelled) setModelStatus(model);
          } catch {
            if (!cancelled) setModelStatus(null);
          }
          scheduleNextCheck(5000);
          return;
        }
      } catch {
        if (!cancelled) setApiStatus(false);
      }

      if (!cancelled) {
        setModelStatus(null);
        const delay = nextOfflineDelay;
        nextOfflineDelay = Math.min(nextOfflineDelay * 2, 30000);
        scheduleNextCheck(delay);
      }
    }

    checkApiStatus();

    return () => {
      cancelled = true;
      if (retryTimer) window.clearTimeout(retryTimer);
    };
  }, [enabled, setApiStatus, setModelStatus]);

  return { apiStatus, modelStatus };
};

