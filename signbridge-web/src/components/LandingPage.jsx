import { ArrowRight, BarChart3, Building2, CheckCircle2, GraduationCap, Hand, Lock, Mail, PlayCircle, ShieldCheck } from 'lucide-react';
import { motion } from 'framer-motion';

const features = [
  { icon: Hand, title: 'Reconocimiento LSBO', text: 'Inferencia local en tiempo real para señas entrenadas.' },
  { icon: Lock, title: 'Privacidad local', text: 'La cámara y el modelo trabajan en la institución.' },
  { icon: GraduationCap, title: 'Academia guiada', text: 'Práctica gamificada para estudiantes y operadores.' },
  { icon: BarChart3, title: 'Métricas vivas', text: 'Dashboard de precisión, actividad y dataset.' },
];

const sectors = ['Salud', 'Educación', 'Sector público', 'Seguridad'];

const LandingPage = ({ onStart }) => (
  <main className="min-h-screen bg-slate-950 text-white">
    <section className="relative min-h-screen overflow-hidden">
      <div className="absolute inset-0 subtle-grid opacity-40" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_70%_20%,rgba(14,165,233,0.22),transparent_34%),radial-gradient(circle_at_25%_75%,rgba(16,185,129,0.18),transparent_30%)]" />
      <div className="relative z-10 mx-auto flex min-h-screen max-w-7xl flex-col px-5 py-6">
        <nav className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="brand-mark flex h-11 w-11 items-center justify-center rounded-2xl text-slate-950">
              <Hand className="h-5 w-5" />
            </div>
            <span className="text-lg font-black tracking-tight">SignBridge AI</span>
          </div>
          <button onClick={onStart} className="rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-sm font-black text-sky-100">
            Abrir consola
          </button>
        </nav>

        <div className="grid flex-1 items-center gap-10 py-10 lg:grid-cols-[0.95fr_1.05fr]">
          <div>
            <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-sky-500/25 bg-sky-500/10 px-3 py-1.5 text-xs font-black uppercase tracking-wide text-sky-200">
              <ShieldCheck className="h-4 w-4" /> Demo comercial LSBO
            </p>
            <h1 className="max-w-3xl text-5xl font-black leading-tight tracking-tight md:text-7xl">
              Rompe la barrera del silencio
            </h1>
            <p className="mt-5 max-w-2xl text-lg leading-relaxed text-slate-300">
              SignBridge AI convierte señas bolivianas entrenadas en texto claro para atención institucional en hospitales, bancos, aulas y puntos de servicio.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <button onClick={onStart} className="inline-flex items-center justify-center gap-2 rounded-2xl bg-sky-500 px-6 py-4 font-black text-slate-950 shadow-[0_18px_38px_rgba(14,165,233,0.28)]">
                Probar demo gratis <ArrowRight className="h-5 w-5" />
              </button>
              <a href="mailto:demo@signbridge.local" className="inline-flex items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/5 px-6 py-4 font-black text-white">
                <Mail className="h-5 w-5" /> Solicitar demo
              </a>
            </div>
          </div>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="relative overflow-hidden rounded-2xl border border-white/10 bg-slate-900/70 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <div className="flex items-center gap-2 text-sm font-black text-slate-300">
                <PlayCircle className="h-5 w-5 text-emerald-300" /> Cámara detectando señas
              </div>
              <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-black text-emerald-200">En vivo</span>
            </div>
            <div className="aspect-[16/10] bg-slate-950 p-5">
              <div className="relative h-full overflow-hidden rounded-xl border border-sky-500/25 bg-[radial-gradient(circle_at_center,rgba(14,165,233,0.16),transparent_58%)]">
                <motion.div
                  animate={{ x: ['8%', '60%', '8%'], y: ['18%', '38%', '18%'] }}
                  transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}
                  className="absolute flex h-28 w-28 items-center justify-center rounded-full border-2 border-dashed border-sky-300/60 bg-sky-500/10"
                >
                  <Hand className="h-14 w-14 text-sky-200" />
                </motion.div>
                <div className="absolute bottom-4 left-4 right-4 rounded-2xl border border-white/10 bg-black/55 p-4 backdrop-blur-md">
                  <p className="text-xs font-black uppercase tracking-wide text-sky-200">Traducción visual LSBO</p>
                  <p className="mt-1 text-3xl font-black text-white">HOLA</p>
                  <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-800">
                    <motion.div className="h-full rounded-full bg-emerald-400" animate={{ width: ['72%', '96%', '82%'] }} transition={{ duration: 2, repeat: Infinity }} />
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </div>
    </section>

    <section className="mx-auto max-w-7xl px-5 py-16">
      <div className="grid gap-4 md:grid-cols-4">
        {features.map((feature) => {
          const Icon = feature.icon;
          return (
            <article key={feature.title} className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
              <Icon className="h-7 w-7 text-sky-300" />
              <h2 className="mt-4 text-lg font-black">{feature.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-400">{feature.text}</p>
            </article>
          );
        })}
      </div>

      <div className="mt-12 grid gap-4 lg:grid-cols-[0.8fr_1.2fr]">
        <div className="rounded-2xl border border-white/10 bg-slate-900/60 p-6">
          <h2 className="text-2xl font-black">Cómo funciona</h2>
          {['Abre SignBridge', 'Realiza la seña', 'Lee la traducción'].map((step, index) => (
            <div key={step} className="mt-5 flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500 font-black text-slate-950">{index + 1}</span>
              <span className="font-bold text-slate-200">{step}</span>
            </div>
          ))}
        </div>
        <div className="rounded-2xl border border-white/10 bg-slate-900/60 p-6">
          <h2 className="text-2xl font-black">Sectores</h2>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {sectors.map((sector) => (
              <div key={sector} className="flex items-center gap-3 rounded-xl border border-white/10 bg-black/20 p-4">
                <Building2 className="h-5 w-5 text-emerald-300" />
                <span className="font-bold text-slate-200">{sector}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-12 grid gap-4 sm:grid-cols-3">
        {['95%+ precisión demo', '21 puntos por mano', '430M personas con pérdida auditiva'].map((metric) => (
          <div key={metric} className="rounded-2xl border border-emerald-500/20 bg-emerald-500/10 p-5">
            <CheckCircle2 className="h-6 w-6 text-emerald-300" />
            <p className="mt-3 text-xl font-black">{metric}</p>
          </div>
        ))}
      </div>
    </section>
  </main>
);

export default LandingPage;
