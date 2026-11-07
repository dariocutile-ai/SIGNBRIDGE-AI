import * as Dialog from '@radix-ui/react-dialog';
import { useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';

/**
 * Diálogo accesible (Radix: trampa de foco, Escape, aria) con entrada animada.
 * Se controla con `open` / `onClose`; no se monta nada cuando está cerrado.
 */
const Modal = ({ open, onClose, title, description, icon: Icon, children, size = 'max-w-6xl', actions, padded = true }) => {
  const contentRef = useRef(null);
  return (
  <Dialog.Root open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
    <AnimatePresence>
      {open && (
        <Dialog.Portal forceMount>
          <Dialog.Overlay asChild forceMount>
            <motion.div className="modal-overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} />
          </Dialog.Overlay>
          <div className="modal-frame">
            {/* El foco inicial va al propio diálogo (no al primer botón): así no se abre un tooltip y Escape cierra el diálogo a la primera. */}
            <Dialog.Content asChild forceMount onOpenAutoFocus={(event) => { event.preventDefault(); contentRef.current?.focus(); }}>
              <motion.section
                ref={contentRef}
                tabIndex={-1}
                className={`modal-panel ${size}`}
                initial={{ opacity: 0, y: 18, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 12, scale: 0.98 }}
                transition={{ type: 'spring', damping: 30, stiffness: 320 }}
              >
                <header className="flex flex-none items-start justify-between gap-3 border-b border-white/10 px-5 py-4">
                  <div className="min-w-0">
                    <Dialog.Title className="flex items-center gap-2 text-xl font-black text-white">
                      {Icon && <Icon className="h-5 w-5 flex-none text-sky-400" aria-hidden="true" />}
                      <span className="truncate">{title}</span>
                    </Dialog.Title>
                    {description
                      ? <Dialog.Description className="mt-1 text-sm text-slate-400">{description}</Dialog.Description>
                      : <Dialog.Description className="sr-only">{title}</Dialog.Description>}
                  </div>
                  <div className="flex flex-none items-center gap-2">
                    {actions}
                    <Dialog.Close className="icon-button control-button text-slate-300 hover:text-white" aria-label="Cerrar">
                      <X className="h-4 w-4" aria-hidden="true" />
                    </Dialog.Close>
                  </div>
                </header>
                <div className={padded ? 'min-h-0 flex-1 overflow-y-auto p-5' : 'flex min-h-0 flex-1 flex-col overflow-hidden'}>{children}</div>
              </motion.section>
            </Dialog.Content>
          </div>
        </Dialog.Portal>
      )}
    </AnimatePresence>
  </Dialog.Root>
  );
};

export default Modal;
