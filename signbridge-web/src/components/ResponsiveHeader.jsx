import { forwardRef, useEffect, useRef } from 'react';
import BrandMark from './BrandMark';
import Tip from '../ui/Tip';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronRight, Menu, ShieldCheck, Wifi, WifiOff, X } from 'lucide-react';

const variantClasses = {
  neutral: 'border-slate-700/70 bg-slate-900/72 text-slate-200 hover:border-sky-400/50 hover:bg-slate-800/90',
  info: 'border-sky-500/30 bg-sky-500/10 text-sky-200 hover:border-sky-300/60 hover:bg-sky-500/15',
  purple: 'border-purple-400/30 bg-purple-500/10 text-purple-200 hover:border-purple-300/60 hover:bg-purple-500/15',
  primary: 'border-sky-400/70 bg-sky-500 text-slate-950 shadow-[0_16px_34px_rgba(14,165,233,0.26)] hover:bg-sky-400',
  active: 'border-sky-300/70 bg-sky-500/16 text-sky-100',
};

const getVariantClass = (variant = 'neutral', active = false) => {
  if (active) return variantClasses.active;
  return variantClasses[variant] || variantClasses.neutral;
};

const StatusChip = ({ apiStatus }) => (
  <div
    className={`inline-flex h-10 shrink-0 items-center gap-2 rounded-full border px-2.5 text-xs font-black sm:px-3 ${
      apiStatus
        ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200'
        : 'border-rose-400/30 bg-rose-500/10 text-rose-200'
    }`}
    title={apiStatus ? 'API conectada' : 'API offline'}
  >
    {apiStatus ? <Wifi className="h-4 w-4" /> : <WifiOff className="h-4 w-4" />}
    <span className="hidden sm:inline">{apiStatus ? 'API conectada' : 'API offline'}</span>
    <span className="sm:hidden">API</span>
  </div>
);

const DesktopActionButton = forwardRef(({ item, ...triggerProps }, ref) => {
  const Icon = item.icon;
  const badge = item.badge;

  return (
    <button
      {...triggerProps}
      ref={ref}
      type="button"
      onClick={item.onSelect}
      data-header-action={item.id}
      data-active={item.active ? 'true' : 'false'}
      aria-label={item.label}
      className={`header-action-button relative inline-flex h-11 max-w-[148px] shrink-0 touch-manipulation items-center justify-center gap-2 overflow-hidden rounded-xl border px-2.5 text-[13px] font-bold transition-all duration-200 2xl:max-w-[178px] 2xl:px-3 2xl:text-sm ${getVariantClass(item.variant, item.active)}`}
    >
      {Icon && <Icon className="h-4 w-4 shrink-0" />}
      <span className={`${item.hideLabelOnXl ? 'hidden 2xl:inline' : 'inline'} min-w-0 truncate`}>
        {item.shortLabel || item.label}
      </span>
      {badge ? (
        <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-black text-white">
          {badge}
        </span>
      ) : null}
    </button>
  );
});
DesktopActionButton.displayName = 'DesktopActionButton';

const DrawerItem = ({ item, onClose }) => {
  const Icon = item.icon;
  const badge = item.badge;

  const handleSelect = () => {
    item.onSelect?.();
    onClose();
  };

  return (
    <button
      type="button"
      onClick={handleSelect}
      className={`group flex min-h-[52px] w-full touch-manipulation items-center gap-3 rounded-2xl border px-3.5 py-3 text-left transition-all duration-200 ${getVariantClass(item.variant, item.active)}`}
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04]">
        {Icon && <Icon className="h-5 w-5" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-black">{item.label}</span>
        {item.description ? (
          <span className="mt-0.5 block truncate text-xs font-semibold text-slate-400">{item.description}</span>
        ) : null}
      </span>
      {badge ? (
        <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-rose-600 px-1.5 text-[11px] font-black text-white">
          {badge}
        </span>
      ) : (
        <ChevronRight className="h-4 w-4 shrink-0 text-slate-500 transition-transform group-hover:translate-x-0.5" />
      )}
    </button>
  );
};

const ResponsiveHeader = ({
  apiStatus,
  appLanguage,
  desktopActions,
  drawerSections,
  headerContrastClass,
  mobileMenuOpen,
  onCloseMenu,
  onOpenMenu,
}) => {
  const closeButtonRef = useRef(null);

  useEffect(() => {
    if (!mobileMenuOpen) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') onCloseMenu();
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    window.setTimeout(() => closeButtonRef.current?.focus(), 80);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [mobileMenuOpen, onCloseMenu]);

  return (
    <>
      <header className={`topbar ${headerContrastClass} relative z-40 flex-none overflow-hidden px-3 py-2.5 sm:px-4 xl:px-5`}>
        <div className="flex min-h-[52px] w-full min-w-0 items-center gap-3">
          <div className="flex min-w-0 shrink-0 items-center gap-3">
            <div className="brand-mark flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-slate-950 sm:h-11 sm:w-11">
              <BrandMark className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-lg font-extrabold tracking-tight text-white sm:text-2xl">SignBridge AI</h1>
              <span className="hidden text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-500 2xl:block">
                Traducción LSBO asistida
              </span>
            </div>
          </div>

          <div className="ml-auto flex min-w-0 items-center justify-end gap-2">
            <StatusChip apiStatus={apiStatus} />

            <div className="hidden h-10 shrink-0 items-center gap-2 rounded-full border border-slate-700/70 bg-slate-900/64 px-3 text-xs font-black text-slate-300 lg:inline-flex">
              <ShieldCheck className="h-4 w-4 text-sky-300" />
              <span className="hidden 2xl:inline">Operación local</span>
              <span className="2xl:hidden">Local</span>
            </div>

            <nav className="topbar-actions hidden min-w-0 items-center justify-end gap-1 xl:flex" aria-label="Acciones principales">
              {desktopActions.map((item) => (
                <Tip key={item.id} label={item.description || item.label} side="bottom">
                  <DesktopActionButton item={item} />
                </Tip>
              ))}
            </nav>

            <button
              type="button"
              aria-label={appLanguage === 'es' ? 'Abrir menú responsive' : 'Open responsive menu'}
              aria-expanded={mobileMenuOpen}
              aria-controls="responsive-header-drawer"
              onClick={onOpenMenu}
              className="control-button icon-button inline-flex h-11 w-11 shrink-0 touch-manipulation items-center justify-center rounded-xl text-slate-100 xl:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
          </div>
        </div>
      </header>

      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            className="fixed inset-0 z-[90] xl:hidden"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <button
              type="button"
              aria-label={appLanguage === 'es' ? 'Cerrar menú responsive' : 'Close responsive menu'}
              className="absolute inset-0 bg-slate-950/72 backdrop-blur-md"
              onClick={onCloseMenu}
            />

            <motion.aside
              id="responsive-header-drawer"
              role="dialog"
              aria-modal="true"
              aria-label={appLanguage === 'es' ? 'Menú responsive de SignBridge' : 'SignBridge responsive menu'}
              className="absolute right-0 top-0 flex h-full w-[min(392px,100vw)] flex-col overflow-hidden border-l border-slate-700/70 bg-slate-950/96 shadow-2xl"
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 30, stiffness: 270 }}
            >
              <div className="border-b border-white/10 px-4 py-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="brand-mark flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-slate-950">
                      <BrandMark className="h-6 w-6" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-base font-black text-white">SignBridge AI</p>
                      <p className="truncate text-xs font-semibold text-slate-500">Panel de navegación</p>
                    </div>
                  </div>
                  <button
                    ref={closeButtonRef}
                    type="button"
                    aria-label={appLanguage === 'es' ? 'Cerrar menú' : 'Close menu'}
                    onClick={onCloseMenu}
                    className="control-button icon-button flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-200"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2">
                  <StatusChip apiStatus={apiStatus} />
                  <div className="inline-flex h-10 items-center justify-center gap-2 rounded-full border border-slate-700/70 bg-slate-900/72 px-3 text-xs font-black text-slate-300">
                    <ShieldCheck className="h-4 w-4 text-sky-300" />
                    Local
                  </div>
                </div>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
                {drawerSections.map((section) => (
                  <section key={section.id} className="mb-5 last:mb-0">
                    <h2 className="mb-2 px-1 text-[11px] font-black uppercase tracking-[0.18em] text-slate-500">
                      {section.title}
                    </h2>
                    <div className="grid gap-2">
                      {section.items.map((item) => (
                        <DrawerItem key={item.id} item={item} onClose={onCloseMenu} />
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};

export default ResponsiveHeader;
