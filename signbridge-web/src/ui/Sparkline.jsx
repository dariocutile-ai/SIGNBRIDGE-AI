import { useId } from 'react';

/** Mini gráfico de tendencia. Sin datos suficientes dibuja una línea tenue (no inventa valores). */
const Sparkline = ({ data = [], width = 120, height = 36, color = 'var(--brand-soft)', ariaLabel }) => {
  const gradientId = useId();
  const points = data.filter((value) => Number.isFinite(Number(value))).map(Number);

  if (points.length < 2) {
    return (
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={ariaLabel || 'Sin historial suficiente'}>
        <line x1="0" x2={width} y1={height - 4} y2={height - 4} stroke="rgb(var(--line-rgb) / 0.3)" strokeWidth="2" strokeDasharray="3 4" strokeLinecap="round" />
      </svg>
    );
  }

  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const pad = 3;
  const step = (width - pad * 2) / (points.length - 1);
  const coords = points.map((value, index) => [pad + index * step, height - pad - ((value - min) / span) * (height - pad * 2)]);
  const line = coords.map(([x, y], index) => `${index ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const last = coords[coords.length - 1];
  const area = `${line} L${last[0].toFixed(1)} ${height} L${coords[0][0].toFixed(1)} ${height} Z`;

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={ariaLabel || `Tendencia de ${points.length} mediciones`}>
      <defs>
        <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.35" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${gradientId})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={last[0]} cy={last[1]} r="2.6" fill={color} />
    </svg>
  );
};

export default Sparkline;
