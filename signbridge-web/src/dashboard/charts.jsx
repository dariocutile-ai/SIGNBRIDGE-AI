// Gráficos del dashboard. Viven en su propio módulo para que Recharts (~350 kB) se cargue
// de forma diferida, solo cuando hay datos que dibujar.
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

const COLORS = ['#ff8663', '#2dd4bf', '#a78bfa', '#ffc857', '#fb7185', '#7dd3fc'];
const AXIS = '#8791b8';
const GRID = 'rgba(166,178,222,0.14)';
const TOOLTIP_STYLE = { background: '#0a0f21', border: '1px solid rgba(166,178,222,0.2)', borderRadius: 12, color: '#e6eaf6' };

export const SignsBar = ({ data }) => (
  <ResponsiveContainer width="100%" height="100%">
    <BarChart data={data}>
      <CartesianGrid stroke={GRID} vertical={false} />
      <XAxis dataKey="sign" stroke={AXIS} fontSize={12} />
      <YAxis stroke={AXIS} fontSize={12} allowDecimals={false} />
      <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: 'rgba(255,255,255,0.04)' }} />
      <Bar dataKey="count" radius={[8, 8, 0, 0]} isAnimationActive={false}>
        {data.map((entry, index) => <Cell key={entry.sign} fill={COLORS[index % COLORS.length]} />)}
      </Bar>
    </BarChart>
  </ResponsiveContainer>
);

export const SignsPie = ({ data }) => (
  <ResponsiveContainer width="100%" height="100%">
    <PieChart>
      <Pie data={data} dataKey="count" nameKey="sign" innerRadius="52%" outerRadius="82%" paddingAngle={3} stroke="none" isAnimationActive={false}>
        {data.map((entry, index) => <Cell key={entry.sign} fill={COLORS[index % COLORS.length]} />)}
      </Pie>
      <Tooltip contentStyle={TOOLTIP_STYLE} />
    </PieChart>
  </ResponsiveContainer>
);

export const ConfidenceLine = ({ data }) => (
  <ResponsiveContainer width="100%" height="100%">
    <LineChart data={data}>
      <CartesianGrid stroke={GRID} vertical={false} />
      <XAxis dataKey="time" stroke={AXIS} fontSize={12} />
      <YAxis stroke={AXIS} fontSize={12} domain={[0, 100]} />
      <Tooltip contentStyle={TOOLTIP_STYLE} />
      <Line type="monotone" dataKey="confidence" stroke="#ff8663" strokeWidth={3} dot={false} isAnimationActive={false} />
    </LineChart>
  </ResponsiveContainer>
);
