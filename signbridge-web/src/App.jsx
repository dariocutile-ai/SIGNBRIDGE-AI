import { lazy, Suspense, useState, useEffect, useCallback, useRef } from 'react';
import LoginScreen from './components/LoginScreen'; 
import LandingPage from './components/LandingPage';
import GuidedTour, { TOUR_STORAGE_KEY } from './components/GuidedTour';
import InstallPrompt from './components/InstallPrompt';
import ResponsiveHeader from './components/ResponsiveHeader';
import { apiService } from './services/api';
import { utils } from './utils/helpers';
import { useAppStore } from './store/appStore';
import { useChatStore } from './store/chatStore';
import { useBackendSettings } from './hooks/useBackendSettings';
import { useMetricsSocket } from './hooks/useMetricsSocket';
import { useAuthSession } from './hooks/useAuthSession';
import { useApiStatus } from './hooks/useApiStatus';
import { useEmergencyDetection } from './hooks/useEmergencyDetection';
import { useIdleMode } from './hooks/useIdleMode';
import { useMediaPipeScripts } from './hooks/useMediaPipeScripts';
import { useMediaQuery } from './hooks/useMediaQuery';
import { useThemeStore } from './store/themeStore';
import { queryClient } from './api/queryClient';
import { Toaster, toast } from 'sonner';
import AppShell from './components/layout/AppShell';
import MainWorkspace from './components/layout/MainWorkspace';
import WorkflowSidebar from './components/layout/WorkflowSidebar';
import { LayoutDashboard, ShieldCheck, MonitorSmartphone, XCircle, Building2, BookOpen, Eye, Globe, Moon, Hand, Wifi, WifiOff, Camera, MessageSquare, Database, GraduationCap, ClipboardCheck, Settings, Bell, UserCircle, PlayCircle, Activity, Sun } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

const DashboardPanel = lazy(() => import('./components/DashboardPanel'));
const DictionaryPanel = lazy(() => import('./components/DictionaryPanel'));
const ProfilePanel = lazy(() => import('./components/ProfilePanel'));
const SettingsPanel = lazy(() => import('./components/SettingsPanel'));
const ChatPanel = lazy(() => import('./components/ChatPanel'));
const AvatarPanel = lazy(() => import('./avatar/AvatarPanel'));

// ==========================================
// APLICACIÓN PRINCIPAL
// ==========================================
const App = () => {
  const [routePath, setRoutePath] = useState(() => window.location.pathname);
  const { isAuthenticated, operator, sessionStartedAt, handleLogin, handleLogout: endAuthSession } = useAuthSession();
  const chatLog = useChatStore((state) => state.chatLog);
  const setChatLog = useChatStore((state) => state.setChatLog);
  const [isMuted, setIsMuted] = useState(false);
  const [isLocked, setIsLocked] = useState(false);
  
  const [focusMode, setFocusMode] = useState(false);
  const [showDashboard, setShowDashboard] = useState(false);
  const [showDictionary, setShowDictionary] = useState(false); 
  const [showSettings, setShowSettings] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(() => localStorage.getItem(TOUR_STORAGE_KEY) !== 'true');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [chatDrawerOpen, setChatDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState('chat');
  const isDesktopLayout = useMediaQuery('(min-width: 1280px)');
  const colorTheme = useThemeStore((state) => state.resolved);
  const toggleColorTheme = useThemeStore((state) => state.toggle);
  const [newPredictionsCount, setNewPredictionsCount] = useState(0);
  const [sessionStats, setSessionStats] = useState(null);
  const [kioskMode, setKioskMode] = useState(false);
  const [industryContext, setIndustryContext] = useState('general');
  const [highContrast, setHighContrast] = useState(false);
  const [appLanguage, setAppLanguage] = useState('es');
  const [activeWorkflow, setActiveWorkflow] = useState('translate');
  const [showTechnicalMode, setShowTechnicalMode] = useState(false);
  const { apiStatus, modelStatus } = useApiStatus(isAuthenticated);
  const previousApiStatus = useRef(null);
  const connectionLost = useRef(false);
  useEffect(() => {
    if (!isAuthenticated) { previousApiStatus.current = null; connectionLost.current = false; return; }
    // Avisa solo de cambios reales: una caída tras haber estado conectado y su recuperación posterior.
    if (previousApiStatus.current === true && apiStatus === false) {
      connectionLost.current = true;
      toast.error('Se perdió la conexión con el servidor', { id: 'api-status', description: 'Reintentando automáticamente…' });
    } else if (connectionLost.current && apiStatus === true) {
      connectionLost.current = false;
      toast.success('Conexión restablecida', { id: 'api-status' });
    }
    previousApiStatus.current = apiStatus;
  }, [apiStatus, isAuthenticated]);
  const cameraTelemetry = useAppStore((state) => state.cameraTelemetry);
  const setCameraTelemetry = useAppStore((state) => state.setCameraTelemetry);
  const { settings: appSettings, updateSettings } = useBackendSettings(isAuthenticated);
  const { loaded: scriptsLoaded, error: scriptsError, retry: retryMediaPipe } = useMediaPipeScripts(isAuthenticated);
  const { isIdle, resetIdleTimer } = useIdleMode(appSettings.idle_timeout);
  const { isEmergency, triggerTriageNLP } = useEmergencyDetection({ isMuted });
  useMetricsSocket(isAuthenticated && apiStatus);

  useEffect(() => {
    const handlePopState = () => setRoutePath(window.location.pathname);
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    const desktopQuery = window.matchMedia('(min-width: 1280px)');
    const syncDrawer = () => {
      if (desktopQuery.matches) setChatDrawerOpen(false);
    };
    syncDrawer();
    desktopQuery.addEventListener('change', syncDrawer);
    return () => desktopQuery.removeEventListener('change', syncDrawer);
  }, []);

  useEffect(() => {
    setHighContrast(appSettings.high_contrast);
    setAppLanguage(appSettings.language);
    setIsMuted(appSettings.muted);
    setIndustryContext(appSettings.theme);
  }, [appSettings.high_contrast, appSettings.language, appSettings.muted, appSettings.theme]);

  useEffect(() => {
    document.documentElement.dataset.fontSize = appSettings.font_size || 'normal';
    return () => {
      delete document.documentElement.dataset.fontSize;
    };
  }, [appSettings.font_size]);


  useEffect(() => {
    if (!isAuthenticated || !apiStatus) return;
    let cancelled = false;
    const loadStats = async () => {
      try {
        const stats = await apiService.getSessionStats();
        if (!cancelled) setSessionStats(stats);
      } catch {
        if (!cancelled) setSessionStats(null);
      }
    };
    loadStats();
    const interval = setInterval(loadStats, 8000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [apiStatus, isAuthenticated]);

  const handleSignDetected = (sign) => {
    const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setChatLog(prev => [...prev, { role: 'seña', msg: `[Clasificación de señas; secuencia provisional] ${sign}`, time: timeStr }]);
    setNewPredictionsCount((count) => Math.min(99, count + 1));
    triggerTriageNLP(sign); 
    if (!isMuted) utils.speakText(sign, isMuted);
  };

  const toggleKioskMode = () => {
    if (!kioskMode) {
      if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(e => console.log(e));
      setKioskMode(true); setIsLocked(true); setFocusMode(false);
    } else {
      if (document.exitFullscreen && document.fullscreenElement) document.exitFullscreen().catch(e => console.log(e));
      setKioskMode(false);
    }
  };

  const cycleTheme = () => {
    if (industryContext === 'general') setIndustryContext('banco');
    else if (industryContext === 'banco') setIndustryContext('hospital');
    else if (industryContext === 'hospital') setIndustryContext('seguridad');
    else setIndustryContext('general');
  };

  const getThemeBackground = () => {
    if (highContrast) return 'bg-black text-yellow-400'; 
    if (colorTheme === 'light') return 'bg-slate-950 text-slate-200';
    if (industryContext === 'banco') return 'bg-gradient-to-br from-[#0f172a] via-blue-950 to-indigo-950 text-slate-200';
    if (industryContext === 'hospital') return 'bg-gradient-to-br from-[#0f172a] via-teal-950 to-emerald-950 text-slate-200';
    if (industryContext === 'seguridad') return 'bg-gradient-to-br from-[#0f172a] via-slate-900 to-purple-950 text-slate-200'; 
    return 'bg-[#0f172a] text-slate-200'; 
  };

  const goToApp = () => {
    window.history.pushState({}, '', '/app');
    setRoutePath('/app');
  };

  const handleLogout = () => {
    queryClient.clear(); // no dejar datos del operador anterior en memoria
    endAuthSession();
    setShowProfile(false);
  };

  const handleSettingsChange = async (nextSettings) => {
    const externalPermissionChanged = nextSettings.allow_external_ai !== appSettings.allow_external_ai;
    updateSettings(nextSettings).catch(() => {
      if (externalPermissionChanged) {
        window.alert('No se pudo guardar el permiso para proveedores externos. Se conservará la configuración previa.');
      }
    });
    setHighContrast(nextSettings.high_contrast);
    setAppLanguage(nextSettings.language);
    setIsMuted(nextSettings.muted);
    setIndustryContext(nextSettings.theme);
  };

  const handleSettingsAction = async (action) => {
    if (action === 'replay-tour') {
      setShowSettings(false);
      window.setTimeout(() => setShowOnboarding(true), 250);
      return;
    }
    if (action === 'export_session') {
      const text = chatLog.map((entry) => `[${entry.time}] ${entry.role}: ${entry.msg}`).join('\n');
      navigator.clipboard?.writeText(text);
    }
    if (action === 'clear_chat_memory') {
      if (!window.confirm('Se borrará de forma permanente la memoria guardada de las conversaciones. ¿Continuar?')) return;
      try {
        await apiService.clearAIHistory();
        setChatLog([]);
      } catch {
        window.alert('No se pudo borrar la memoria del chat. No se modificó el historial guardado.');
      }
    }
  };

  const openResponsiveMenu = useCallback(() => setMobileMenuOpen(true), []);
  const closeResponsiveMenu = useCallback(() => setMobileMenuOpen(false), []);

  if (routePath !== '/app') {
    return <LandingPage onStart={goToApp} />;
  }

  if (!isAuthenticated) { return <LoginScreen onLogin={handleLogin} />; }

  const headerContrastClass = highContrast ? 'bg-black border-b-4 border-yellow-400' : 'bg-slate-900/80 backdrop-blur-md border-b border-slate-800';
  const textContrastClass = highContrast ? 'text-yellow-400 drop-shadow-[0_0_2px_rgba(0,0,0,1)]' : 'text-slate-200';
  const workflowItems = [
    { id: 'translate', label: 'Reconocer', icon: MessageSquare, helper: 'Seña aislada + secuencia provisional' },
    { id: 'capture', label: 'Capturar', icon: Camera, helper: 'Nueva seña' },
    { id: 'dynamic', label: 'Seña dinámica', icon: Activity, helper: 'Reconocer movimiento' },
    { id: 'train', label: 'Entrenar', icon: Database, helper: 'Modelo local' },
    { id: 'academy', label: 'Academia', icon: GraduationCap, helper: 'Práctica guiada' },
    { id: 'review', label: 'Revisión', icon: ClipboardCheck, helper: 'Calidad' },
  ];
  const dashboardBadge = newPredictionsCount > 0 ? (newPredictionsCount > 9 ? '9+' : String(newPredictionsCount)) : null;
  const showDashboardPanel = () => {
    setShowDashboard(true);
    setNewPredictionsCount(0);
  };
  const addDemoTranslation = () => {
    setChatLog((prev) => [
      ...prev,
      {
        role: 'seña',
        msg: '[Ejemplo sin validación gramatical] HOLA AYUDA GRACIAS',
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
  };
  const contextLabel = industryContext.charAt(0).toUpperCase() + industryContext.slice(1);
  const desktopActions = [
    {
      id: 'language',
      hideLabelOnXl: true,
      label: appLanguage === 'es' ? 'Español' : 'English',
      description: appLanguage === 'es' ? 'Cambiar idioma a English' : 'Switch language to Español',
      icon: Globe,
      variant: 'neutral',
      onSelect: () => setAppLanguage((language) => (language === 'es' ? 'en' : 'es')),
    },
    {
      id: 'theme',
      label: colorTheme === 'light' ? (appLanguage === 'es' ? 'Tema oscuro' : 'Dark theme') : (appLanguage === 'es' ? 'Tema claro' : 'Light theme'),
      shortLabel: colorTheme === 'light' ? (appLanguage === 'es' ? 'Oscuro' : 'Dark') : (appLanguage === 'es' ? 'Claro' : 'Light'),
      description: appLanguage === 'es' ? 'Alternar entre tema claro y oscuro' : 'Switch between light and dark theme',
      icon: colorTheme === 'light' ? Moon : Sun,
      variant: 'neutral',
      hideLabelOnXl: true,
      onSelect: toggleColorTheme,
    },
    {
      id: 'contrast',
      hideLabelOnXl: true,
      label: appLanguage === 'es' ? 'Alto Contraste' : 'High Contrast',
      shortLabel: appLanguage === 'es' ? 'Contraste' : 'Contrast',
      description: highContrast ? 'Volver al tema normal' : 'Aumentar legibilidad visual',
      icon: Eye,
      variant: highContrast ? 'active' : 'neutral',
      active: highContrast,
      onSelect: () => setHighContrast((value) => !value),
    },
    {
      id: 'dictionary',
      label: appLanguage === 'es' ? 'Glosario' : 'Glossary',
      description: 'Vocabulario LSBO entrenado',
      icon: BookOpen,
      variant: showDictionary ? 'active' : 'info',
      active: showDictionary,
      onSelect: () => setShowDictionary((value) => !value),
    },
    {
      id: 'settings',
      label: 'Ajustes',
      description: 'Preferencias del sistema',
      icon: Settings,
      variant: 'neutral',
      onSelect: () => setShowSettings(true),
    },
    {
      id: 'context',
      label: contextLabel,
      description: 'Cambiar contexto de atención',
      icon: Building2,
      variant: 'neutral',
      onSelect: cycleTheme,
    },
    {
      id: 'kiosk',
      hideLabelOnXl: true,
      label: appLanguage === 'es' ? 'Kiosco' : 'Kiosk',
      description: 'Modo pantalla completa',
      icon: MonitorSmartphone,
      variant: 'purple',
      onSelect: toggleKioskMode,
    },
    {
      id: 'dashboard',
      label: appLanguage === 'es' ? 'Estadísticas' : 'Dashboard',
      description: 'Métricas de sesión y modelo',
      icon: LayoutDashboard,
      variant: 'primary',
      badge: dashboardBadge,
      onSelect: showDashboardPanel,
    },
    {
      id: 'profile',
      label: operator || 'Perfil',
      description: 'Perfil del operador',
      icon: UserCircle,
      variant: 'neutral',
      hideLabelOnXl: true,
      onSelect: () => setShowProfile(true),
    },
  ];
  const drawerSections = [
    {
      id: 'workflow',
      title: 'Flujo de trabajo',
      items: workflowItems.map((item) => ({
        ...item,
        description: item.helper,
        active: activeWorkflow === item.id,
        variant: activeWorkflow === item.id ? 'active' : 'neutral',
        onSelect: () => setActiveWorkflow(item.id),
      })),
    },
    {
      id: 'tools',
      title: 'Herramientas',
      items: [
        ...desktopActions,
        {
          id: 'technical',
          label: showTechnicalMode ? 'Ocultar modo técnico' : 'Modo técnico',
          description: 'Checklist, telemetría y pasos de entrenamiento',
          icon: Settings,
          variant: showTechnicalMode ? 'active' : 'neutral',
          active: showTechnicalMode,
          onSelect: () => setShowTechnicalMode((value) => !value),
        },
        {
          id: 'demo',
          label: 'Modo Demo',
          description: 'Agregar un ejemplo de etiquetas reconocidas al chat',
          icon: PlayCircle,
          variant: 'info',
          onSelect: addDemoTranslation,
        },
      ],
    },
  ];

  return (
    <AppShell
      theme={colorTheme}
      getThemeBackground={getThemeBackground}
      kioskMode={kioskMode}
      textContrastClass={textContrastClass}
      industryContext={industryContext}
      highContrast={highContrast}
    >
      {/* PANTALLA DE AHORRO DE ENERGÍA */}
      <AnimatePresence>
        {isIdle && (
          <motion.div 
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] bg-black/95 backdrop-blur-xl flex flex-col items-center justify-center pointer-events-none"
          >
             <Moon className="w-24 h-24 text-slate-700 animate-pulse mb-8" />
             <h1 className="text-4xl md:text-5xl font-black text-slate-300 tracking-tight text-center">{appLanguage === 'es' ? 'Modo Suspensión' : 'Sleep Mode'}</h1>
             <p className="text-slate-500 mt-4 text-lg md:text-xl flex items-center gap-3">
               <Hand className="w-6 h-6 text-sky-500 animate-bounce" /> 
               {appLanguage === 'es' ? 'Haz una seña a la cámara para despertar' : 'Sign to the camera to wake up'}
             </p>
          </motion.div>
        )}
      </AnimatePresence>

      {kioskMode && (
        <button onClick={toggleKioskMode} className="absolute top-4 right-4 z-50 p-2 bg-slate-900/80 hover:bg-rose-600/90 text-slate-400 hover:text-white rounded-full border border-slate-700 transition-all shadow-2xl backdrop-blur-sm group btn-glass">
          <XCircle className="w-8 h-8 group-hover:scale-110 transition-transform" />
        </button>
      )}

      {!kioskMode && (
        <ResponsiveHeader
          apiStatus={apiStatus}
          appLanguage={appLanguage}
          desktopActions={desktopActions}
          drawerSections={drawerSections}
          headerContrastClass={headerContrastClass}
          mobileMenuOpen={mobileMenuOpen}
          onCloseMenu={closeResponsiveMenu}
          onOpenMenu={openResponsiveMenu}
        />
      )}

      {!kioskMode && !apiStatus && (
        <div className="api-offline-banner" role="status" aria-live="polite">
          Servidor desconectado — reconectando...
        </div>
      )}

      {!kioskMode && <InstallPrompt appLanguage={appLanguage} />}

      {showTechnicalMode && !kioskMode && (
        <section className="z-20 flex-none border-b border-white/10 bg-slate-950/72 px-4 sm:px-6 py-3">
          <div className="flex flex-col xl:flex-row gap-3 xl:items-center xl:justify-between">
            <div className="grid grid-cols-2 sm:grid-cols-4 xl:flex gap-2">
              {[
                { label: 'API', value: apiStatus ? 'Conectada' : 'Offline', ok: apiStatus, icon: apiStatus ? Wifi : WifiOff },
                { label: 'Modelo', value: modelStatus?.ready ? 'Listo' : 'Pendiente', ok: modelStatus?.ready, icon: ShieldCheck },
                { label: 'Dataset', value: `${modelStatus?.dataset_samples ?? 0} muestras`, ok: Boolean(modelStatus?.dataset_exists), icon: Database },
                { label: 'Cámara', value: cameraTelemetry.active ? `${cameraTelemetry.hands} mano(s)` : 'Apagada', ok: cameraTelemetry.active, icon: Camera },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.label} className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold ${item.ok ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-200' : 'border-amber-500/25 bg-amber-500/10 text-amber-200'}`}>
                    <Icon className="w-4 h-4 flex-none" />
                    <span className="text-slate-400">{item.label}</span>
                    <span className="text-white">{item.value}</span>
                  </div>
                );
              })}
            </div>

            <div className="flex gap-2 overflow-x-auto" style={{ scrollbarWidth: 'none' }}>
              {workflowItems.map((item) => {
                const Icon = item.icon;
                const active = activeWorkflow === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => setActiveWorkflow(item.id)}
                    className={`min-w-[128px] rounded-xl border px-3 py-2 text-left transition-colors ${active ? 'border-sky-400 bg-sky-500 text-slate-950' : 'border-slate-700 bg-slate-900/80 text-slate-300 hover:border-sky-500/50'}`}
                    title={`${item.label}: ${item.helper}`}
                  >
                    <span className="flex items-center gap-2 text-sm font-black">
                      <Icon className="w-4 h-4" /> {item.label}
                    </span>
                    <span className={`text-[11px] font-semibold ${active ? 'text-slate-800' : 'text-slate-500'}`}>{item.helper}</span>
                  </button>
                );
              })}
            </div>
          </div>
          {(!apiStatus || !modelStatus?.ready || !cameraTelemetry.active) && (
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-5 gap-2">
              {[
                ['Conecta backend', apiStatus],
                ['Activa cámara', cameraTelemetry.active],
                ['Captura 2+ señas', (modelStatus?.dataset_classes || 0) >= 2],
                ['Entrena modelo', modelStatus?.ready],
                ['Inicia reconocimiento', activeWorkflow === 'translate' && cameraTelemetry.mode === 'PREDICTING'],
              ].map(([label, ok], index) => (
                <div key={label} className={`rounded-lg border px-3 py-2 text-xs font-bold ${ok ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-200' : 'border-slate-700 bg-slate-900/70 text-slate-400'}`}>
                  {index + 1}. {label}
                </div>
              ))}
            </div>
          )}
        </section>
      )}      <WorkflowSidebar
        appLanguage={appLanguage}
        highContrast={highContrast}
        kioskMode={kioskMode}
        onLanguageToggle={() => setAppLanguage((language) => (language === 'es' ? 'en' : 'es'))}
        onContrastToggle={() => setHighContrast((value) => !value)}
        onKioskToggle={toggleKioskMode}
        onTechnicalToggle={() => setShowTechnicalMode((value) => !value)}
        showTechnicalMode={showTechnicalMode}
        workflowItems={workflowItems}
        activeWorkflow={activeWorkflow}
        onWorkflowChange={setActiveWorkflow}
      />{!kioskMode && (
        <button
          type="button"
          className="chat-drawer-toggle"
          onClick={() => setChatDrawerOpen(true)}
          aria-label="Abrir Chat IA"
        >
          <MessageSquare className="h-5 w-5" />
          <span>Chat IA</span>
        </button>
      )}

      <main className={`app-main flex-1 min-h-0 relative z-10 transition-all duration-300 pointer-events-none ${!kioskMode ? 'app-main-with-nav' : ''} ${isEmergency ? 'border-8 border-rose-600 bg-rose-950 shadow-[inset_0_0_150px_rgba(225,29,72,0.4)] animate-pulse' : ''}`}>
        {isEmergency && (
          <div className="pointer-events-auto absolute left-1/2 top-5 z-40 flex -translate-x-1/2 flex-col items-center gap-2 rounded-2xl border border-rose-300/40 bg-rose-950/90 p-4 text-center shadow-2xl backdrop-blur-xl sm:flex-row">
            <Bell className="h-6 w-6 text-rose-200" />
            <div>
              <p className="text-sm font-black uppercase tracking-wide text-white">Posible seña de alerta; verifica el mensaje</p>
              <p className="text-xs text-rose-100/80">La alerta se basa en etiquetas del clasificador y no confirma una emergencia.</p>
            </div>
            <a href="tel:110" className="rounded-xl bg-white px-4 py-2 text-sm font-black text-rose-700">Llamar 110</a>
            <a href="https://wa.me/?text=Persona%20sorda%20necesita%20ayuda%20en%20mi%20ubicacion" target="_blank" rel="noreferrer" className="rounded-xl border border-white/20 px-4 py-2 text-sm font-black text-white">WhatsApp</a>
          </div>
        )}        <MainWorkspace
          activeWorkflow={activeWorkflow}
          apiStatus={apiStatus}
          appLanguage={appLanguage}
          appSettings={appSettings}
          cameraTelemetry={cameraTelemetry}
          chatLog={chatLog}
          focusMode={focusMode}
          industryContext={industryContext}
          isLocked={isLocked}
          isMuted={isMuted}
          kioskMode={kioskMode}
          modelStatus={modelStatus}
          onActivity={resetIdleTimer}
          onSignDetected={handleSignDetected}
          onTelemetry={setCameraTelemetry}
          onWorkflowChange={setActiveWorkflow}
          scriptsLoaded={scriptsLoaded}
          scriptsError={scriptsError}
          onRetryMediaPipe={retryMediaPipe}
          setChatLog={setChatLog}
          setFocusMode={setFocusMode}
          setIsLocked={setIsLocked}
          setIsMuted={setIsMuted}
          showTechnicalMode={showTechnicalMode}
          triggerTriageNLP={triggerTriageNLP}
        /></main>

      <AnimatePresence>
        {chatDrawerOpen && !kioskMode && (
          <motion.div className="chat-drawer-layer" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <button aria-label="Cerrar Chat IA" className="chat-drawer-backdrop" onClick={() => setChatDrawerOpen(false)} />
            <motion.aside
              className="chat-drawer-panel"
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 260 }}
            >
              <div className="drawer-tabs" role="tablist" aria-label={appLanguage === 'en' ? 'Assistant panels' : 'Paneles del asistente'}>
                {[['chat', appLanguage === 'en' ? 'Chat' : 'Chat IA'], ['avatar', appLanguage === 'en' ? 'Interpreter' : 'Intérprete']].map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    id={`drawer-tab-${id}`}
                    aria-selected={drawerTab === id}
                    aria-controls={`drawer-panel-${id}`}
                    onClick={() => setDrawerTab(id)}
                    className={`drawer-tab ${drawerTab === id ? 'drawer-tab-active' : ''}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div id="drawer-panel-chat" role="tabpanel" aria-labelledby="drawer-tab-chat" className={drawerTab === 'chat' ? 'min-h-0 flex-1' : 'hidden'}>
              <Suspense fallback={<div className="flex h-full items-center justify-center text-sm font-semibold text-slate-300" role="status">Cargando chat…</div>}>
              <ChatPanel
                apiStatus={apiStatus}
                chatLog={chatLog}
                setChatLog={setChatLog}
                isMuted={isMuted}
                setIsMuted={setIsMuted}
                focusMode={false}
                setFocusMode={setFocusMode}
                kioskMode={kioskMode}
                industryContext={industryContext}
                appLanguage={appLanguage}
                triggerTriageNLP={triggerTriageNLP}
                settings={appSettings}
                isDrawer
                onClose={() => setChatDrawerOpen(false)}
              />
              </Suspense>
              </div>
              <div id="drawer-panel-avatar" role="tabpanel" aria-labelledby="drawer-tab-avatar" className={drawerTab === 'avatar' && !isDesktopLayout ? 'min-h-0 flex-1 overflow-y-auto' : 'hidden'}>
                {!isDesktopLayout && (
                  <Suspense fallback={null}>
                    <AvatarPanel appLanguage={appLanguage} compact />
                  </Suspense>
                )}
              </div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      <Suspense fallback={<div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 text-sm font-bold text-slate-200 backdrop-blur-xl">Cargando modulo...</div>}>
        {showDashboard && <DashboardPanel onClose={() => setShowDashboard(false)} />}
        {showDictionary && <DictionaryPanel onClose={() => setShowDictionary(false)} onCaptureSign={() => { setActiveWorkflow('capture'); setShowDictionary(false); }} />}
        {showSettings && (
          <SettingsPanel
            settings={appSettings}
            onChange={handleSettingsChange}
            onClose={() => setShowSettings(false)}
            onAction={handleSettingsAction}
          />
        )}
        {showProfile && (
          <ProfilePanel
            operator={operator}
            sessionStartedAt={sessionStartedAt}
            stats={sessionStats}
            onClose={() => setShowProfile(false)}
            onLogout={handleLogout}
          />
        )}
      </Suspense>
      {showOnboarding && <GuidedTour onDone={() => setShowOnboarding(false)} />}
      <Toaster richColors closeButton position="top-center" theme={colorTheme} offset="80px" style={{ zIndex: 99999 }} />
    </AppShell>
  );
};

export default App;




