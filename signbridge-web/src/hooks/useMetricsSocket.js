import { useEffect } from 'react';
import { apiService } from '../services/api';
import { useAppStore } from '../store/appStore';

export const useMetricsSocket = (enabled = true) => {
  const setSystemMetrics = useAppStore((state) => state.setSystemMetrics);

  useEffect(() => {
    if (!enabled) return undefined;

    let socket = null;
    let retryTimer = null;
    let pollTimer = null;
    let closedByEffect = false;

    const pollMetrics = async () => {
      try {
        const payload = await apiService.getSystemMetrics();
        if (!closedByEffect) setSystemMetrics(payload);
      } catch {
        // Keep the socket retry loop quiet; API status already reports connectivity.
      }
    };

    const startPolling = () => {
      if (pollTimer || closedByEffect) return;
      pollMetrics();
      pollTimer = window.setInterval(pollMetrics, 5000);
    };

    const stopPolling = () => {
      if (!pollTimer) return;
      window.clearInterval(pollTimer);
      pollTimer = null;
    };

    const connect = () => {
      stopPolling();
      socket = apiService.createMetricsSocket();
      socket.onopen = stopPolling;
      socket.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data);
          if (payload.event === 'metrics') setSystemMetrics(payload.data);
        } catch {
          // Ignore malformed metric frames.
        }
      };
      socket.onclose = () => {
        if (!closedByEffect) {
          startPolling();
          retryTimer = window.setTimeout(connect, 3000);
        }
      };
      socket.onerror = () => {
        startPolling();
        socket?.close();
      };
    };

    connect();

    return () => {
      closedByEffect = true;
      if (retryTimer) window.clearTimeout(retryTimer);
      stopPolling();
      socket?.close();
    };
  }, [enabled, setSystemMetrics]);
};
