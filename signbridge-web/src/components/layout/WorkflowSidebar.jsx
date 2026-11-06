import { Eye, Globe, MonitorSmartphone, Settings } from 'lucide-react';

const WorkflowSidebar = ({
  appLanguage,
  highContrast,
  kioskMode,
  onLanguageToggle,
  onContrastToggle,
  onKioskToggle,
  onTechnicalToggle,
  showTechnicalMode,
  workflowItems,
  activeWorkflow,
  onWorkflowChange,
}) => {
  if (kioskMode) return null;

  return (
    <>
      <aside className="workflow-sidebar" aria-label={appLanguage === 'en' ? 'Main workspace' : 'Navegación del espacio de trabajo'}>
        {workflowItems.map((item) => {
          const Icon = item.icon;
          const active = activeWorkflow === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onWorkflowChange(item.id)}
              aria-pressed={active}
              className={`workflow-nav-item ${active ? 'workflow-nav-item-active' : ''}`}
              title={`${item.label}: ${item.helper}`}
            >
              <Icon className="workflow-nav-icon" />
              <span className="workflow-nav-label">{item.label}</span>
            </button>
          );
        })}
        <div className="workflow-sidebar-tools">
          <button onClick={onTechnicalToggle} title="Modo técnico" aria-label="Modo técnico" aria-pressed={showTechnicalMode} className={`workflow-tool-button control-button ${showTechnicalMode ? 'text-sky-300 border-sky-500/50' : 'text-slate-300'}`}>
            <Settings className="w-4 h-4" />
          </button>
          <button onClick={onLanguageToggle} title="Cambiar idioma" aria-label="Cambiar idioma" className="workflow-tool-button control-button text-slate-300">
            <Globe className="w-4 h-4" />
          </button>
          <button onClick={onContrastToggle} title="Alto contraste" aria-label="Alto contraste" aria-pressed={highContrast} className={`workflow-tool-button control-button ${highContrast ? 'text-yellow-300' : 'text-slate-300'}`}>
            <Eye className="w-4 h-4" />
          </button>
          <button onClick={onKioskToggle} title="Modo kiosco" aria-label="Modo kiosco" className="workflow-tool-button control-button text-slate-300">
            <MonitorSmartphone className="w-4 h-4" />
          </button>
        </div>
      </aside>

      <nav className="workflow-bottom-nav" aria-label={appLanguage === 'en' ? 'Main navigation' : 'Navegación principal'}>
        {workflowItems.map((item) => {
          const Icon = item.icon;
          const active = activeWorkflow === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onWorkflowChange(item.id)}
              aria-pressed={active}
              className={`workflow-bottom-item ${active ? 'workflow-bottom-item-active' : ''}`}
              title={`${item.label}: ${item.helper}`}
            >
              <Icon className="h-5 w-5" />
              <span>{appLanguage === 'en' ? item.label : item.label}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
};

export default WorkflowSidebar;

