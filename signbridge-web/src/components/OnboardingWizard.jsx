import { useState } from 'react';
import { Camera, CheckCircle2, Hand, MessageSquare, Sparkles, X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';

const STEPS = [
  {
    title: 'Bienvenido a SignBridge AI',
    icon: Hand,
    tone: 'text-sky-300',
    description: 'El sistema traduce Lengua de Señas Boliviana en tiempo real desde la cámara local.',
    action: 'Comenzar tour',
  },
  {
    title: 'Paso 1: Activa la cámara',
    icon: Camera,
    tone: 'text-emerald-300',
    description: 'Pulsa Encender y coloca tu mano a 30-50 cm de la cámara, con buena iluminación.',
  },
  {
    title: 'Paso 2: Realiza una seña',
    icon: Sparkles,
    tone: 'text-amber-300',
    description: 'Haz una seña entrenada. El sistema estabiliza varias predicciones antes de confirmarla.',
  },
  {
    title: 'Paso 3: Lee la traducción',
    icon: MessageSquare,
    tone: 'text-purple-300',
    description: 'La frase aparece en el chat y la IA la convierte a español natural para el operador.',
  },
  {
    title: 'Listo para usar',
    icon: CheckCircle2,
    tone: 'text-emerald-300',
    description: 'Explora los modos Traducir, Capturar, Entrenar, Academia y Glosario LSBO.',
    action: 'Ir a la consola',
  },
];

const OnboardingWizard = ({ onDone }) => {
  const [step, setStep] = useState(0);
  const current = STEPS[step];
  const Icon = current.icon;
  const progress = ((step + 1) / STEPS.length) * 100;

  const finish = () => {
    localStorage.setItem('signbridge_onboarding_done', 'true');
    onDone();
  };

  const next = () => {
    if (step === STEPS.length - 1) finish();
    else setStep((value) => value + 1);
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xl">
      <motion.section
        initial={{ opacity: 0, y: 18, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        className="panel-surface w-full max-w-xl rounded-2xl overflow-hidden"
        role="dialog"
        aria-modal="true"
        aria-labelledby="onboarding-title"
      >
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-800">
            <motion.div className="h-full rounded-full bg-sky-400" animate={{ width: `${progress}%` }} />
          </div>
          <button aria-label="Omitir tour" onClick={finish} className="ml-4 icon-button control-button text-slate-300">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-7 text-center">
          <AnimatePresence mode="wait">
            <motion.div
              key={current.title}
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -24 }}
              transition={{ duration: 0.2 }}
              className="flex flex-col items-center"
            >
              <div className="mb-5 flex h-24 w-24 items-center justify-center rounded-2xl border border-white/10 bg-slate-950/70">
                <Icon className={`h-12 w-12 ${current.tone}`} />
              </div>
              <h2 id="onboarding-title" className="text-2xl font-black text-white">{current.title}</h2>
              <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-400">{current.description}</p>
            </motion.div>
          </AnimatePresence>

          <div className="mt-8 flex items-center justify-between gap-3">
            <button
              onClick={() => setStep((value) => Math.max(0, value - 1))}
              disabled={step === 0}
              className="rounded-xl border border-white/10 px-4 py-3 text-sm font-bold text-slate-300 disabled:opacity-30"
            >
              Atrás
            </button>
            <div className="flex gap-1.5">
              {STEPS.map((item, index) => (
                <span key={item.title} className={`h-2 w-2 rounded-full ${index === step ? 'bg-sky-400' : 'bg-slate-700'}`} />
              ))}
            </div>
            <button onClick={next} className="rounded-xl bg-sky-500 px-4 py-3 text-sm font-black text-slate-950">
              {current.action || 'Continuar'}
            </button>
          </div>
        </div>
      </motion.section>
    </div>
  );
};

export default OnboardingWizard;
