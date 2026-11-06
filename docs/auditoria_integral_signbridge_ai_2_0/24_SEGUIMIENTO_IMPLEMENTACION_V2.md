# Seguimiento de implementación SignBridge AI 2.0

Estado actualizado: **2026-10-16**. El detalle de cambios, supuestos y evidencia está en [`23_INFORME_IMPLEMENTACION_V2.md`](23_INFORME_IMPLEMENTACION_V2.md).

## COMPLETADO Y VERIFICADO

- [x] Se inspeccionó la auditoría y se comprobó el estado del repositorio antes de cambios; se mantuvieron intactos los cambios preexistentes en SQLite.
- [x] Autenticación de operador con bcrypt, JWT con clave obligatoria y comprobaciones de firma/algoritmo/emisor/audiencia/expiración/sujeto; pruebas negativas para accesos/token inválido.
- [x] Protección de rutas operativas y WebSockets probada: solicitud anónima a entrenamiento rechazada, WebSocket con subprotocolo y validación de entrada cubierta.
- [x] Integridad de modelos HMAC antes de `pickle.load`; casos de artefacto sin firma/manipulado no llegan a deserialización; pruebas sintéticas de carga firmada.
- [x] Split de ejemplos crudos previo a aumentos y ajuste de scaler solo con entrenamiento, probado sin solapamiento entre particiones.
- [x] Gate de doble autorización para IA externa y fallback offline probado; borrado autenticado de memoria conversacional cubierto.
- [x] Fix de cierre de conexiones SQLite de memoria, confirmado al ejecutar pruebas temporales en Windows.
- [x] Compilación Python: `py_compile` aprobado.
- [x] Backend: `python -m pytest -q` — 26 aprobadas y 8 subtests aprobados; 0 fallidas.
- [x] Frontend: `npm run lint` y `npm run build` aprobados.
- [x] Smoke local anterior: `/health` respondió 200 y POST anónimo de entrenamiento respondió 401.
- [x] `git diff --check` completado con exit 0.
- [x] Actualizados README, guías técnicas, changelog, ejemplos de entorno, CSP, configuración del frontend y presentación honesta del estado del modelo.
- [x] Revisado el dataset conservado: 2,900 filas, 126 features, 29 clases balanceadas con 100 muestras por clase; sin duplicados, faltantes ni features no numéricas en la revisión local.

## IMPLEMENTADO, PERO NO VERIFICADO

- [ ] Dockerfile/Compose actualizados con healthcheck, usuario no root, persistencia y directorios requeridos; la construcción/arranque no se verificó porque Docker CLI no está disponible.
- [ ] Workflow CI creado; no se ejecutó en un runner remoto.
- [ ] CSP/permisos Tauri actualizados; paquete de escritorio no generado ni ejecutado.
- [ ] Manejo de carga/fallo/reintento de MediaPipe en frontend; no hubo prueba interactiva de cámara ni descarga local. El recurso sigue en CDN.
- [ ] Mejoras de foco, nombres accesibles, reducción de movimiento y textos; no se ejecutó auditoría automática WCAG ni validación con lectores de pantalla/usuarios.
- [ ] Protección de rate limit probada en proceso local; el almacenamiento de límites es local al proceso y no se ha validado en despliegue distribuido.
- [ ] Smoke de entrenamiento TensorFlow solo con datos sintéticos temporales; no verifica la calidad del modelo real.

## PENDIENTE

- [ ] Configurar `.env` local con JWT secret, clave de integridad distinta y operador; no se incluyeron credenciales ficticias utilizables.
- [ ] Validar y firmar conscientemente un artefacto real o entrenar una nueva versión con evaluación independiente; los modelos antiguos sin manifiesto se conservan y son rechazados por predictor.
- [ ] Registrar firmante/sesión y establecer prueba representativa; el dataset actual no contiene esa procedencia.
- [ ] Implementar captura/evaluación de secuencias si se requiere reconocimiento dinámico.
- [ ] Medir latencia de cámara a UI, FPS, CPU, memoria, uso de DB y sesiones largas en hardware objetivo.
- [ ] Medir cobertura; instalar/configurar una herramienta apropiada solo en entorno con dependencia disponible.
- [ ] Revisar dependencias con base actual de avisos, y ejecutar browser/e2e y pruebas accesibles.
- [ ] Completar distribución offline/local de MediaPipe y verificar instalación/actualización de escritorio.
- [ ] Migrar clientes WebSocket heredados del token por query y retirar ese transporte.
- [ ] Decidir política para que `signbridge.sqlite3` deje de estar versionado, si corresponde; requiere revisión del propietario por su estado modificado preexistente.

## BLOQUEADO POR UNA LIMITACIÓN EXTERNA

- [ ] Construcción y arranque de Docker: Docker CLI/daemon no está disponible en el entorno de esta sesión.
- [ ] Escaneo de vulnerabilidades actuales de paquetes: no se ejecutó un escáner con base de avisos actualizada disponible localmente; no se infiere que las dependencias estén libres de CVE.
- [ ] Rotación de credenciales de proveedores: no se puede confirmar si la credencial de demostración redactada fue válida ni administrar cuentas externas desde este entorno. Si fue real, el propietario debe revocarla.
- [ ] Validación de generalización por firmante, nuevos datos temporales y revisión de consentimiento: requiere captura/datos y evaluación humana que no existen en el repositorio actual.
