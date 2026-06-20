import { useEffect, useRef } from 'react';
import { apiService } from '../services/api';

const waitForOpenSocket = (socket, timeoutMs = 1200) => new Promise((resolve) => {
  if (!socket) {
    resolve(false);
    return;
  }
  if (socket.readyState === WebSocket.OPEN) {
    resolve(true);
    return;
  }
  if (socket.readyState === WebSocket.CLOSED || socket.readyState === WebSocket.CLOSING) {
    resolve(false);
    return;
  }

  const timer = window.setTimeout(() => resolve(false), timeoutMs);
  socket.addEventListener('open', () => {
    window.clearTimeout(timer);
    resolve(true);
  }, { once: true });
  socket.addEventListener('error', () => {
    window.clearTimeout(timer);
    resolve(false);
  }, { once: true });
});

export const useAIStreamingSocket = (enabled = true) => {
  const socketRef = useRef(null);

  useEffect(() => {
    if (!enabled) return undefined;
    const socket = apiService.createAIChatSocket();
    socketRef.current = socket;
    return () => {
      socket.close();
      socketRef.current = null;
    };
  }, [enabled]);

  const sendStreamingMessage = async (payload, handlers = {}) => {
    const socket = socketRef.current;
    const isOpen = await waitForOpenSocket(socket);
    if (!socket || !isOpen) return false;

    socket.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (data.event === 'start') handlers.onStart?.(data);
      if (data.event === 'token') handlers.onToken?.(data.token || '');
      if (data.event === 'done') handlers.onDone?.(data);
      if (data.event === 'ai_response') handlers.onDone?.(data);
    };
    socket.send(JSON.stringify({ ...payload, stream: true }));
    return true;
  };

  return { sendStreamingMessage, socketRef };
};
