import { useCallback, useEffect, useState } from 'react';
import { apiService } from '../services/api';
import { useAppStore } from '../store/appStore';

export const useBackendSettings = (enabled = true) => {
  const settings = useAppStore((state) => state.settings);
  const replaceSettings = useAppStore((state) => state.replaceSettings);
  const setSettings = useAppStore((state) => state.setSettings);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    apiService.getSettings()
      .then((data) => {
        if (!cancelled) replaceSettings(data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [enabled, replaceSettings]);

  const updateSettings = useCallback(async (nextSettings) => {
    setSettings(nextSettings);
    setSaving(true);
    try {
      const saved = await apiService.updateSettings(nextSettings);
      replaceSettings(saved);
      return saved;
    } catch (error) {
      const serverSettings = await apiService.getSettings().catch(() => null);
      if (serverSettings) replaceSettings(serverSettings);
      throw error;
    } finally {
      setSaving(false);
    }
  }, [replaceSettings, setSettings]);

  return { settings, updateSettings, saving };
};

