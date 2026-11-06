import { useRef } from 'react';

/** Tarjeta con un halo que sigue al cursor (solo puntero fino; sin coste si no hay hover). */
const SpotlightCard = ({ as: Tag = 'div', className = '', children, ...props }) => {
  const ref = useRef(null);
  const frame = useRef(0);

  const onMove = (event) => {
    if (event.pointerType === 'touch') return;
    const node = ref.current;
    if (!node) return;
    cancelAnimationFrame(frame.current);
    const { clientX, clientY } = event;
    frame.current = requestAnimationFrame(() => {
      const rect = node.getBoundingClientRect();
      node.style.setProperty('--spot-x', `${clientX - rect.left}px`);
      node.style.setProperty('--spot-y', `${clientY - rect.top}px`);
    });
  };

  return (
    <Tag ref={ref} onPointerMove={onMove} className={`spotlight-card ${className}`} {...props}>
      {children}
    </Tag>
  );
};

export default SpotlightCard;
