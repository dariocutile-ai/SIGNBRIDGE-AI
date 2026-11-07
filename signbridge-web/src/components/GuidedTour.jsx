import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, Check, X } from 'lucide-react';
import BrandMark from './BrandMark';

export const TOUR_STORAGE_KEY = 'signbridge_onboarding_done';

// Cada paso apunta a un elemento real de la interfaz (selectores en orden de preferencia).
// Si ninguno es visible (p. ej. en móvil), el paso se muestra centrado sin resaltar nada.
const STEPS = [
  {
    id: 'welcome',
    title: 'Bienvenido a SignBridge AI',
    text: 'Te mostramos en 1 minuto dónde está cada cosa. Puedes salir cuando quieras y repetir este tutorial desde Ajustes.',
    action: 'Comenzar',
  },
  {
    id: 'camera',
    targets: ['[data-tour="camera-power"]'],
    title: 'Enciende la cámara',
    text: 'Pulsa Encender y coloca tu mano a 30–50 cm, con buena luz. El video se procesa en tu navegador: no se envía al servidor.',
  },
  {
    id: 'recognize',
    targets: ['[data-tour="recognize"]'],
    title: 'Inicia el reconocimiento',
    text: 'Con la cámara encendida, este botón empieza a leer tus señas. El sistema espera varias lecturas iguales antes de confirmar una.',
  },
  {
    id: 'interpreter',
    targets: ['[data-tour="interpreter"]'],
    title: 'El intérprete 3D responde con señas',
    text: 'Cuando la IA contesta un saludo, el avatar lo firma. También puedes pulsar un saludo para verlo. Son borradores que aún no valida una persona que firma LSBO.',
  },
  {
    id: 'chat',
    targets: ['[data-tour="chat"]', '.chat-drawer-toggle'],
    title: 'Conversa con la IA',
    text: 'Escribe, dicta o elige una sugerencia. Sin claves de IA externa, el chat funciona en modo local y privado.',
  },
  {
    id: 'modes',
    targets: ['.workflow-sidebar', '.workflow-bottom-nav'],
    title: 'Elige un modo de trabajo',
    text: 'Reconocer, Capturar señas nuevas, Entrenar el modelo, Academia para practicar y Revisión de calidad.',
  },
  {
    id: 'dashboard',
    targets: ['[data-header-action="dashboard"]'],
    title: 'Revisa cómo va todo',
    text: 'Estadísticas muestra la actividad, la salud del sistema y avisos. Puedes elegir y reordenar sus widgets.',
  },
  {
    id: 'done',
    title: 'Listo para empezar',
    text: 'Si algo no está claro, pasa el cursor por los iconos: casi todos tienen una ayuda breve.',
    action: 'Ir a la consola',
  },
];

const PAD = 8;
const CARD_W = 360;

const findTarget = (selectors = []) => {
  for (const selector of selectors) {
    const node = document.querySelector(selector);
    if (!node) continue;
    const rect = node.getBoundingClientRect();
    if (rect.width > 4 && rect.height > 4) return { node, rect };
  }
  return null;
};

const GuidedTour = ({ onDone }) => {
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState(null);
  const [viewport, setViewport] = useState({ w: window.innerWidth, h: window.innerHeight });
  const step = STEPS[index];
  const last = index === STEPS.length - 1;

  const finish = useCallback(() => {
    try { localStorage.setItem(TOUR_STORAGE_KEY, 'true'); } catch { /* sin almacenamiento */ }
    onDone();
  }, [onDone]);

  const measure = useCallback(() => {
    setViewport({ w: window.innerWidth, h: window.innerHeight });
    const found = findTarget(step.targets);
    if (!found) { setRect(null); return; }
    const { top, left, width, height } = found.rect;
    setRect((previous) => (
      previous && previous.top === top && previous.left === left && previous.width === width && previous.height === height
        ? previous
        : { top, left, width, height }
    ));
  }, [step]);

  // Lleva el elemento a la vista y lo mide; vuelve a medir si el diseño cambia.
  useLayoutEffect(() => {
    const found = findTarget(step.targets);
    // Solo se desplaza si el elemento está fuera de la pantalla (evita mover contenedores con overflow oculto).
    if (found) {
      const { top, bottom, left, right } = found.rect;
      const outside = top < 0 || left < 0 || bottom > window.innerHeight || right > window.innerWidth;
      if (outside) found.node.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    }
    measure();
  }, [step, measure]);

  useEffect(() => {
    window.addEventListener('resize', measure);
    const timer = window.setInterval(measure, 500);
    return () => { window.removeEventListener('resize', measure); window.clearInterval(timer); };
  }, [measure]);

  const next = () => (last ? finish() : setIndex((value) => value + 1));
  const back = () => setIndex((value) => Math.max(0, value - 1));

  const onKeyDown = (event) => {
    if (event.key === 'ArrowRight') { event.preventDefault(); next(); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); back(); }
  };

  const card = useMemo(() => {
    const width = Math.min(CARD_W, viewport.w - 24);
    if (!rect) {
      return { width, top: Math.max(12, viewport.h / 2 - 140), left: (viewport.w - width) / 2 };
    }
    const spaceBelow = viewport.h - (rect.top + rect.height + PAD);
    const spaceAbove = rect.top - PAD;
    const cardH = 220;
    let top;
    let left = rect.left + rect.width / 2 - width / 2;
    if (spaceBelow >= cardH + 16) top = rect.top + rect.height + PAD + 14;
    else if (spaceAbove >= cardH + 16) top = rect.top - PAD - 14 - cardH;
    else {
      // Sin espacio vertical: junto al elemento, a la izquierda o a la derecha.
      top = Math.max(12, Math.min(viewport.h - cardH - 12, rect.top));
      left = rect.left > viewport.w / 2 ? rect.left - PAD - 14 - width : rect.left + rect.width + PAD + 14;
    }
    left = Math.max(12, Math.min(viewport.w - width - 12, left));
    return { width, top: Math.max(12, top), left };
  }, [rect, viewport]);

  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) finish(); }}>
      <Dialog.Portal>
        {/* Capa transparente: bloquea clics en la interfaz mientras dura el tutorial. */}
        <Dialog.Overlay className="tour-overlay" />
        {/* Atenuación con recorte: el "agujero" es el propio elemento resaltado. */}
        <div className="tour-dim" aria-hidden="true">
          {rect ? (
            <div
              className="tour-hole"
              style={{ top: rect.top - PAD, left: rect.left - PAD, width: rect.width + PAD * 2, height: rect.height + PAD * 2 }}
            />
          ) : <div className="tour-full" />}
        </div>

        <Dialog.Content asChild onKeyDown={onKeyDown} onOpenAutoFocus={(event) => { event.preventDefault(); document.getElementById('tour-next')?.focus(); }}>
          <motion.section
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            className="tour-card"
            style={{ top: card.top, left: card.left, width: card.width }}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2 text-[11px] font-black uppercase tracking-widest text-sky-300">
                <span className="brand-mark flex h-6 w-6 items-center justify-center rounded-lg text-slate-950"><BrandMark className="h-4 w-4" /></span>
                Paso {index + 1} de {STEPS.length}
              </div>
              <Dialog.Close className="icon-chip -mr-1 -mt-1" aria-label="Omitir tutorial"><X className="h-4 w-4" aria-hidden="true" /></Dialog.Close>
            </div>

            {/* Solo el texto se vuelve a animar al cambiar de paso: el diálogo (y su foco) permanece montado. */}
            <motion.div key={step.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }}>
              <Dialog.Title className="mt-3 text-lg font-black leading-tight text-white">{step.title}</Dialog.Title>
              <Dialog.Description className="mt-2 text-sm leading-relaxed text-slate-300">{step.text}</Dialog.Description>
            </motion.div>

            <div className="mt-4 flex items-center justify-between gap-3">
              <div className="flex gap-1" aria-hidden="true">
                {STEPS.map((item, i) => <span key={item.id} className={`h-1.5 rounded-full transition-all ${i === index ? 'w-5 bg-sky-400' : 'w-1.5 bg-slate-600'}`} />)}
              </div>
              <div className="flex items-center gap-2">
                {index > 0 && (
                  <button type="button" onClick={back} className="btn-secondary !min-h-0 !flex-row px-3 py-2" aria-label="Paso anterior">
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
                <button id="tour-next" type="button" onClick={next} className="btn-primary !min-h-0 px-4 py-2 text-sm">
                  {step.action || 'Siguiente'}
                  {last ? <Check className="h-4 w-4" aria-hidden="true" /> : <ArrowRight className="h-4 w-4" aria-hidden="true" />}
                </button>
              </div>
            </div>
          </motion.section>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};

export default GuidedTour;
