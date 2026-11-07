# Changelog

## Modernización SignBridge AI 2.0

- Login backend con bcrypt, JWT configurado de forma obligatoria, rate limit y protección de rutas REST/WebSocket.
- Verificación HMAC antes de cargar modelos serializados; los modelos heredados no autenticados se conservan y no se cargan.
- Pipeline de entrenamiento con holdout anterior al aumento de datos, respaldos y metadatos de evaluación/dataset.
- Fallback offline y proveedores externos desactivados por defecto; limpieza explícita de memoria conversacional.
- Validación y persistencia segura de ajustes, límites de entrada, cabeceras, CORS y privacidad de logs.
- Sesión frontend en memoria, login sin credenciales demostrativas, carga diferida de cámara y mensajes de error/reintento de MediaPipe.
- Documentación operativa, archivo de ejemplo de entorno, Docker endurecido y workflow CI sin despliegue.

## Transformación integral (en curso)

- Avatar 3D VRM (three.js + three-vrm) con reproductor de clips, imitación en vivo con MediaPipe/Kalidokit y respuestas de la IA firmadas (saludos en borrador, sin validar como LSBO).
- Pruebas de frontend con Vitest (glosas, clips, reproductor, assets de señas) integradas en CI.
- Higiene del repositorio: la base SQLite local y los datos temporales de pruebas dejan de versionarse.
- Corrección: la etiqueta de la seña actual del avatar ahora se limpia al terminar la cola.
- Rediseño de interfaz "Altiplano": paleta índigo/coral, tipografía Manrope incluida en el paquete, logotipo propio, sistema de botones, panel Intérprete 3D responsive (cajón con pestañas en tablet/móvil), login con contraseña visible/oculta, estadísticas con gráficos responsivos y estados vacíos. Detalles en docs/DISENO.md.
- Desarrollo: el service worker PWA ya no se activa en `npm run dev` (servía código desactualizado).
- Tema claro/oscuro conmutable, sistema de primitivas `src/ui` (modal Radix, tooltip, skeleton, indicador circular, sparkline, contador animado, tarjeta spotlight) y nuevo dashboard con widgets personalizables, avisos derivados de métricas reales, actividad reciente y tabla ordenable (TanStack Table). Notificaciones globales de conectividad. Fondo animado optimizado.
- Diálogos accesibles unificados con Radix (Ajustes, Glosario, Perfil, Estadísticas), selector de tema en Ajustes, tutorial guiado que resalta elementos reales (reemplaza al asistente anterior) y carga diferida de los gráficos.
- Backend: `api_server.py` dividido en `backend/core/runtime.py`, `backend/api/schemas.py` y 10 routers por dominio (43 rutas verificadas por AST), roles viewer/operator/admin, bitácora de auditoría (`GET /api/audit`) y migraciones SQLite versionadas, con pruebas.
- Frontend: el rol del operador (Solo lectura / Operador / Administrador) se muestra en el perfil; Entrenar, Reset, borrar secuencias y borrar memoria del chat se deshabilitan sin rol de administrador, y el panel de Estadísticas incluye un widget de auditoría solo para administradores.
- Accesibilidad: auditoría axe-core con 0 violaciones en ambos temas (acceso, modos, diálogos, cajón y tutorial); botón flotante de chat reubicado en tablet.
- Avatar real: estudio de señas (grabar con la cámara, recortar, previsualizar, guardar como borrador y validar por un administrador), biblioteca de clips en SQLite (migración 3, API /api/avatar/clips con roles y auditoría) y señas grabadas que reemplazan a los borradores predefinidos. Ver docs/AVATAR.md.
- Calidad: ruff (configuración en pyproject.toml) y corrección de 92 avisos; CI con pip-audit, CodeQL y Dependabot; 26 pruebas de extremo a extremo con Playwright (incluye accesibilidad axe y el estudio de señas). Correcciones halladas por las pruebas: Escape cerraba un tooltip en vez del diálogo, el tutorial perdía el foco al avanzar, indicador sin datos sin valor ARIA y encabezado de nivel 1 en el acceso móvil.
- Frontend: TanStack Query (estado de API, dashboard y señas del avatar; caché vaciada al cerrar sesión).
- Entrenamiento en segundo plano: trabajos encolados de uno en uno (/api/train/jobs), historial permanente (training_runs, migración 4) y widget de historial en Estadísticas; la interfaz ya no se bloquea al entrenar.
- TypeScript gradual: tsconfig estricto para los .ts (allowJs), typescript-eslint, tipos generados desde el esquema OpenAPI del backend (`npm run api:types`, comprobado en CI), cliente tipado para avatar/auditoría/entrenamiento y módulos puros migrados (roles, alertas, grabación, trabajos de entrenamiento). Los endpoints nuevos declaran modelos de respuesta.
- Reconocimiento en el navegador (ONNX Runtime Web): tras cada entrenamiento con scikit-learn el backend exporta el modelo (escalador incluido) a ONNX y lo sirve con `ETag` (`GET /api/model/browser[/file]`); el ajuste «Reconocer señas en este equipo» ejecuta la inferencia en el navegador (sin enviar landmarks, sin red, con vuelta automática al servidor si falla) y registra solo etiqueta, confianza y tiempo (`POST /api/predictions/record`). Pruebas de equivalencia scikit-learn ↔ ONNX (pytest) y navegador ↔ servidor (Playwright).
