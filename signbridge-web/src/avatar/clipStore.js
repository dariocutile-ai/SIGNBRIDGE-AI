import { create } from 'zustand';
import { apiService } from '../services/api';
import { registerClips } from './clips';

// Señas del avatar guardadas en el servidor. Al cargar, se registran en la biblioteca viva del reproductor.
export const useClipStore = create((set, get) => ({
  clips: [],
  version: 0, // sube cada vez que cambia la biblioteca, para que los componentes se actualicen
  loading: false,
  error: '',

  load: async () => {
    set({ loading: true, error: '' });
    try {
      const { clips } = await apiService.getAvatarClips();
      registerClips(clips);
      set({ clips, version: get().version + 1, loading: false });
    } catch (error) {
      set({ loading: false, error: error.message || 'No se pudieron cargar las señas.' });
    }
  },

  save: async (request) => {
    const result = await apiService.createAvatarClip(request);
    await get().load();
    return result;
  },

  validate: async (id, validatedBy, note) => {
    await apiService.validateAvatarClip(id, validatedBy, note);
    await get().load();
  },

  remove: async (id) => {
    await apiService.deleteAvatarClip(id);
    await get().load();
  },
}));
