import { useEffect, useRef, useState } from 'react';
import { animate, useReducedMotion } from 'framer-motion';

/** Cuenta hasta `value` con una animación corta. Con "reducir movimiento" muestra el valor directo. */
const AnimatedNumber = ({ value, decimals = 0, suffix = '', prefix = '', duration = 0.8, className = '' }) => {
  const reduce = useReducedMotion();
  const numeric = Number(value);
  const valid = Number.isFinite(numeric);
  const [display, setDisplay] = useState(valid ? numeric : 0);
  const previous = useRef(valid ? numeric : 0);

  useEffect(() => {
    if (!valid) return undefined;
    if (reduce) {
      previous.current = numeric;
      setDisplay(numeric);
      return undefined;
    }
    const controls = animate(previous.current, numeric, {
      duration,
      ease: 'easeOut',
      onUpdate: (current) => setDisplay(current),
      onComplete: () => { previous.current = numeric; },
    });
    return () => {
      previous.current = numeric;
      controls.stop();
    };
  }, [numeric, valid, reduce, duration]);

  if (!valid) return <span className={className}>{String(value ?? '--')}</span>;
  const formatted = display.toLocaleString('es', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return <span className={className}>{prefix}{formatted}{suffix}</span>;
};

export default AnimatedNumber;
