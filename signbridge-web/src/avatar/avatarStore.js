import { create } from 'zustand';

// Estado efímero del avatar: lo que debe "decir" (firmar) a continuación.
export const useAvatarStore = create((set) => ({
  utterance: null, // { id, text }
  say: (text) => {
    if (!text || !text.trim()) return;
    set({ utterance: { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, text } });
  },
}));
