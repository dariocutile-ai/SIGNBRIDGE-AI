import NetworkBackground from '../visual/NetworkBackground';

const AppShell = ({ children, getThemeBackground, kioskMode, textContrastClass, industryContext, highContrast }) => (
  <div className={`app-shell h-screen max-h-screen w-full max-w-full flex flex-col font-sans overflow-hidden transition-colors duration-1000 relative ${kioskMode ? 'bg-black' : getThemeBackground()} ${textContrastClass}`}>
    {!kioskMode && <NetworkBackground context={industryContext} highContrast={highContrast} />}
    {children}
  </div>
);

export default AppShell;

