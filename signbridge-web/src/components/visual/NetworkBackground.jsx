import { useEffect, useRef } from 'react';

// Fondo de red discreto. Diseñado para costar poco:
// - máximo 44 partículas y comparación al cuadrado (sin raíces),
// - ~30 fps, pausado con la pestaña oculta,
// - con "reducir movimiento" se dibuja un solo fotograma estático.
const MAX_PARTICLES = 44;
const LINK_DISTANCE = 120;
const FRAME_MS = 33;

const COLORS = {
  banco: '255, 134, 99',
  hospital: '45, 212, 191',
  seguridad: '167, 139, 250',
  default: '249, 106, 67',
};

const NetworkBackground = ({ context, highContrast, theme = 'dark' }) => {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (highContrast || !canvas) return undefined;

    const ctx = canvas.getContext('2d');
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const rgb = COLORS[context] || COLORS.default;
    const dotAlpha = theme === 'light' ? 0.35 : 0.55;
    const lineAlpha = theme === 'light' ? 0.22 : 0.3;

    let frameId = 0;
    let lastFrame = 0;
    let particles = [];
    const mouse = { x: null, y: null };

    const init = () => {
      const count = Math.min(MAX_PARTICLES, Math.floor((canvas.width * canvas.height) / 22000));
      particles = Array.from({ length: count }, () => ({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        vx: (Math.random() - 0.5) * 0.7,
        vy: (Math.random() - 0.5) * 0.7,
        r: Math.random() * 1.8 + 0.8,
      }));
    };

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      init();
      if (reduceMotion) draw(false);
    };

    function draw(advance = true) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const maxSq = LINK_DISTANCE * LINK_DISTANCE;
      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];
        if (advance) {
          p.x += p.vx;
          p.y += p.vy;
          if (p.x < 0 || p.x > canvas.width) p.vx *= -1;
          if (p.y < 0 || p.y > canvas.height) p.vy *= -1;
        }
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb}, ${dotAlpha})`;
        ctx.fill();

        for (let j = i + 1; j < particles.length; j += 1) {
          const q = particles[j];
          const dx = p.x - q.x;
          const dy = p.y - q.y;
          const sq = dx * dx + dy * dy;
          if (sq < maxSq) {
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(q.x, q.y);
            ctx.strokeStyle = `rgba(${rgb}, ${lineAlpha * (1 - sq / maxSq)})`;
            ctx.lineWidth = 0.6;
            ctx.stroke();
          }
        }

        if (mouse.x !== null) {
          const dx = p.x - mouse.x;
          const dy = p.y - mouse.y;
          const sq = dx * dx + dy * dy;
          if (sq < 22500) {
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(mouse.x, mouse.y);
            ctx.strokeStyle = `rgba(${rgb}, ${0.5 * (1 - sq / 22500)})`;
            ctx.lineWidth = 1;
            ctx.stroke();
          }
        }
      }
    }

    const loop = (time) => {
      frameId = requestAnimationFrame(loop);
      if (document.hidden || time - lastFrame < FRAME_MS) return;
      lastFrame = time;
      draw();
    };

    const onMove = (event) => { mouse.x = event.clientX; mouse.y = event.clientY; };
    const onLeave = () => { mouse.x = null; mouse.y = null; };

    window.addEventListener('resize', resize);
    resize();
    if (!reduceMotion) {
      window.addEventListener('mousemove', onMove, { passive: true });
      window.addEventListener('mouseout', onLeave);
      frameId = requestAnimationFrame(loop);
    }

    return () => {
      window.removeEventListener('resize', resize);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseout', onLeave);
      cancelAnimationFrame(frameId);
    };
  }, [context, highContrast, theme]);

  if (highContrast) return null;
  return <canvas ref={canvasRef} className="absolute inset-0 z-0 pointer-events-none" aria-hidden="true" />;
};

export default NetworkBackground;
