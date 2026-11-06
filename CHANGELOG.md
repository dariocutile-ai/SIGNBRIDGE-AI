# Changelog

## Modernización SignBridge AI 2.0

- Login backend con bcrypt, JWT configurado de forma obligatoria, rate limit y protección de rutas REST/WebSocket.
- Verificación HMAC antes de cargar modelos serializados; los modelos heredados no autenticados se conservan y no se cargan.
- Pipeline de entrenamiento con holdout anterior al aumento de datos, respaldos y metadatos de evaluación/dataset.
- Fallback offline y proveedores externos desactivados por defecto; limpieza explícita de memoria conversacional.
- Validación y persistencia segura de ajustes, límites de entrada, cabeceras, CORS y privacidad de logs.
- Sesión frontend en memoria, login sin credenciales demostrativas, carga diferida de cámara y mensajes de error/reintento de MediaPipe.
- Documentación operativa, archivo de ejemplo de entorno, Docker endurecido y workflow CI sin despliegue.
