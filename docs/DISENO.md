# Sistema de diseño SignBridge ("Altiplano")

Identidad: tintas índigo muy oscuras + coral cálido. El logotipo es un puente en arco (el puente entre señante e intérprete).

## Tokens (`signbridge-web/src/index.css`)

- Escala `sky-*` redefinida como **acento de marca** (coral). Toda clase `bg-sky-*`, `text-sky-*`, etc. hereda la marca.
- Escala `slate-*` redefinida como **superficies** (tinta índigo).
- Variables: `--brand`, `--brand-soft`, `--lake` (estado correcto/en vivo), `--sun` (avisos/borradores), `--line`, `--radius-card`.
- Tipografía: Manrope Variable, incluida en el paquete (sin CDN, coherente con el modo local/offline).

## Componentes base (`src/App.css`)

- Botones: `.btn-primary` (una acción principal por pantalla), `.btn-secondary`, `.btn-quiet-danger`.
- Intérprete 3D: `.interpreter-card`, `.gloss-chip`, `.speed-chip`, `.switch-row`.
- Cajón móvil/tablet: `.drawer-tabs` (Chat IA / Intérprete).

## Contraste (WCAG AA, medido)

Texto sobre superficie 14,4:1 · slate-400 5,6:1 · slate-500 5,1:1 · coral sobre superficie 7,3:1 · texto oscuro sobre CTA coral 6,6:1.

## Responsive

- ≥1280 px: columna derecha con intérprete + chat.
- <1280 px: el intérprete y el chat viven en el cajón lateral con pestañas (un solo canvas WebGL a la vez).
- <768 px: navegación inferior de 6 elementos y botón flotante de chat.

## Pruebas visuales

`/.claude/launch.json` incluye `signbridge-web-qa` (puerto 5174, API proxy a un backend de prueba en 8090 con datos temporales).

## Tema claro y oscuro

- Selector en la cabecera (icono sol/luna). Preferencia guardada en este navegador (`signbridge-color-scheme`) y, por defecto, el tema del sistema.
- Implementación: el tema claro **invierte las escalas de color** (`slate`, `sky`, `emerald`, `amber`, `rose`, `purple`, `violet`) y `--color-white` mediante variables CSS en `index.css`, de modo que los componentes no necesitan variantes `dark:`. Las zonas que deben seguir oscuras (video de cámara) usan la clase `keep-dark`.
- El tema se aplica antes del primer pintado (script en `index.html`) para evitar destellos.

## Herramientas evaluadas (decisión y motivo)

| Herramienta | Decisión | Motivo |
|---|---|---|
| Tailwind CSS v4 | Se mantiene | Ya integrado; los tokens viven en `@theme`. |
| Radix UI (`dialog`, `tooltip`) | **Incorporada** | Accesibilidad resuelta (foco, Escape, aria) sin imponer estilos; compatible con React 19. |
| shadcn/ui | Solo como patrón | Es copiar-y-pegar sobre Radix + Tailwind; adoptamos el patrón (`src/ui`) sin su CLI para no duplicar el sistema de tokens propio. |
| Motion / Framer Motion | Se mantiene | Ya en uso (`MotionConfig reducedMotion="user"`); se añadieron contadores y modales animados. |
| Recharts 3 | Se mantiene | Gráficos responsivos con `ResponsiveContainer`; ECharts/Chart.js/D3 añadirían 300 kB+ sin necesidad. |
| TanStack Table v8 | **Incorporada** | Orden, búsqueda y paginación accesibles (~15 kB); solo en el chunk del dashboard. |
| Sonner | Se mantiene, ahora global | Un único `Toaster` con el tema activo; avisos de pérdida/recuperación de conexión. |
| Lucide | Se mantiene | Sistema de iconos único. |
| Tremor | Descartada | Sin confirmación clara de soporte para React 19 / Tailwind v4 y solapa con Recharts + tarjetas propias. |
| Material UI | Descartada | Sistema de diseño propio incompatible con la identidad Altiplano; peso alto. |
| GSAP, Lottie | Descartadas | No hay animaciones complejas de línea de tiempo ni assets Lottie; Motion + CSS bastan. |
| Aceternity / Magic UI / React Bits | Solo ideas | Se implementó a mano el efecto *spotlight* y el contador animado (`src/ui`), sin dependencias nuevas. |
| React Flow | Descartada por ahora | Sin caso de uso de grafos en el producto. |

## Rendimiento

- Fondo de partículas: máx. 44 partículas, ~30 fps, pausado con la pestaña oculta y estático con "reducir movimiento".
- Todas las animaciones nuevas respetan `prefers-reduced-motion`.
- El dashboard carga bajo demanda (chunk propio); el resto de la app no paga su coste.

## Diálogos y tutorial

- Todos los diálogos principales (Estadísticas, Ajustes, Glosario, Perfil) usan `src/ui/Modal.jsx` (Radix Dialog): trampa de foco, Escape, `aria-labelledby/describedby` y animación de entrada y salida.
- **Tutorial guiado** (`src/components/GuidedTour.jsx`): resalta elementos reales mediante atributos `data-tour` (cámara, reconocimiento, intérprete, chat) y selectores de navegación. Si un elemento no está visible (p. ej. en móvil) el paso se muestra centrado. Navegación con teclado (←/→/Esc). Se puede repetir desde Ajustes → «Ver el tutorial de nuevo».
- Ajustes incluye el selector de tema (Sistema / Claro / Oscuro).
- Los gráficos (Recharts) están en `src/dashboard/charts.jsx` y se cargan de forma diferida: el panel de estadísticas pesa ~87 kB y los gráficos ~377 kB solo cuando hay datos.

## Accesibilidad verificada

Se ejecutó **axe-core 4.14** (reglas WCAG 2.0/2.1 A y AA más buenas prácticas) sobre la interfaz en tema oscuro y claro, con **0 violaciones** en:

- Pantalla de acceso, los 6 modos de trabajo (Reconocer, Capturar, Señal dinámica, Entrenar, Academia, Revisión) en escritorio y móvil.
- Estadísticas, Ajustes, Glosario, Perfil, el cajón de Chat/Intérprete y el tutorial guiado.

Correcciones de esta ronda: nombres accesibles en botones de icono (panel técnico y bloqueo), etiqueta del selector de algoritmo, regiones con desplazamiento enfocables por teclado (chat y actividad reciente), `<main>` en el acceso, contraste de rellenos de marca/púrpura/rojo (≥ 4,5:1) y del texto sobre rellenos brillantes en el tema claro, `aria-controls` válidos en el cajón y capa Radix en el tutorial.

Para repetir la auditoría: con el servidor de desarrollo activo, carga `/node_modules/axe-core/axe.min.js` en la consola del navegador y ejecuta `axe.run(document)` en cada pantalla (`axe-core` es solo dependencia de desarrollo).
