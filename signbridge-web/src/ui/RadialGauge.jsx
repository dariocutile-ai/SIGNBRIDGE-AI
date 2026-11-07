const TONES = {
  good: 'var(--lake)',
  warn: 'var(--sun)',
  bad: '#fb7185',
  brand: 'var(--brand-soft)',
};

/**
 * Indicador circular. `percent` 0–100. El color se calcula por umbrales:
 * con `lowerIsBetter` (CPU, RAM) sube a ámbar/rojo al aumentar; si no (confianza), al revés.
 */
const RadialGauge = ({ percent, label, detail, tone, lowerIsBetter = true, size = 112, stroke = 10, children }) => {
  const known = percent != null && Number.isFinite(Number(percent));
  const value = known ? Math.max(0, Math.min(100, Number(percent))) : 0;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const resolved = tone || (lowerIsBetter
    ? (value >= 90 ? 'bad' : value >= 75 ? 'warn' : 'good')
    : (value >= 80 ? 'good' : value >= 55 ? 'warn' : 'bad'));

  return (
    <div className="flex flex-col items-center gap-2 text-center">
      <div
        className="relative"
        style={{ width: size, height: size }}
        // `meter` exige un valor; sin datos se anuncia como imagen con texto alternativo.
        {...(known
          ? { role: 'meter', 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(value), 'aria-valuetext': `${Math.round(value)}%` }
          : { role: 'img', 'aria-label': `${label}: sin datos` })}
      >
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden="true">
          <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="rgb(var(--line-rgb) / 0.18)" strokeWidth={stroke} />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={TONES[resolved]}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={circumference * (1 - value / 100)}
            className="gauge-arc"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          {children ?? <span className="text-xl font-black text-white">{known ? `${Math.round(value)}%` : '--'}</span>}
        </div>
      </div>
      <div>
        <p className="text-[11px] font-black uppercase tracking-wide text-slate-300">{label}</p>
        {detail && <p className="mt-0.5 text-xs text-slate-400">{detail}</p>}
      </div>
    </div>
  );
};

export default RadialGauge;
