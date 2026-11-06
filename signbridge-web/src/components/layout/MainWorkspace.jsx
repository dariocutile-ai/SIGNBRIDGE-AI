import { lazy, Suspense } from 'react';
const CameraPanel = lazy(() => import('../CameraPanel'));
const ChatPanel = lazy(() => import('../ChatPanel'));
const AvatarPanel = lazy(() => import('../../avatar/AvatarPanel'));

const MainWorkspace = ({
  activeWorkflow,
  apiStatus,
  appLanguage,
  appSettings,
  cameraTelemetry,
  chatLog,
  focusMode,
  industryContext,
  isLocked,
  isMuted,
  kioskMode,
  modelStatus,
  onActivity,
  onSignDetected,
  onTelemetry,
  onWorkflowChange,
  scriptsLoaded,
  scriptsError,
  onRetryMediaPipe,
  setChatLog,
  setFocusMode,
  setIsLocked,
  setIsMuted,
  showTechnicalMode,
  triggerTriageNLP,
}) => (
  <div className="app-stage pointer-events-auto">
    {!focusMode && (
      <Suspense fallback={<div className="app-stage flex min-h-[32rem] items-center justify-center rounded-2xl border border-white/10 bg-slate-950/50 text-sm font-semibold text-slate-300" role="status">Cargando cámara…</div>}>
      <CameraPanel
        onSignDetected={onSignDetected}
        apiStatus={apiStatus}
        scriptsLoaded={scriptsLoaded}
        scriptsError={scriptsError}
        onRetryMediaPipe={onRetryMediaPipe}
        isLocked={isLocked}
        setIsLocked={setIsLocked}
        kioskMode={kioskMode}
        onActivity={onActivity}
        activeWorkflow={activeWorkflow}
        onWorkflowChange={onWorkflowChange}
        modelStatus={modelStatus}
        onTelemetry={onTelemetry}
        showTechnicalMode={showTechnicalMode}
        settings={appSettings}
      />
      </Suspense>
    )}
    <div className={`desktop-chat-panel ${focusMode ? 'desktop-chat-panel-focused' : ''}`}>
      {!focusMode && (
        <Suspense fallback={null}>
          <AvatarPanel appLanguage={appLanguage} />
        </Suspense>
      )}
      <Suspense fallback={<div className="flex min-h-72 items-center justify-center text-sm font-semibold text-slate-300" role="status">Cargando chat…</div>}>
      <ChatPanel
        apiStatus={apiStatus}
        chatLog={chatLog}
        setChatLog={setChatLog}
        isMuted={isMuted}
        setIsMuted={setIsMuted}
        focusMode={focusMode}
        setFocusMode={setFocusMode}
        kioskMode={kioskMode}
        industryContext={industryContext}
        appLanguage={appLanguage}
        triggerTriageNLP={triggerTriageNLP}
        settings={{ ...appSettings, cameraTelemetry }}
      />
      </Suspense>
    </div>
  </div>
);

export default MainWorkspace;

