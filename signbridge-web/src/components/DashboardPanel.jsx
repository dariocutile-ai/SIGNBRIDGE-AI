import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import {
  Activity, AlertTriangle, ArrowDown, ArrowUp, BarChart3, Brain, CheckCircle2, Clock, Eye, EyeOff,
  Gauge, Info, RefreshCw, RotateCcw, SlidersHorizontal, Target, Trophy, Zap,
} from 'lucide-react';
import { DASHBOARD_REFRESH_MS, useDashboardQueries } from '../api/queries';
import { useAppStore } from '../store/appStore';
import { roleAllows } from '../utils/roles';
import Modal from '../ui/Modal';
import { useClosableModal } from '../ui/useClosableModal';
import SpotlightCard from '../ui/SpotlightCard';
import AnimatedNumber from '../ui/AnimatedNumber';
import RadialGauge from '../ui/RadialGauge';
import Sparkline from '../ui/Sparkline';
import StatusPill from '../ui/StatusPill';
import Tip from '../ui/Tip';
import { Skeleton, SkeletonCard } from '../ui/Skeleton';
import PredictionsTable from '../dashboard/PredictionsTable';
import { buildAlerts } from '../dashboard/alerts';
import { WIDGETS, useDashboardLayout } from '../dashboard/useDashboardLayout';
import { useRollingSeries } from '../dashboard/useRollingSeries';

// Recharts se carga de forma diferida (solo cuando hay datos que dibujar).
const SignsBar = lazy(() => import('../dashboard/charts').then((m) => ({ default: m.SignsBar })));
const SignsPie = lazy(() => import('../dashboard/charts').then((m) => ({ default: m.SignsPie })));
const ConfidenceLine = lazy(() => import('../dashboard/charts').then((m) => ({ default: m.ConfidenceLine })));
const ChartFallback = () => <Skeleton className="h-full w-full" />;

const ALERT_STYLES = {
  bad: { box: 'border-rose-400/30 bg-rose-400/10', icon: AlertTriangle, tone: 'text-rose-300' },
  warn: { box: 'border-amber-300/30 bg-amber-300/10', icon: AlertTriangle, tone: 'text-amber-200' },
  info: { box: 'border-white/10 bg-white/5', icon: Info, tone: 'text-slate-300' },
  good: { box: 'border-emerald-400/30 bg-emerald-400/10', icon: CheckCircle2, tone: 'text-emerald-300' },
};

const Card = ({ title, icon: Icon, hint, children, className = '' }) => (
  <SpotlightCard className={`min-w-0 rounded-2xl border border-white/10 bg-slate-950/45 p-5 ${className}`}>
    <div className="mb-4 flex items-center justify-between gap-2">
      <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-300">
        {Icon && <Icon className="h-4 w-4 text-sky-300" aria-hidden="true" />}
        {title}
      </h3>
      {hint && (
        <Tip label={hint}>
          <button type="button" aria-label={`Ayuda: ${title}`} className="rounded-full p-1 text-slate-400 hover:text-white"><Info className="h-4 w-4" aria-hidden="true" /></button>
        </Tip>
      )}
    </div>
    {children}
  </SpotlightCard>
);

const KpiCard = ({ icon: Icon, label, children, trend, tone = 'text-sky-300' }) => (
  <SpotlightCard className="min-w-0 rounded-2xl border border-white/10 bg-slate-950/45 p-4">
    <div className={`flex items-center gap-2 text-[11px] font-black uppercase tracking-wide ${tone}`}>
      <Icon className="h-4 w-4 flex-none" aria-hidden="true" />
      <span className="truncate">{label}</span>
    </div>
    <div className="mt-2 flex items-end justify-between gap-2">
      <p className="min-w-0 truncate text-3xl font-black text-white">{children}</p>
      <div className="flex-none">{trend}</div>
    </div>
  </SpotlightCard>
);

const EmptyChart = ({ text }) => (
  <div className="flex h-56 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/10 text-center">
    <BarChart3 className="h-6 w-6 text-slate-500" aria-hidden="true" />
    <p className="max-w-xs px-4 text-sm text-slate-400">{text}</p>
  </div>
);

const LoadingGrid = () => (
  <div className="space-y-4" role="status" aria-label="Cargando métricas">
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <SkeletonCard key={i} />)}</div>
    <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
      <div className="rounded-2xl border border-white/10 p-5"><Skeleton className="h-4 w-40" /><Skeleton className="mt-6 h-40 w-full" /></div>
      <div className="rounded-2xl border border-white/10 p-5"><Skeleton className="h-4 w-32" /><Skeleton className="mt-4 h-12 w-full" /><Skeleton className="mt-3 h-12 w-full" /></div>
    </div>
  </div>
);

const DashboardPanel = ({ onClose }) => {
  const systemMetrics = useAppStore((state) => state.systemMetrics);
  const setSystemMetrics = useAppStore((state) => state.setSystemMetrics);
  const cameraTelemetry = useAppStore((state) => state.cameraTelemetry);
  const operatorRole = useAppStore((state) => state.operatorRole);
  const isAdmin = operatorRole != null && roleAllows(operatorRole, 'admin');
  const [customizing, setCustomizing] = useState(false);
  const { layout, toggle, move, reset } = useDashboardLayout();
  const { open, requestClose } = useClosableModal(onClose);

  const {
    stats, modelStats, aiStatus, system, auditEntries, trainingRuns, activeTraining, loading, refreshing, error, updatedAt, refetch,
  } = useDashboardQueries(isAdmin);

  // Las métricas del sistema también alimentan al almacén global (indicadores en vivo de otras pantallas).
  useEffect(() => { if (system) setSystemMetrics(system); }, [system, setSystemMetrics]);

  const signsChartData = useMemo(
    () => Object.entries(stats?.signs_detected || {}).map(([sign, count]) => ({ sign, count })),
    [stats],
  );
  const timelineData = useMemo(
    () => (stats?.confidence_timeline || []).map((item) => ({ ...item, confidence: Number(item.confidence || 0) })),
    [stats],
  );
  const recentRows = useMemo(() => stats?.recent_predictions || [], [stats]);

  const liveSystem = systemMetrics?.system || {};
  const liveActivity = systemMetrics?.activity || {};
  const liveAiStatus = systemMetrics?.ai || aiStatus;
  const liveModel = systemMetrics?.model || {};
  const totalPredictions = liveActivity.total_predictions ?? stats?.total_predictions ?? 0;
  const latency = liveActivity.average_latency_ms ?? null;
  const confidenceAvg = stats?.confidence_avg ?? null;
  const modelAccuracy = modelStats?.accuracy_percent ?? (modelStats?.accuracy != null ? Math.round(modelStats.accuracy * 1000) / 10 : null);
  const modelVerified = modelAccuracy != null && Boolean(modelStats?.evaluation_method);
  const modelAvailable = Boolean(liveModel.ready || modelStats?.available);
  const configuredProviders = Object.values(liveAiStatus?.providers || {}).filter((item) => item.configured).length;
  const uptimeMinutes = Math.round((systemMetrics?.uptime_seconds || 0) / 60);

  const predictionsSeries = useRollingSeries(totalPredictions);
  const latencySeries = useRollingSeries(latency);
  const cpuSeries = useRollingSeries(liveSystem.cpu_percent);
  const ramSeries = useRollingSeries(liveSystem.ram_percent);
  const confidenceSeries = useMemo(() => timelineData.map((item) => item.confidence), [timelineData]);

  const alerts = useMemo(() => buildAlerts({
    modelAvailable,
    modelVerified,
    cpu: liveSystem.cpu_percent,
    ram: liveSystem.ram_percent,
    latencyMs: latency,
    confidenceAvg,
    totalPredictions,
    configuredProviders,
  }), [modelAvailable, modelVerified, liveSystem.cpu_percent, liveSystem.ram_percent, latency, confidenceAvg, totalPredictions, configuredProviders]);

  const renderWidget = (id) => {
    switch (id) {
      case 'kpis':
        return (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <KpiCard icon={Activity} label="Predicciones" trend={<Sparkline data={predictionsSeries} width={72} height={32} ariaLabel="Tendencia de predicciones" />}>
              <AnimatedNumber value={totalPredictions} />
            </KpiCard>
            <KpiCard icon={Zap} label="Latencia media" tone="text-emerald-300" trend={<Sparkline data={latencySeries} width={72} height={32} color="var(--lake)" ariaLabel="Tendencia de latencia" />}>
              {latency == null ? '--' : <AnimatedNumber value={latency} decimals={1} suffix=" ms" />}
            </KpiCard>
            <KpiCard icon={Target} label="Confianza media" tone="text-amber-200" trend={<Sparkline data={confidenceSeries} width={72} height={32} color="var(--sun)" ariaLabel="Tendencia de confianza" />}>
              {confidenceAvg == null ? '--' : <AnimatedNumber value={confidenceAvg} decimals={1} suffix="%" />}
            </KpiCard>
            <KpiCard icon={Trophy} label="Top seña" tone="text-violet-300">
              {stats?.top_sign || 'N/A'}
            </KpiCard>
          </div>
        );
      case 'health':
        return (
          <Card title="Salud del sistema" icon={Gauge} hint="Datos en vivo del servidor. Los círculos cambian de color al acercarse a un límite.">
            <div className="grid grid-cols-3 gap-3">
              <div className="flex flex-col items-center gap-2">
                <RadialGauge label="CPU" percent={liveSystem.cpu_percent} size={104} />
                <Sparkline data={cpuSeries} width={88} height={22} ariaLabel="Historial de CPU" />
              </div>
              <div className="flex flex-col items-center gap-2">
                <RadialGauge label="RAM" percent={liveSystem.ram_percent} size={104} />
                <Sparkline data={ramSeries} width={88} height={22} ariaLabel="Historial de RAM" />
              </div>
              <div className="flex flex-col items-center gap-2">
                <RadialGauge label="Confianza" percent={confidenceAvg} lowerIsBetter={false} size={104} detail={confidenceAvg == null ? 'sin datos' : 'media de sesión'} />
              </div>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-2"><p className="text-slate-400">Proceso</p><p className="mt-0.5 font-black text-white">{liveSystem.process_memory_mb == null ? '--' : `${Math.round(liveSystem.process_memory_mb)} MB`}</p></div>
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-2"><p className="text-slate-400">Uptime</p><p className="mt-0.5 font-black text-white">{uptimeMinutes} min</p></div>
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-2"><p className="text-slate-400">Modelo</p><p className="mt-0.5 font-black text-white">{modelAvailable ? (modelVerified ? `${modelAccuracy}%` : 'sin evaluar') : 'sin modelo'}</p></div>
            </div>
          </Card>
        );
      case 'alerts':
        return (
          <Card title="Avisos" icon={AlertTriangle} hint="Se calculan con las métricas reales. Si todo está bien verás un único mensaje verde.">
            <ul className="space-y-2">
              {alerts.map((alert) => {
                const style = ALERT_STYLES[alert.severity];
                const AlertIcon = style.icon;
                return (
                  <li key={alert.id} className={`flex items-start gap-3 rounded-xl border p-3 ${style.box}`}>
                    <AlertIcon className={`mt-0.5 h-4 w-4 flex-none ${style.tone}`} aria-hidden="true" />
                    <div className="min-w-0">
                      <p className={`text-sm font-black ${style.tone}`}>{alert.title}</p>
                      <p className="mt-0.5 text-xs leading-snug text-slate-400">{alert.detail}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>
        );
      case 'signs':
        return (
          <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
            <Card title="Top 10 señas detectadas" icon={BarChart3}>
              {signsChartData.length === 0 ? <EmptyChart text="Todavía no hay detecciones. Inicia el reconocimiento para ver las señas más frecuentes." /> : (
                <div className="h-64 min-w-0" role="img" aria-label={`Gráfico de barras con ${signsChartData.length} señas detectadas`}>
                  <Suspense fallback={<ChartFallback />}><SignsBar data={signsChartData} /></Suspense>
                </div>
              )}
            </Card>
            <Card title="Distribución" icon={Activity}>
              {signsChartData.length === 0 ? <EmptyChart text="La distribución aparecerá cuando haya detecciones." /> : (
                <div className="h-64 min-w-0" role="img" aria-label="Gráfico circular con la distribución de señas detectadas">
                  <Suspense fallback={<ChartFallback />}><SignsPie data={signsChartData} /></Suspense>
                </div>
              )}
            </Card>
          </div>
        );
      case 'timeline':
        return (
          <Card title="Confianza en el tiempo" icon={Target}>
            {timelineData.length === 0 ? <EmptyChart text="La evolución de la confianza se dibuja a medida que el modelo realiza predicciones." /> : (
              <div className="h-64 min-w-0" role="img" aria-label={`Gráfico de línea con ${timelineData.length} mediciones de confianza`}>
                <Suspense fallback={<ChartFallback />}><ConfidenceLine data={timelineData} /></Suspense>
              </div>
            )}
          </Card>
        );
      case 'activity':
        return (
          <Card title="Actividad reciente" icon={Clock}>
            {recentRows.length === 0 ? <EmptyChart text="Aún no hay actividad. Cada predicción aparecerá aquí." /> : (
              <ol tabIndex={0} aria-label="Actividad reciente, lista desplazable" className="max-h-64 space-y-2 overflow-y-auto pr-1">
                {[...recentRows].reverse().slice(0, 8).map((row, index) => {
                  const confidence = Math.round(Number(row.confidence ?? row.probability ?? 0) * 100);
                  const dot = confidence >= 85 ? 'bg-emerald-400' : confidence >= 60 ? 'bg-amber-300' : 'bg-rose-400';
                  return (
                    <li key={`${row.timestamp}-${index}`} className="flex items-center gap-3 rounded-xl border border-white/5 bg-white/[0.03] px-3 py-2">
                      <span className={`h-2.5 w-2.5 flex-none rounded-full ${dot}`} aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate text-sm font-black text-white">{row.sign || row.prediction || 'Sin dato'}</span>
                      <span className="text-xs font-bold text-slate-300">{confidence}%</span>
                      <span className="hidden text-xs text-slate-400 sm:inline">{String(row.timestamp || '').slice(11, 19) || '--'}</span>
                    </li>
                  );
                })}
              </ol>
            )}
          </Card>
        );
      case 'table':
        return (
          <Card title="Predicciones" icon={CheckCircle2} hint="Haz clic en un encabezado para ordenar. Se muestran las últimas 20 predicciones.">
            <PredictionsTable rows={recentRows} />
          </Card>
        );
      case 'training': {
        const verified = [...trainingRuns].reverse().filter((run) => run.status === 'succeeded' && run.evaluation_method && run.accuracy != null);
        return (
          <Card title="Historial de entrenamientos" icon={Activity} hint="Cada entrenamiento queda registrado para comparar versiones del modelo. Una precisión sin método de evaluación no se considera verificable.">
            {activeTraining && (
              <p role="status" className="mb-3 flex items-center gap-2 rounded-xl border border-sky-400/30 bg-sky-400/10 px-3 py-2 text-sm font-bold text-sky-100">
                <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
                Entrenando «{activeTraining.algorithm}» en segundo plano
                {activeTraining.started_at ? ` desde ${String(activeTraining.started_at).slice(11, 19)}` : ' (en cola)'}…
              </p>
            )}
            {trainingRuns.length === 0 ? <EmptyChart text="Aún no hay entrenamientos registrados. Entrena un modelo en el modo Entrenar." /> : (
              <>
                <div className="mb-3 flex flex-wrap items-center gap-4">
                  <div>
                    <p className="text-[11px] font-black uppercase tracking-wide text-slate-400">Precisión verificada</p>
                    <p className="text-2xl font-black text-white">{verified.length ? `${verified[verified.length - 1].accuracy}%` : 'Sin evaluación'}</p>
                  </div>
                  <Sparkline data={verified.map((run) => run.accuracy)} width={160} height={40} color="var(--lake)" ariaLabel="Evolución de la precisión verificada entre entrenamientos" />
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-left text-sm">
                    <caption className="sr-only">Últimos entrenamientos del modelo</caption>
                    <thead className="text-xs uppercase text-slate-400">
                      <tr><th scope="col" className="py-2 pr-3">Fecha</th><th scope="col" className="pr-3">Algoritmo</th><th scope="col" className="pr-3">Estado</th><th scope="col" className="pr-3">Muestras</th><th scope="col" className="pr-3">Clases</th><th scope="col" className="pr-3">Precisión</th><th scope="col">Duración</th></tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {trainingRuns.map((run) => (
                        <tr key={run.id} className="text-slate-300">
                          <td className="py-2 pr-3 text-xs">{String(run.created_at).replace('T', ' ').slice(0, 16)}</td>
                          <td className="pr-3 font-bold text-white">{run.algorithm}</td>
                          <td className={`pr-3 font-bold ${run.status === 'succeeded' ? 'text-emerald-300' : 'text-rose-300'}`}>{run.status === 'succeeded' ? 'correcto' : 'falló'}</td>
                          <td className="pr-3">{run.samples ?? '--'}</td>
                          <td className="pr-3">{run.classes ?? '--'}</td>
                          <td className="pr-3">{run.accuracy != null ? (run.evaluation_method ? `${run.accuracy}%` : `${run.accuracy}% (sin evaluar)`) : '--'}</td>
                          <td>{run.duration_s != null ? `${run.duration_s} s` : '--'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Card>
        );
      }
      case 'ai':
        return (
          <Card title="Proveedores de IA" icon={Brain} hint="Las claves se leen solo en el servidor. Sin claves, el chat usa reglas locales.">
            <div className="grid gap-3 sm:grid-cols-3">
              {liveAiStatus?.providers ? Object.entries(liveAiStatus.providers).map(([name, provider]) => (
                <div key={name} className={`rounded-2xl border p-4 ${provider.configured ? 'border-emerald-400/20 bg-emerald-400/10' : 'border-white/10 bg-white/[0.03]'}`}>
                  <div className="flex items-center gap-2 text-[11px] font-black uppercase tracking-wide text-slate-300">
                    <Brain className="h-4 w-4 text-sky-300" aria-hidden="true" />
                    {name}
                  </div>
                  <p className="mt-2 text-sm font-bold text-white">{provider.configured ? 'Configurado' : 'Sin clave'}</p>
                  <p className="mt-1 truncate text-xs text-slate-400">{provider.default_model}</p>
                </div>
              )) : <p className="text-sm text-slate-400">Estado de los proveedores no disponible.</p>}
            </div>
          </Card>
        );
      case 'audit':
        return (
          <Card title="Auditoría" icon={Info} hint="Inicios de sesión, accesos denegados y acciones administrativas. Nunca incluye contraseñas.">
            {!auditEntries || auditEntries.length === 0 ? <EmptyChart text="Aún no hay eventos registrados." /> : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-left text-sm">
                  <caption className="sr-only">Últimos eventos de auditoría</caption>
                  <thead className="text-xs uppercase text-slate-400">
                    <tr><th scope="col" className="py-2 pr-3">Fecha</th><th scope="col" className="pr-3">Actor</th><th scope="col" className="pr-3">Acción</th><th scope="col">Resultado</th></tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {auditEntries.map((entry) => {
                      const tone = entry.outcome === 'ok' ? 'text-emerald-300' : entry.outcome === 'requested' ? 'text-amber-200' : 'text-rose-300';
                      return (
                        <tr key={entry.id} className="text-slate-300">
                          <td className="py-2 pr-3 text-xs">{String(entry.created_at).replace('T', ' ').slice(0, 19)}</td>
                          <td className="pr-3 font-bold text-white">{entry.actor}</td>
                          <td className="pr-3">{entry.action}</td>
                          <td className={`font-bold ${tone}`}>{entry.outcome}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        );
      default:
        return null;
    }
  };

  const widgetById = Object.fromEntries(WIDGETS.map((widget) => [widget.id, widget]));
  const allowedOrder = layout.order.filter((id) => !widgetById[id]?.adminOnly || isAdmin);
  const visible = allowedOrder.filter((id) => !layout.hidden.includes(id));

  return (
    <Modal
      open={open}
      onClose={requestClose}
      title="Estadísticas"
      icon={BarChart3}
      description="Actividad de sesión, confianza y métricas del modelo local."
      actions={(
        <>
          <Tip label="Actualizar ahora">
            <button type="button" onClick={() => refetch()} aria-label="Actualizar estadísticas" className="icon-button control-button text-slate-300 hover:text-white">
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
            </button>
          </Tip>
          <Tip label="Personalizar widgets">
            <button type="button" onClick={() => setCustomizing((value) => !value)} aria-pressed={customizing} aria-label="Personalizar widgets" className={`icon-button control-button ${customizing ? 'text-sky-300' : 'text-slate-300 hover:text-white'}`}>
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            </button>
          </Tip>
        </>
      )}
    >
      {loading && <LoadingGrid />}

      {!loading && error && !stats && (
        <div className="rounded-2xl border border-amber-500/25 bg-amber-500/10 p-5 text-amber-100" role="alert">
          <div className="flex items-center gap-2 font-black"><AlertTriangle className="h-5 w-5" aria-hidden="true" /> Dashboard sin conexión</div>
          <p className="mt-2 text-sm text-amber-100/80">{error} Inicia el servidor Python para ver datos en tiempo real.</p>
          <button type="button" onClick={() => refetch()} className="btn-secondary mt-3 !flex-row px-4">Reintentar</button>
        </div>
      )}

      {!loading && stats && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2" aria-label="Estado del sistema">
            <StatusPill tone="good" live label="API" value="conectada" />
            <StatusPill tone={modelAvailable ? (modelVerified ? 'good' : 'warn') : 'bad'} label="Modelo" value={modelAvailable ? (modelVerified ? 'evaluado' : 'sin evaluar') : 'sin modelo'} />
            <StatusPill tone={cameraTelemetry?.active ? 'good' : 'idle'} live={Boolean(cameraTelemetry?.active)} label="Cámara" value={cameraTelemetry?.active ? 'activa' : 'apagada'} />
            <StatusPill tone={configuredProviders > 0 ? 'good' : 'idle'} label="IA externa" value={configuredProviders > 0 ? `${configuredProviders} activa(s)` : 'local'} />
            {updatedAt && <span className="ml-auto text-xs text-slate-400">Actualizado {updatedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })} · cada {DASHBOARD_REFRESH_MS / 1000} s</span>}
          </div>

          {customizing && (
            <section className="rounded-2xl border border-sky-400/25 bg-sky-400/5 p-4" aria-label="Personalizar widgets">
              <div className="mb-3 flex items-center justify-between gap-2">
                <p className="text-sm font-black text-white">Elige y ordena los widgets</p>
                <button type="button" onClick={reset} className="inline-flex items-center gap-1 text-xs font-bold text-slate-300 hover:text-white"><RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Restablecer</button>
              </div>
              <ul className="grid gap-2 sm:grid-cols-2">
                {allowedOrder.map((id, index) => {
                  const hidden = layout.hidden.includes(id);
                  return (
                    <li key={id} className="flex items-center gap-2 rounded-xl border border-white/10 bg-slate-950/40 px-3 py-2">
                      <button type="button" onClick={() => toggle(id)} aria-pressed={!hidden} aria-label={`${hidden ? 'Mostrar' : 'Ocultar'} ${widgetById[id].label}`} className="text-slate-300 hover:text-white">
                        {hidden ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                      </button>
                      <span className={`min-w-0 flex-1 truncate text-sm font-bold ${hidden ? 'text-slate-500 line-through' : 'text-white'}`}>{widgetById[id].label}</span>
                      <button type="button" onClick={() => move(id, -1)} disabled={index === 0} aria-label={`Subir ${widgetById[id].label}`} className="icon-chip"><ArrowUp className="h-3.5 w-3.5" aria-hidden="true" /></button>
                      <button type="button" onClick={() => move(id, 1)} disabled={index === allowedOrder.length - 1} aria-label={`Bajar ${widgetById[id].label}`} className="icon-chip"><ArrowDown className="h-3.5 w-3.5" aria-hidden="true" /></button>
                    </li>
                  );
                })}
              </ul>
              <p className="mt-2 text-xs text-slate-400">Tu selección se guarda solo en este navegador.</p>
            </section>
          )}

          <div className="grid gap-4 lg:grid-cols-12">
            {visible.map((id, index) => (
              <div key={id} className={`reveal min-w-0 ${widgetById[id].span}`} style={{ '--i': index }}>
                {renderWidget(id)}
              </div>
            ))}
            {visible.length === 0 && (
              <p className="col-span-12 rounded-2xl border border-dashed border-white/10 p-8 text-center text-sm text-slate-400">
                Ocultaste todos los widgets. Abre «Personalizar widgets» para volver a mostrarlos.
              </p>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
};

export default DashboardPanel;
