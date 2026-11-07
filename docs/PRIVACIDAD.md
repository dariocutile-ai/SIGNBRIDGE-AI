# Privacidad y tratamiento de datos

## Flujos observados

- La cámara se procesa en el navegador con MediaPipe. El worker, el modelo Holistic y WASM se sirven desde assets locales preparados al instalar/construir el frontend; el navegador no descarga scripts de MediaPipe desde jsDelivr. Los frames de video no se envían al backend; el cliente transmite landmarks para predicción/captura.
- Las predicciones se guardan localmente en `logs/predictions.csv` y SQLite; el registro está activado por defecto y puede desactivarse en el panel de privacidad.
- El aviso de posible señal de alerta se activa por palabras reconocidas o escritas y es una heurística; no confirma una emergencia. La alerta permanece en memoria por unos segundos y no persiste el texto ni el identificador del operador.
- El chat guarda texto en `ai_messages` de SQLite para contexto. La opción “Borrar memoria del chat” elimina esa tabla de mensajes mediante una petición autenticada y borra la caché volátil.
- La IA externa está desactivada por defecto en dos controles: el operador debe habilitar `SIGNBRIDGE_ALLOW_EXTERNAL_AI=true` en el backend y activar “Permitir enviar texto del chat a proveedores externos” en ajustes. Si el permiso de usuario está apagado, el cliente selecciona el modo local y el backend bloquea proveedores externos aunque se llame manualmente a la API. Al permitirlo, mensajes, contexto y resumen conversacional se pueden enviar al proveedor elegido. Las claves permanecen en el backend.
- Los ajustes, sesiones, actividad y memoria se guardan localmente en `signbridge.sqlite3`. Restablecer el dataset/modelo no elimina esa base de datos.

## Secuencias dinámicas

- El navegador envía landmarks de manos, postura, malla facial y blendshapes; no envía video. SQLite conserva el identificador de captura, etiqueta, HMAC del código de participante, número de fotogramas, duración, versión de características, fecha y payload cifrado. El grupo `development` o `independent_test` también va dentro del payload cifrado.
- `SIGNBRIDGE_SEQUENCE_ENCRYPTION_KEY` cifra y descifra los landmarks y permite reproducir el HMAC de firmante. Conserva la clave original: si se pierde o cambia, las secuencias anteriores dejan de ser utilizables para entrenamiento y el mismo firmante ya no tendrá el mismo HMAC. `SIGNBRIDGE_MODEL_INTEGRITY_KEY` firma los artefactos del modelo; no descifra capturas. No imprimas ni registres los valores de ninguna clave.
- La aplicación no define una caducidad automática de capturas. Permanecen en SQLite hasta que el operador elimina cada secuencia. Esa eliminación también invalida el modelo derivado y elimina su historial de rollback. Los respaldos del sistema operativo deben incluirse en la política de retención local.
- El código de participante se necesita en el formulario y la solicitud para obtener el HMAC, pero no se guarda como texto ni se incluye en los mensajes de log de captura. La etiqueta de la seña y los metadatos enumerados arriba sí quedan visibles en SQLite.

## Reconocimiento en este equipo

Con el ajuste «Reconocer señas en este equipo», los landmarks se evalúan en el navegador y no se envían al servidor para predecir. Si el registro de predicciones está activo, solo se envían la etiqueta, la confianza y el tiempo de inferencia (el servidor rechaza cualquier otro campo).

## Recomendaciones de operación

- Informar a cada usuario antes de activar cámara, captura o proveedores externos.
- Evitar introducir datos identificables o clínicos en el chat externo.
- Usar cuentas de sistema y volúmenes locales protegidos; restringir permisos del archivo `.env` y de SQLite.
- Respaldar datos antes de borrar o actualizar artefactos. Definir retención organizacional y política de borrado antes de distribuir el producto.

Este documento describe el comportamiento implementado en el repositorio; no es una política legal ni acredita cumplimiento de leyes de privacidad.
