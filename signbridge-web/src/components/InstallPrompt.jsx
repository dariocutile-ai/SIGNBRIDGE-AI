import { useEffect, useMemo, useState } from 'react';
import { Download, Share, X } from 'lucide-react';

const isStandaloneDisplay = () => (
  window.matchMedia?.('(display-mode: standalone)').matches ||
  window.navigator.standalone === true
);

const isIosDevice = () => /iphone|ipad|ipod/i.test(window.navigator.userAgent || '');

const InstallPrompt = ({ appLanguage = 'es' }) => {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [isInstalled, setIsInstalled] = useState(() => isStandaloneDisplay());
  const [dismissed, setDismissed] = useState(() => localStorage.getItem('signbridge_install_dismissed') === 'true');

  const isIos = useMemo(() => isIosDevice(), []);

  useEffect(() => {
    const handleBeforeInstallPrompt = (event) => {
      event.preventDefault();
      setDeferredPrompt(event);
      setDismissed(false);
    };

    const handleInstalled = () => {
      setDeferredPrompt(null);
      setIsInstalled(true);
      localStorage.setItem('signbridge_install_dismissed', 'true');
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const result = await deferredPrompt.userChoice;
    if (result?.outcome === 'accepted') {
      setIsInstalled(true);
      localStorage.setItem('signbridge_install_dismissed', 'true');
    }
    setDeferredPrompt(null);
  };

  const handleDismiss = () => {
    setDismissed(true);
    localStorage.setItem('signbridge_install_dismissed', 'true');
  };

  if (isInstalled || dismissed) return null;
  if (!deferredPrompt && !isIos) return null;

  return (
    <div className="install-prompt-card" role="status" aria-live="polite">
      <div className="install-prompt-icon">
        {isIos && !deferredPrompt ? <Share className="h-4 w-4" /> : <Download className="h-4 w-4" />}
      </div>
      <div className="min-w-0 flex-1">
        {deferredPrompt ? (
          <button type="button" onClick={handleInstall} className="install-prompt-action">
            {appLanguage === 'en' ? 'Install SignBridge' : 'Instalar SignBridge'}
          </button>
        ) : (
          <p className="install-prompt-ios">
            {appLanguage === 'en'
              ? 'Tap Share → Add to Home Screen'
              : 'Toca Compartir → Agregar a pantalla de inicio'}
          </p>
        )}
      </div>
      <button type="button" aria-label="Ocultar instalación" onClick={handleDismiss} className="install-prompt-close">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
};

export default InstallPrompt;
