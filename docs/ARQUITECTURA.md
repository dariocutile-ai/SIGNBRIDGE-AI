# Arquitectura actual y modernización

```text
React + Vite + Tauri
  ├─ sesión JWT en memoria
  ├─ cámara / MediaPipe Holistic local en Web Worker
  └─ REST + WebSocket autenticados
          │ loopback
FastAPI (api_server.py, entrada compatible)
  ├─ backend/security: JWT, bcrypt, límites de login, firma HMAC de artefactos
  ├─ backend/api/routes: API versionada
  ├─ backend/ai: router multi proveedor, memoria, caché, reglas offline
  ├─ backend/services: ajustes, métricas y servicio IA
  ├─ backend/database: SQLite local
  └─ predictor / model_manager: inferencia y entrenamiento scikit-learn/TensorFlow
```

El backend enlaza a `127.0.0.1` por defecto; Docker lo establece en `0.0.0.0` dentro de la red del contenedor y Compose publica solo en loopback. SQLite permanece como base local, sin migración destructiva ni cambio de esquema. `api_server.py` sigue siendo punto de entrada.

El entrenamiento por fotograma separa muestras antes de aplicar aumentos y ajusta el escalador solo con entrenamiento. El CSV actual no tiene metadatos fiables de firmante o sesión; su evaluación no mide generalización a personas nuevas.

El flujo por fotograma clasifica una seña aislada. La estabilización y el buffer de palabras producen una sugerencia de secuencia, no una traducción gramatical de frases LSBO.

El flujo temporal usa landmarks locales de manos, postura y rostro. Los grupos de desarrollo y prueba final se guardan dentro del payload cifrado, sin añadir columnas a SQLite. La validación leave-one-participant-out usa solo desarrollo; el candidato final se ajusta solo con desarrollo y se comprueba con firmantes reservados. El conjunto actual no tiene una cohorte de prueba independiente, por lo que no permite activar un candidato nuevo.

El service worker usa `NetworkOnly` para rutas `/api/` y cachea por separado assets estáticos y archivos locales de MediaPipe. El video no se envía ni se persiste; las peticiones de captura contienen landmarks.

## Contrato de la API y tipos del frontend

El backend es la fuente de verdad: los modelos Pydantic de `backend/api/schemas.py` (incluidos los de respuesta) se publican en el esquema OpenAPI. `npm run api:types` (en `signbridge-web`) exporta ese esquema (`scripts/export_openapi.py`) y genera `src/api/schema.d.ts`; `src/api/types.ts` expone alias legibles y `src/api/client.ts` el cliente tipado. La integración continua regenera los tipos y falla si no coinciden con lo versionado. El resto del frontend (JavaScript) se migra a TypeScript módulo a módulo: `npm run typecheck` revisa solo los `.ts`.
