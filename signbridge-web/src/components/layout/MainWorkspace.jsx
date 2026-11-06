import { lazy, Suspense } from 'react';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { Skeleton } from '../../ui/Skeleton';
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
}) => {
  const isDesktop = useMediaQuery('(min-width: 1280px)');
  return (
  <div className="app-stage pointer-events-auto">
    {!focusMode && (
      <Suspense fallback={<div className="app-stage flex min-h-[32rem] flex-col gap-3 rounded-2xl border border-white/10 bg-slate-950/50 p-5" role="status" aria-label="Cargando cámara"><Skeleton className="h-6 w-48" /><Skeleton className="h-4 w-80 max-w-full" /><Skeleton className="min-h-0 flex-1" /><Skeleton className="h-12" /></div>}>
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
      {!focusMode && isDesktop && (
        <Suspense fallback={null}>
          <AvatarPanel appLanguage={appLanguage} />
        </Suspense>
      )}
      <Suspense fallback={<div className="flex min-h-72 flex-1 flex-col gap-3 rounded-2xl border border-white/10 bg-slate-950/50 p-4" role="status" aria-label="Cargando chat"><Skeleton className="h-6 w-32" /><Skeleton className="h-10" /><Skeleton className="min-h-0 flex-1" /><Skeleton className="h-12" /></div>}>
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
};

export default MainWorkspace;

