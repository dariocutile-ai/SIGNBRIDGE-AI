import { describe, expect, it, vi } from 'vitest';
import { pollTrainingJob } from './trainingJob';

const job = (status, extra = {}) => ({ id: 'j1', status, message: '', ...extra });
const noSleep = () => Promise.resolve();

describe('pollTrainingJob', () => {
  it('espera hasta que el trabajo termina y avisa de cada estado', async () => {
    const states = [job('queued'), job('running'), job('running'), job('succeeded', { message: 'Listo' })];
    const getJob = vi.fn(async () => states.shift());
    const seen = [];
    const result = await pollTrainingJob(getJob, 'j1', { sleep: noSleep, onUpdate: (j) => seen.push(j.status) });
    expect(result.message).toBe('Listo');
    expect(seen).toEqual(['queued', 'running', 'running', 'succeeded']);
    expect(getJob).toHaveBeenCalledTimes(4);
  });

  it('lanza un error con el motivo cuando el trabajo falla', async () => {
    const getJob = async () => job('failed', { message: 'No hay datos en la base de datos.' });
    await expect(pollTrainingJob(getJob, 'j1', { sleep: noSleep })).rejects.toThrow('No hay datos');
  });

  it('propaga los errores de red y respeta el tiempo máximo', async () => {
    await expect(pollTrainingJob(async () => { throw new Error('sin conexión'); }, 'j1', { sleep: noSleep })).rejects.toThrow('sin conexión');
    await expect(pollTrainingJob(async () => job('running'), 'j1', { sleep: noSleep, maxWaitMs: -1 })).rejects.toThrow(/tarda demasiado/);
  });
});
