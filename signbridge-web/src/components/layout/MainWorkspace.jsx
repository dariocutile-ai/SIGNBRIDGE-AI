import CameraPanel from '../CameraPanel';
import ChatPanel from '../ChatPanel';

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
  setChatLog,
  setFocusMode,
  setIsLocked,
  setIsMuted,
  showTechnicalMode,
  triggerTriageNLP,
}) => (
  <div className="app-stage pointer-events-auto">
    {!focusMode && (
      <CameraPanel
        onSignDetected={onSignDetected}
        apiStatus={apiStatus}
        scriptsLoaded={scriptsLoaded}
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
    )}
    <div className={`desktop-chat-panel ${focusMode ? 'desktop-chat-panel-focused' : ''}`}>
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
    </div>
  </div>
);

export default MainWorkspace;

