// Tipos de la API. Se derivan del esquema OpenAPI que genera el backend (`npm run api:types`):
// si cambia un modelo en `backend/api/schemas.py`, TypeScript avisa en todos los usos.
import type { components } from './schema';

type Schemas = components['schemas'];

export type AvatarClip = Schemas['AvatarClipOut'];
export type AvatarClipKey = Schemas['AvatarClipKey'];
export type AvatarClipRequest = Schemas['AvatarClipData'];
export type AvatarClipList = Schemas['AvatarClipList'];
export type TrainingJob = Schemas['TrainingJobOut'];
export type TrainingJobList = Schemas['TrainingJobList'];
export type TrainingRun = Schemas['TrainingRunOut'];
export type TrainingRunList = Schemas['TrainingRunList'];
export type AuditEntry = Schemas['AuditEntryOut'];
export type AuditResponse = Schemas['AuditResponse'];

export type BrowserModelInfo = Schemas['BrowserModelInfoOut'];
export type BrowserModelStatus = Schemas['BrowserModelStatus'];
export type PredictionRecordRequest = Schemas['PredictionRecord'];

export type TrainingStatus = TrainingJob['status'];
export type ClipStatus = AvatarClip['status'];
