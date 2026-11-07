# Transformación integral: avatar 3D, rediseño UI, backend modular, roles y estudio de señas

Rama `feat/transformacion-integral` → `main` · 7 commits · 224 archivos (+25 156 / −5 708)

## Resumen

Esta PR reúne la modernización del producto en cinco frentes:

1. **Intérprete 3D** (VRM, three.js) que firma saludos y puede **aprender señas grabadas con la cámara**.
2. **Rediseño de la interfaz** con identidad propia, tema claro/oscuro, dashboard nuevo y tutorial guiado.
3. **Backend modular**: `api_server.py` pasa de 1 424 a 145 líneas.
4. **Seguridad operativa**: roles `viewer < operator < admin`, bitácora de auditoría y migraciones SQLite versionadas.
5. **Calidad**: 40 pruebas de frontend (antes 0), 53 de backend (antes 34), CI ampliada y 0 violaciones de accesibilidad (axe).

> **Importante:** las señas del avatar **no están validadas como LSBO**. Las predefinidas son borradores hechos a mano y las grabadas empiezan como borrador; solo una persona que firma LSBO puede validarlas (flujo incluido en la PR). La interfaz lo indica en todo momento.

## Cambios por área

### Avatar y estudio de señas
- Modelo VRM neutro generado por script (`signbridge-web/scripts/generate-avatar.mjs`), reproductor de clips, imitación en vivo con MediaPipe + Kalidokit.
- **Estudio de señas**: grabar (cuenta atrás, ≤ 6 s a 15 fps), recortar, previsualizar, avisos de calidad, consentimiento y guardado como borrador.
- Biblioteca en SQLite (`avatar_clips`, migración 3) y API `/api/avatar/clips` (crear: operator; validar/borrar: admin). Se guardan rotaciones de huesos, **nunca video ni landmarks crudos**.
- Una seña grabada reemplaza al borrador predefinido y se enlaza con el texto (`BUENOS_DIAS` ↔ «buenos días»).
- Guía en `docs/AVATAR.md`.

### Interfaz
- Identidad «Altiplano» (índigo + coral, Manrope empaquetada), logotipo, sistema de botones y tokens en `index.css`.
- Tema claro/oscuro conmutable (escalas de color invertidas por variables CSS; sin destello al cargar).
- Dashboard nuevo: KPIs animados, indicadores circulares, avisos derivados de métricas reales, actividad reciente, tabla ordenable (TanStack Table), widgets personalizables y auditoría (solo admin).
- Primitivas reutilizables en `src/ui` (Modal Radix, Tip, Skeleton, Sparkline, RadialGauge…) y diálogos accesibles unificados.
- Tutorial guiado que resalta elementos reales; login rediseñado; fondo animado optimizado (≤ 44 partículas, ~30 fps, pausa con pestaña oculta).
- Responsive: intérprete y chat en cajón con pestañas en tablet/móvil.
- Detalle en `docs/DISENO.md` (incluye la evaluación de herramientas y por qué se descartaron Tremor, MUI, ECharts, GSAP, etc.).

### Backend
- `backend/core/runtime.py` (estado compartido), `backend/api/schemas.py` y 10 routers en `backend/api/endpoints/`. Las **43 rutas originales se conservan** (verificado comparando el AST antes/después); `api_server.py` reexporta los nombres para compatibilidad.
- Roles configurables con `SIGNBRIDGE_OPERATOR_ROLES`; **sin esa variable todos los operadores siguen siendo admin** (sin cambio de comportamiento).
- Auditoría (`audit_log`, `GET /api/audit`): inicios de sesión, accesos denegados y acciones administrativas; nunca guarda usuario escrito ni contraseña.
- Migraciones versionadas (`backend/database/migrations.py`): 1 baseline, 2 `audit_log`, 3 `avatar_clips`. Son **solo aditivas**.

### Calidad y herramientas
- Vitest en frontend e integrado en CI; pruebas nuevas de roles, auditoría, migraciones, contrato de autenticación por ruta y clips.
- `axe-core` (solo desarrollo): 0 violaciones WCAG 2.0/2.1 A/AA en acceso, 6 modos, diálogos, cajón y tutorial, en ambos temas.
- Higiene del repo: `signbridge.sqlite3` y datos temporales dejan de versionarse.
- Vite: service worker desactivado en desarrollo y `optimizeDeps` explícito (evita re-optimizaciones que duplicaban React).

## Cómo probar

```bash
python -m pytest -q                      # 53 pruebas de backend
cd signbridge-web
npm ci && npm run lint && npm test && npm run build
python ../api_server.py                  # backend en :8080
npm run dev                              # frontend en :5173
```

Manual sugerido: iniciar sesión → Tutorial → alternar tema → Estadísticas (personalizar widgets) → abrir el estudio de señas, grabar con la cámara, guardar, validar como admin → comprobar que el avatar firma la seña cuando la IA responde con ese texto.

## Riesgos y notas para quien revise

- **Migraciones**: al arrancar, la base existente recibe dos tablas nuevas (`audit_log`, `avatar_clips`). No se modifica ni borra nada; aun así conviene copiar `signbridge.sqlite3` antes del primer arranque.
- **Reinicio y caché**: tras actualizar, reiniciar `npm run dev` y limpiar los datos del sitio una vez (el service worker antiguo servía código viejo).
- **Tamaño**: el diff incluye `holistic_landmarker.task` (13 MB, modelo de MediaPipe verificado por hash) y el avatar `avatar.vrm` (~0,3 MB).
- **Cámara real sin probar**: el flujo de grabación se verificó con fotogramas sintéticos. Falta una prueba con persona y cámara real; si el avatar usa la mano contraria, hay un conmutador en el estudio y `RIG_AXIS_SIGN` en `src/avatar/solver.js`.
- **Archivos de auditoría previa** (`docs/auditoria_integral_signbridge_ai_2_0/`) se incluyen tal cual; contienen texto de hallazgos (p. ej. la clave por defecto antigua), no secretos reales.
- Los saludos del avatar siguen siendo borradores sin validar por una persona sorda/intérprete.

## Pendiente (fuera de esta PR)
- Validación de las señas con una persona que firma LSBO y ampliación del vocabulario.
- Pruebas de interfaz de extremo a extremo (Playwright).
- Medición de rendimiento en móviles de gama baja.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
