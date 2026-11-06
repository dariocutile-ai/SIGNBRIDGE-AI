import { useEffect, useMemo, useState } from 'react';
import { Activity, AlertTriangle, BarChart3, Brain, CheckCircle2, Clock, Database, Gauge, Loader2, Trophy, X } from 'lucide-react';
import { Bar, BarChart, Cell, Line, LineChart, Pie, PieChart, Tooltip, XAxis, YAxis } from 'recharts';
import { apiService } from '../services/api';
import { useAppStore } from '../store/appStore';

const COLORS = ['#38bdf8', '#34d399', '#a78bfa', '#fbbf24', '#fb7185', '#22d3ee'];

const StatCard = ({ icon: Icon, label, value, tone = 'sky' }) => {
  const tones = {
    sky: 'border-sky-500/25 bg-sky-500/10 text-sky-200',
    emerald: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-200',
    amber: 'border-amber-500/25 bg-amber-500/10 text-amber-200',
    rose: 'border-rose-500/25 bg-rose-500/10 text-rose-200',
  };

  return (
    <div className={`rounded-2xl border p-4 ${tones[tone]}`}>
      <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wide opacity-80">
        <Icon className="h-4 w-4" />
        {label}
      </div>
      <p className="mt-3 text-2xl font-black text-white">{value}</p>
    </div>
  );
};

const DashboardPanel = ({ onClose }) => {
  const systemMetrics = useAppStore((state) => state.systemMetrics);
  const setSystemMetrics = useAppStore((state) => state.setSystemMetrics);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [stats, setStats] = useState(null);
  const [modelStats, setModelStats] = useState(null);
  const [aiStatus, setAiStatus] = useState(null);
  const [chartsReady, setChartsReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const loadDashboard = async () => {
      setLoading(true);
      setError('');
      try {
        const [session, model, ai, system] = await Promise.all([
          apiService.getSessionStats(),
          apiService.getModelStats(),
          apiService.getAIStatus().catch(() => null),
          apiService.getSystemMetrics().catch(() => null),
        ]);
        if (cancelled) return;
        setStats(session);
        setModelStats(model);
        setAiStatus(ai);
        if (system) setSystemMetrics(system);
      } catch (err) {
        if (!cancelled) setError(err.message || 'No se pudo cargar el dashboard.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    loadDashboard();
    return () => { cancelled = true; };
  }, [setSystemMetrics]);

  useEffect(() => {
    const timer = window.setTimeout(() => setChartsReady(true), 120);
    return () => window.clearTimeout(timer);
  }, []);

  const signsChartData = useMemo(
    () => Object.entries(stats?.signs_detected || {}).map(([sign, count]) => ({ sign, count })),
    [stats],
  );

  const timelineData = useMemo(
    () => (stats?.confidence_timeline || []).map((item) => ({ ...item, confidence: Number(item.confidence || 0) })),
    [stats],
  );

  const recentRows = stats?.recent_predictions || [];
  const liveSystem = systemMetrics?.system || {};
  const liveActivity = systemMetrics?.activity || {};
  const liveAiStatus = systemMetrics?.ai || aiStatus;
  const liveModel = systemMetrics?.model || {};
  const modelAccuracy = modelStats?.accuracy_percent ?? (modelStats?.accuracy != null ? Math.round(modelStats.accuracy * 1000) / 10 : null);
  const modelHasVerifiedEvaluation = modelAccuracy != null && Boolean(modelStats?.evaluation_method);
  const modelCardValue = liveModel.ready || modelStats?.available
    ? modelHasVerifiedEvaluation
      ? `${modelAccuracy}%`
      : modelStats?.evaluation_status === 'legacy_metric_unverified' ? 'No verificada' : 'Sin evaluación'
    : 'Sin modelo';
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xl">
      <section className="panel-surface max-h-[92vh] w-full max-w-6xl overflow-hidden rounded-2xl" role="dialog" aria-modal="true" aria-labelledby="dashboard-title">
        <header className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div>
            <h2 id="dashboard-title" className="flex items-center gap-2 text-xl font-black text-white">
              <BarChart3 className="h-5 w-5 text-sky-400" />
              Estadísticas
            </h2>
            <p className="mt-1 text-sm text-slate-400">Actividad de sesión, confianza y métricas del modelo local.</p>
          </div>
          <button aria-label="Cerrar estadísticas" onClick={onClose} className="icon-button control-button text-slate-300 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="max-h-[calc(92vh-76px)] overflow-y-auto p-5">
          {loading && (
            <div className="flex min-h-[320px] items-center justify-center text-slate-300">
              <Loader2 className="mr-2 h-5 w-5 animate-spin text-sky-400" />
              Cargando métricas del sistema...
            </div>
          )}

          {!loading && error && (
            <div className="rounded-2xl border border-amber-500/25 bg-amber-500/10 p-5 text-amber-100">
              <div className="flex items-center gap-2 font-black">
                <AlertTriangle className="h-5 w-5" />
                Dashboard sin conexión
              </div>
              <p className="mt-2 text-sm text-amber-100/80">{error} Inicia el servidor Python para ver datos en tiempo real.</p>
            </div>
          )}

          {!loading && !error && (
            <div className="space-y-5">
              <div className="grid gap-3 md:grid-cols-6">
                <StatCard icon={Activity} label="Predicciones" value={liveActivity.total_predictions ?? stats?.total_predictions ?? 0} />
                <StatCard icon={Gauge} label="Latencia media" value={`${liveActivity.average_latency_ms ?? 0} ms`} tone="emerald" />
                <StatCard icon={Trophy} label="Top seña" value={stats?.top_sign || 'N/A'} tone="amber" />
                <StatCard icon={Clock} label="Uptime" value={`${Math.round((systemMetrics?.uptime_seconds || 0) / 60)} min`} />
                <StatCard icon={Database} label="Evaluación del modelo" value={modelCardValue} tone={modelHasVerifiedEvaluation ? 'emerald' : (liveModel.ready || modelStats?.available ? 'amber' : 'rose')} />
                <StatCard icon={Brain} label="IA APIs" value={Object.values(liveAiStatus?.providers || {}).filter((item) => item.configured).length || 0} tone={liveAiStatus ? 'emerald' : 'amber'} />
              </div>

              <div className="grid gap-3 md:grid-cols-3">
                <StatCard icon={Activity} label="CPU" value={liveSystem.cpu_percent == null ? '--' : `${liveSystem.cpu_percent}%`} />
                <StatCard icon={Database} label="RAM" value={liveSystem.ram_percent == null ? '--' : `${liveSystem.ram_percent}%`} tone="amber" />
                <StatCard icon={Gauge} label="Proceso" value={liveSystem.process_memory_mb == null ? '--' : `${liveSystem.process_memory_mb} MB`} tone="emerald" />
              </div>

              {liveAiStatus?.providers && (
                <div className="grid gap-3 md:grid-cols-3">
                  {Object.entries(liveAiStatus.providers).map(([name, provider]) => (
                    <div key={name} className={`rounded-2xl border p-4 ${provider.configured ? 'border-emerald-500/20 bg-emerald-500/10' : 'border-slate-700 bg-slate-950/45'}`}>
                      <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wide text-slate-300">
                        <Brain className="h-4 w-4 text-sky-300" />
                        {name}
                      </div>
                      <p className="mt-2 text-sm font-bold text-white">{provider.configured ? 'Configurado' : 'Sin clave'}</p>
                      <p className="mt-1 text-xs text-slate-500">{provider.default_model}</p>
                    </div>
                  ))}
                </div>
              )}

              <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
                <div className="min-w-0 rounded-2xl border border-white/10 bg-slate-950/45 p-5">
                  <h3 className="mb-4 text-sm font-black uppercase tracking-wide text-slate-300">Top 10 señas detectadas</h3>
                  <div className="h-72 min-h-72 min-w-0 overflow-x-auto">
                    {chartsReady && (
                      <BarChart width={720} height={288} data={signsChartData}>
                        <XAxis dataKey="sign" stroke="#94a3b8" fontSize={12} />
                        <YAxis stroke="#94a3b8" fontSize={12} allowDecimals={false} />
                        <Tooltip contentStyle={{ background: '#020617', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 12 }} />
                        <Bar dataKey="count" radius={[8, 8, 0, 0]}>
                          {signsChartData.map((entry, index) => <Cell key={entry.sign} fill={COLORS[index % COLORS.length]} />)}
                        </Bar>
                      </BarChart>
                    )}
                  </div>
                </div>

                <div className="min-w-0 rounded-2xl border border-white/10 bg-slate-950/45 p-5">
                  <h3 className="mb-4 text-sm font-black uppercase tracking-wide text-slate-300">Distribución</h3>
                  <div className="flex h-72 min-h-72 min-w-0 justify-center overflow-x-auto">
                    {chartsReady && (
                      <PieChart width={360} height={288}>
                        <Pie data={signsChartData} dataKey="count" nameKey="sign" innerRadius={54} outerRadius={92} paddingAngle={3}>
                          {signsChartData.map((entry, index) => <Cell key={entry.sign} fill={COLORS[index % COLORS.length]} />)}
                        </Pie>
                        <Tooltip contentStyle={{ background: '#020617', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 12 }} />
                      </PieChart>
                    )}
                  </div>
                </div>
              </div>

              <div className="min-w-0 rounded-2xl border border-white/10 bg-slate-950/45 p-5">
                <h3 className="mb-4 text-sm font-black uppercase tracking-wide text-slate-300">Confianza en el tiempo</h3>
                <div className="h-64 min-h-64 min-w-0 overflow-x-auto">
                  {chartsReady && (
                    <LineChart width={900} height={256} data={timelineData}>
                      <XAxis dataKey="time" stroke="#94a3b8" fontSize={12} />
                      <YAxis stroke="#94a3b8" fontSize={12} domain={[0, 100]} />
                      <Tooltip contentStyle={{ background: '#020617', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 12 }} />
                      <Line type="monotone" dataKey="confidence" stroke="#38bdf8" strokeWidth={3} dot={false} />
                    </LineChart>
                  )}
                </div>
              </div>

              <div className="rounded-2xl border border-white/10 bg-slate-950/45 p-5">
                <h3 className="mb-4 flex items-center gap-2 text-sm font-black uppercase tracking-wide text-slate-300">
                  <CheckCircle2 className="h-4 w-4 text-emerald-300" /> Últimas 20 predicciones
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-left text-sm">
                    <thead className="text-xs uppercase text-slate-500">
                      <tr>
                        <th className="py-2">Hora</th>
                        <th>Seña</th>
                        <th>Confianza</th>
                        <th>Latencia</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {recentRows.map((row, index) => (
                        <tr key={`${row.timestamp}-${index}`} className="text-slate-300">
                          <td className="py-2">{row.timestamp || '--'}</td>
                          <td className="font-black text-white">{row.sign || row.prediction || 'Sin dato'}</td>
                          <td>{Math.round(Number(row.confidence ?? row.probability ?? 0) * 100)}%</td>
                          <td>{row.inference_ms || '--'} ms</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};

export default DashboardPanel;
