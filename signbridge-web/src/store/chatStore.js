import { create } from 'zustand';

export const useChatStore = create((set) => ({
  chatLog: [],
  isAiStreaming: false,
  streamingText: '',
  setChatLog: (updater) => set((state) => ({
    chatLog: typeof updater === 'function' ? updater(state.chatLog) : updater,
  })),
  addMessage: (message) => set((state) => ({ chatLog: [...state.chatLog, message] })),
  clearChat: () => set({ chatLog: [] }),
  startStreaming: () => set({ isAiStreaming: true, streamingText: '' }),
  appendStreamingToken: (token) => set((state) => ({ streamingText: `${state.streamingText}${token}` })),
  finishStreaming: () => set({ isAiStreaming: false, streamingText: '' }),
}));

