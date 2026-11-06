import { ArrowRight, BarChart3, Building2, CheckCircle2, GraduationCap, Hand, Lock, ShieldCheck } from 'lucide-react';
import BrandMark from './BrandMark';

const features = [
  { icon: Hand, title: 'Reconocimiento estático', text: 'Inferencia sobre señas estáticas que estén presentes en el modelo local.' },
  { icon: Lock, title: 'Procesamiento local', text: 'La cámara se procesa en el navegador y los landmarks se envían a la API local.' },
  { icon: GraduationCap, title: 'Academia guiada', text: 'Práctica con el modo Academia y el glosario disponible.' },
  { icon: BarChart3, title: 'Métricas del sistema', text: 'Consulta actividad, distribución del dataset y evaluación documentada del modelo.' },
];

const sectors = ['Salud', 'Educación', 'Sector público', 'Seguridad'];

const LandingPage = ({ onStart }) => (
  <main className="min-h-screen bg-slate-950 text-white">
    <section className="relative min-h-screen overflow-hidden">
      <div className="absolute inset-0 subtle-grid opacity-40" aria-hidden="true" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_70%_20%,rgba(14,165,233,0.22),transparent_34%),radial-gradient(circle_at_25%_75%,rgba(16,185,129,0.18),transparent_30%)]" aria-hidden="true" />
      <div className="relative z-10 mx-auto flex min-h-screen max-w-7xl flex-col px-5 py-6">
        <nav className="flex items-center justify-between" aria-label="Navegación principal">
          <div className="flex items-center gap-3">
            <div className="brand-mark flex h-11 w-11 items-center justify-center rounded-2xl text-slate-950" aria-hidden="true">
              <BrandMark className="h-6 w-6" />
            </div>
            <span className="text-lg font-black tracking-tight">SignBridge AI</span>
          </div>
          <button type="button" onClick={onStart} className="rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-sm font-black text-sky-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300">
            Abrir consola
          </button>
        </nav>

        <div className="grid flex-1 items-center gap-10 py-10 lg:grid-cols-[0.95fr_1.05fr]">
          <div>
            <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-sky-500/25 bg-sky-500/10 px-3 py-1.5 text-xs font-black uppercase tracking-wide text-sky-200">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" /> Asistencia local con señas entrenadas
            </p>
            <h1 className="max-w-3xl text-5xl font-black leading-tight tracking-tight md:text-7xl">
              Comunicación asistida con lengua de señas
            </h1>
            <p className="mt-5 max-w-2xl text-lg leading-relaxed text-slate-300">
              SignBridge AI procesa landmarks de una o dos manos por frame y muestra predicciones de las señas estáticas disponibles en el modelo local. El reconocimiento de secuencias dinámicas requiere una evaluación adicional.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <button type="button" onClick={onStart} className="inline-flex items-center justify-center gap-2 rounded-2xl bg-sky-500 px-6 py-4 font-black text-slate-950 shadow-[0_18px_38px_rgba(14,165,233,0.28)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-200">
                Abrir consola <ArrowRight className="h-5 w-5" aria-hidden="true" />
              </button>
              <a href="#como-funciona" className="inline-flex items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/5 px-6 py-4 font-black text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300">
                Ver cómo funciona
              </a>
            </div>
          </div>

          <section className="relative overflow-hidden rounded-2xl border border-white/10 bg-slate-900/70 shadow-2xl" aria-labelledby="example-title">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
              <h2 id="example-title" className="flex items-center gap-2 text-sm font-black text-slate-200">
                <Hand className="h-5 w-5 text-sky-300" aria-hidden="true" /> Ejemplo ilustrativo
              </h2>
              <span className="rounded-full border border-amber-300/20 bg-amber-500/10 px-3 py-1 text-xs font-bold text-amber-100">No es una detección en vivo</span>
            </div>
            <div className="aspect-[16/10] bg-slate-950 p-5">
              <div className="relative flex h-full items-center justify-center overflow-hidden rounded-xl border border-sky-500/25 bg-[radial-gradient(circle_at_center,rgba(14,165,233,0.16),transparent_58%)]">
                <div className="flex h-28 w-28 items-center justify-center rounded-full border-2 border-dashed border-sky-300/60 bg-sky-500/10" aria-hidden="true">
                  <Hand className="h-14 w-14 text-sky-200" />
                </div>
                <div className="absolute bottom-4 left-4 right-4 rounded-2xl border border-white/10 bg-black/75 p-4">
                  <p className="text-xs font-black uppercase tracking-wide text-sky-200">Predicción de ejemplo</p>
                  <p className="mt-1 text-3xl font-black text-white">HOLA</p>
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>
    </section>

    <section id="como-funciona" className="mx-auto max-w-7xl px-5 py-16">
      <div className="grid gap-4 md:grid-cols-4">
        {features.map((feature) => {
          const Icon = feature.icon;
          return (
            <article key={feature.title} className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
              <Icon className="h-7 w-7 text-sky-300" aria-hidden="true" />
              <h2 className="mt-4 text-lg font-black">{feature.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-300">{feature.text}</p>
            </article>
          );
        })}
      </div>

      <div className="mt-12 grid gap-4 lg:grid-cols-[0.8fr_1.2fr]">
        <div className="rounded-2xl border border-white/10 bg-slate-900/60 p-6">
          <h2 className="text-2xl font-black">Flujo de uso</h2>
          {['Abre la consola y configura un operador.', 'Permite el acceso a la cámara cuando quieras usarla.', 'Revisa la predicción y su confianza antes de utilizarla.'].map((step, index) => (
            <div key={step} className="mt-5 flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-500 font-black text-slate-950">{index + 1}</span>
              <span className="font-bold text-slate-200">{step}</span>
            </div>
          ))}
        </div>
        <div className="rounded-2xl border border-white/10 bg-slate-900/60 p-6">
          <h2 className="text-2xl font-black">Ámbitos para futuras pruebas</h2>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {sectors.map((sector) => (
              <div key={sector} className="flex items-center gap-3 rounded-xl border border-white/10 bg-black/20 p-4">
                <Building2 className="h-5 w-5 text-emerald-300" aria-hidden="true" />
                <span className="font-bold text-slate-200">{sector}</span>
              </div>
            ))}
          </div>
          <p className="mt-4 text-sm leading-relaxed text-slate-400">Estos ámbitos son contextos de evaluación posibles; no representan despliegues o validaciones realizadas.</p>
        </div>
      </div>

      <div className="mt-12 grid gap-4 sm:grid-cols-3">
        {['21 puntos de referencia por mano', '1 o 2 manos por frame', 'Aumento de datos solo en entrenamiento'].map((item) => (
          <div key={item} className="rounded-2xl border border-emerald-500/20 bg-emerald-500/10 p-5">
            <CheckCircle2 className="h-6 w-6 text-emerald-300" aria-hidden="true" />
            <p className="mt-3 text-lg font-black">{item}</p>
          </div>
        ))}
      </div>
      <p className="mt-6 text-sm leading-relaxed text-slate-400">Las predicciones dependen de las señas y los datos de entrenamiento disponibles. No se afirma cobertura de todas las variantes regionales.</p>
    </section>
  </main>
);

export default LandingPage;

