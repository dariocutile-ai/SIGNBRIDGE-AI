# Informe de implementación de SignBridge AI 2.0

**Fecha:** 2026-10-16  
**Alcance:** cambios locales sobre el proyecto existente. No se publicó, desplegó ni envió información a proveedores externos.

## A. Resumen ejecutivo

Se modernizó el repositorio existente conservando `api_server.py`, el frontend React/Vite, el backend modular, SQLite, los modelos, el dataset, el historial de modelos y el empaquetado Tauri. No se reconstruyó la aplicación desde cero ni se borraron los datos persistentes.

La línea base disponible tenía 7 pruebas aprobadas, lint y build del frontend aprobados, y un bundle de entrada de aproximadamente 923.68 kB (unos 293 kB gzip). Git ya mostraba cambios locales en `signbridge.sqlite3`; ese archivo se dejó intacto. Los documentos de auditoría estaban sin seguimiento en Git.

Tras los cambios, la compilación Python, las 26 pruebas (más 8 subtests), ESLint, el build de producción y `git diff --check` pasan. El bundle de entrada mide 387.63 kB (122.57 kB gzip). La protección de credenciales, sesiones, rutas privilegiadas, modelos serializados y consentimiento del chat quedó implementada con pruebas locales.

**El backend no está listo para iniciar con autenticación hasta configurar secretos y un operador en `.env`.** Los modelos históricos sin firma confiable se conservan, pero el predictor ahora los rechaza por seguridad. Para recuperar inferencia con un modelo real se requiere validar el artefacto y firmarlo con una clave de integridad controlada por el operador. No se entrenó ni se reemplazó ningún modelo del usuario.

## B. Cambios implementados

- **Backend y seguridad:** `backend/security/auth.py`, `backend/security/model_integrity.py`, rutas `backend/api/routes/`, `backend/config/settings.py`, `backend/realtime/connection_manager.py` y servicios de configuración/IA. `api_server.py` sigue siendo el punto de entrada compatible.
- **Entrenamiento e inferencia:** nuevo `backend/ai/training_pipeline.py`; ajustes en `model_manager.py` y `predictor.py` para separar muestras antes del aumento, evaluar con particiones separadas, conservar respaldos y verificar HMAC antes de deserializar.
- **Persistencia:** corrección del cierre de conexiones SQLite en `backend/ai/memory_manager.py`. No se cambió el esquema ni se migró la base existente.
- **Frontend:** autenticación en memoria, token de WebSocket por subprotocolo, estados de carga/error de MediaPipe, carga diferida de paneles, consentimiento explícito para IA externa, indicadores que ya no presentan métricas históricas no verificadas como accuracy y ajustes de foco/reducción de movimiento. Se conservaron las áreas de cámara, chat, diccionario, dashboard, perfil y ajustes.
- **Configuración e infraestructura:** `.env.example`, `signbridge-web/.env.example`, `.gitignore`, `.dockerignore`, `Dockerfile.api`, `signbridge-web/Dockerfile.web`, `docker-compose.yml`, CSP de Tauri y `.github/workflows/ci.yml`.
- **Documentación:** `README.md`, `CHANGELOG.md` y las guías de instalación, API, arquitectura, seguridad, privacidad, modelos y pruebas. Se redactó una credencial de demostración que aparecía en siete documentos de auditoría; no se reprodujo su valor en este informe.

La lista completa de archivos y el estado por tarea están en [`24_SEGUIMIENTO_IMPLEMENTACION_V2.md`](24_SEGUIMIENTO_IMPLEMENTACION_V2.md).

## C. Seguridad

### Corregido e implementado

- Se quitaron credenciales predeterminadas del inicio de sesión. La autenticación de operador usa hashes bcrypt configurados por entorno; los mensajes de fallo no revelan si el usuario existe. La limitación de intentos es de hasta cinco intentos por minuto y por dirección/identificador, en memoria del proceso.
- JWT requiere una clave configurada de al menos 32 bytes y no acepta marcadores o valores predeterminados. Se emiten tokens HS256 y se verifican firma, algoritmo, emisor, audiencia, sujeto y expiración. La clave no se guarda en el frontend.
- Las rutas operativas REST y los WebSockets de predicción, métricas, chat y administración requieren autenticación. `/health` expone únicamente una señal mínima de disponibilidad. Las rutas validan tipos, rangos y tamaños; se sanitizan errores de validación y se limitan las peticiones.
- CORS se restringe a orígenes locales configurados, sin credenciales de navegador; se añadieron cabeceras de seguridad. Las conexiones WebSocket del frontend envían el JWT en el subprotocolo. El backend conserva compatibilidad con clientes que lo transmiten como parámetro, por lo que esos clientes antiguos deben migrar para evitar exposición del token en URL o logs.
- `pickle` solo se carga después de verificar manifiestos HMAC/SHA-256 con una clave configurada por separado. La comprobación ocurre antes de la deserialización; TensorFlow usa modo seguro cuando está disponible. Entrenamientos nuevos escriben manifiestos y respaldan los artefactos anteriores antes de sustituirlos.
- El control de rutas impide salir de los directorios de datos/modelos configurados. El restablecimiento crea respaldo y no elimina el historial de modelos ni la base SQLite. Se añadieron límites a solicitudes, mensajes y operaciones sensibles.
- La IA externa requiere que el backend tenga habilitada la integración **y** que el operador active expresamente el permiso en ajustes. El valor por defecto es desactivado; sin permiso, el chat utiliza el fallback local. La memoria del chat tiene una operación autenticada de borrado y la interfaz pide confirmación.
- `.env` y artefactos de datos/modelos se excluyen en `.gitignore`; las plantillas contienen marcadores ficticios. Se redactó el valor de demostración hallado en archivos de auditoría.

### Riesgos y acciones pendientes

- No existe `.env` local. Deben crearse una clave JWT, una clave HMAC distinta y un hash bcrypt del operador antes de arrancar el backend. El ejemplo y la guía describen el proceso sin incluir secretos.
- Los límites de login y API son locales al proceso; no coordinan varias réplicas ni sobreviven a reinicios. Para una distribución multiusuario se necesita almacenamiento compartido de rate limits, administración de cuentas y revisión de sesiones.
- La auditoría contenía una credencial de demostración. No se pudo comprobar localmente si alguna credencial externa real fue reutilizada. Si correspondía a una clave válida, el propietario debe revocarla o rotarla; editar el repositorio no invalida secretos ya expuestos.
- Se mantiene el transporte JWT por query para compatibilidad con WebSocket de clientes antiguos. Conviene retirarlo tras migrar esos clientes.
- No se ejecutó un escáner actualizado de vulnerabilidades de dependencias. No se afirma que el sistema esté libre de vulnerabilidades.

## D. Inteligencia artificial

- El dataset local tiene **2,900 filas, 126 características numéricas y 29 clases**, con 100 muestras por clase; la revisión local encontró 0 filas duplicadas, 0 filas incompletas y 0 valores no numéricos. El hash SHA-256 registrado para la versión inspeccionada es `79c287fd6f2cf40b73c22f61f6385b18b2935a07e6e23839fab5cea8823aa86c`.
- El nuevo pipeline divide las muestras originales en entrenamiento y holdout antes de generar aumentos. El `StandardScaler` se ajusta solo sobre entrenamiento; los ejemplos derivados quedan en esa partición. Para TensorFlow hay particiones de entrenamiento, validación y prueba derivadas de muestras originales distintas. El detector de valores atípicos se ajusta solo con entrenamiento.
- La metadata de entrenamientos nuevos registra método, hash y tamaño del dataset, conteos de partición, parámetros, métricas y condición de evaluación. Se identifica como provisional cuando no hay metadatos de firmante/sesión que permitan una evaluación independiente por persona.
- Se ejecutó un smoke test de entrenamiento sintético, aislado en temporales, que verificó las particiones y la carga de un artefacto nuevo firmado. No es una evaluación de calidad del modelo ni una métrica de producto.
- El predictor devuelve estado no verificado cuando encuentra métricas históricas sin método verificable; el dashboard evita presentarlas como accuracy actual. El modelo histórico sin manifiesto confiable se conserva y no se carga automáticamente. No se generó una firma aceptando a posteriori esos archivos.
- El pipeline actual reconoce landmarks estáticos por frame. No hay reconocimiento temporal de movimientos implementado ni datos representativos de varios firmantes/sesiones para demostrar generalización. ONNX no se adoptó: `onnxruntime` no está instalado y no se validó equivalencia con el modelo real.
- No se entrenó con `datos_senas.csv`, no se sustituyó ningún modelo y no se afirma una nueva accuracy. Para completar esa etapa se necesita revisión y firma de un artefacto confiable y un conjunto de prueba independiente con procedencia de firmantes/sesiones.

## E. Backend y frontend

**Backend:** se mantuvo la API existente y `api_server.py`; las rutas pasan por servicios especializados. Se mejoró validación, autorización, errores, límites de payload, disponibilidad de ajustes, métricas y protección de operaciones de administración. Se añadió borrado autenticado del historial conversacional. Las consultas SQLite inspeccionadas usan parámetros. El sistema offline de chat y su fallback multi-proveedor se preservaron; proveedores externos están deshabilitados sin doble autorización.

**Frontend:** se eliminaron credenciales de demostración del formulario de acceso y no se conserva el JWT en `localStorage`. Los paneles de chat y cámara se cargan de forma diferida. El usuario recibe error/reintento si el CDN de MediaPipe no carga y no puede iniciar la cámara antes de que los assets estén listos. Se revisaron nombres accesibles, foco visible, tamaño de texto, mensajes de estado y preferencia de movimiento reducido. La página de entrada ya no afirma cifras o capacidades no sustentadas y distingue el mock ilustrativo del producto.

**Alcance no verificado manualmente:** no se realizó una sesión interactiva de navegador, cámara real, lector de pantalla o teclado con personas usuarias. La dependencia de MediaPipe sigue en CDN; no se incluyó un paquete local porque no está disponible en las dependencias instaladas, así que la cámara no funciona sin conexión si el recurso no está en caché.

## F. Base de datos

- No se alteró el esquema ni se ejecutó migración sobre `signbridge.sqlite3`; no se borraron registros.
- Se añadió aislamiento de pruebas en directorios temporales. Se corrigió un defecto en `MemoryManager`: el contexto de conexión sqlite3 confirmaba transacciones, pero no cerraba el identificador; ahora las operaciones cierran la conexión en `finally`, evitando handles retenidos en Windows.
- El uso de consultas parametrizadas se mantuvo. WAL no se activó porque no se midió concurrencia representativa y no convenía cambiar el comportamiento de la base existente sin esa evidencia.
- La base SQLite ya aparecía modificada antes de esta tarea y permanece modificada/tracked; no se leyó ni sobrescribió durante las pruebas. `.gitignore` impide nuevos archivos SQLite, pero no deja de seguir un archivo ya versionado. Requiere decisión manual del propietario sobre historial y control de versiones.

## G. Pruebas

| Comando/verificación | Resultado |
|---|---|
| `python -m py_compile api_server.py model_manager.py predictor.py backend/security/auth.py backend/security/model_integrity.py backend/ai/training_pipeline.py` | Aprobado, salida 0 |
| `python -m pytest -q` | **26 aprobadas, 8 subtests aprobados, 0 fallidas**, 5.12 s |
| `npm run lint` en `signbridge-web/` | Aprobado |
| `npm run build` en `signbridge-web/` | Aprobado; advertencia de `caniuse-lite` con datos de seis meses |
| `git diff --check` | Aprobado; Git informó advertencias de conversión LF/CRLF de Windows |
| Smoke API local previamente ejecutado con secretos/rutas temporales | `/health` respondió 200; petición sin autenticar a entrenamiento respondió 401; proceso y temporal cerrados |
| Entrenamiento sintético de TensorFlow con rutas temporales | Aprobado como smoke de partición/guardado/carga; no representa calidad predictiva |

La cobertura no se midió (`pytest-cov` no se configuró). No se ejecutó Playwright/Vitest ni pruebas de accesibilidad automatizadas; no se hizo prueba física de cámara. Los tests de API, autenticación, autorización, WebSocket, ajustes, chat offline, borrado de memoria, integridad de modelos y particiones de entrenamiento sí están en la suite local. No se debilitó ninguna aserción para obtener el resultado.

## H. Rendimiento

La comparación reproducible disponible es el build del frontend. El bundle de entrada bajó de aproximadamente **923.68 kB / 293 kB gzip** a **387.63 kB / 122.57 kB gzip** mediante carga diferida y división de chunks. Esto equivale a una reducción aproximada del 58% en el archivo de entrada, no a una medición de tiempo de descarga o render en un dispositivo.

El build final emitió chunks de chat de 450.75 kB, dashboard de 374.05 kB y precache PWA de 1,742.13 KiB. No se midieron latencia de inferencia/E2E, FPS, CPU, memoria o sesiones largas, por lo que no se afirma una mejora en esas métricas.

## I. Infraestructura

- Se actualizaron Dockerfiles, exclusiones, variables, usuario no root, directorios de persistencia, healthcheck y dependencias de Compose por salud de API. Se añadió configuración de CI para compilación/pytest Python, lint y build frontend.
- `docker --version` no se pudo ejecutar porque Docker CLI no está instalado/disponible en el entorno; por ello la imagen y el arranque de Compose están **implementados, pero no verificados**.
- El workflow de GitHub Actions existe, pero no se ejecutó en un runner remoto y no se publicó nada. No hubo despliegue.
- Se ajustó CSP/permisos de Tauri; no se generó ni instaló un paquete de escritorio, así que la distribución continúa sin verificar.

## J. Normativas

Se consideraron como marcos y objetivos, no como certificaciones: ISO/IEC 25010:2023; ISO/IEC 27001:2022 y enmienda 1:2024; familia ISO/IEC 27002:2022; ISO/IEC 27701:2025; ISO/IEC 42001:2023, 23894:2023 y 42005:2025; ISO/IEC/IEEE 12207:2026, 29148:2018 y 29119-1:2022; WCAG 2.2 nivel AA e ISO/IEC 40500:2025; OWASP Top 10:2025, API Security Top 10:2023 y ASVS 5.0; NIST CSF 2.0, SSDF SP 800-218 v1.1 y AI RMF 1.0.

Se implementaron controles técnicos relacionados con autenticación, validación, mínimo privilegio, protección de secretos, autorización, privacidad por configuración, errores y pruebas. No se realizó auditoría formal ni evaluación completa de requisitos; **SignBridge AI no se declara certificado ni conforme en su totalidad**. Referencias oficiales: [ISO 25010](https://www.iso.org/standard/78176.html), [ISO 27001](https://www.iso.org/standard/27001), [familia ISO 27000](https://committee.iso.org/standard/iso-iec-27000-family), [ISO 27701](https://committee.iso.org/standard/27701), [ISO 42001](https://www.iso.org/standard/42001), [ISO 23894](https://www.iso.org/standard/77304.html), [ISO 42005](https://committee.iso.org/standard/42005), [ISO/IEC/IEEE 12207](https://www.iso.org/standard/90219.html), [ISO/IEC/IEEE 29148](https://www.iso.org/standard/72089.html), [ISO/IEC/IEEE 29119-1](https://www.iso.org/standard/81291.html), [WCAG 2.2](https://www.w3.org/TR/WCAG22/), [ISO/IEC 40500:2025](https://www.w3.org/press-releases/2025/wcag22-iso-pas/), [OWASP Top 10](https://owasp.org/projects/top-ten), [OWASP API Security](https://api-security.owasp.org/editions/2023/en/0x03-introduction/), [OWASP ASVS](https://owasp.org/projects/asvs), [NIST CSF](https://www.nist.gov/cyberframework), [NIST SSDF](https://csrc.nist.gov/projects/ssdf/publications) y [NIST AI RMF](https://www.nist.gov/itl/ai-risk-management-framework).

## K. Archivos que requieren atención manual

1. Crear `.env` local con dos claves aleatorias independientes y credenciales de operador configuradas con `scripts/create_operator_hash.py`; mantenerlo fuera de Git.
2. Revisar si la credencial de demostración de los documentos de auditoría alguna vez fue una credencial real reutilizada. Si lo fue, revocarla/rotarla en su proveedor. El valor fue redactado localmente, pero esta sesión no puede revocar cuentas externas.
3. Revisar procedencia y versión del modelo existente. Tras validación independiente, decidir explícitamente si se firma para habilitarlo o se genera un modelo nuevo con datos apropiados; el código no acepta el artefacto histórico por defecto.
4. Decidir manualmente cómo retirar `signbridge.sqlite3` del control de versiones, si esa es la política del propietario. Ya existía una modificación local antes de esta intervención y no se alteró.

## L. Pendientes

- Evaluación real con prueba independiente y datos separados por firmante/sesión; la información de procedencia necesaria no existe en el dataset inspeccionado.
- Firmar y verificar un modelo de producción con una clave confiable; validar equivalencia y desempeño en hardware objetivo.
- Captura consentida de secuencias de movimiento y protocolo temporal para reconocimiento dinámico.
- Incluir MediaPipe local y verificar cámara/offline; ahora depende de CDN.
- Ejecutar escaneo de dependencias en una fuente de avisos actualizada, pruebas de navegador, accesibilidad manual/automatizada y cobertura.
- Medir latencia real, memoria, CPU, FPS, carga y persistencia en sesiones largas.
- Verificar Docker Compose e instalador Tauri en un entorno que tenga las herramientas requeridas.
- Migrar los clientes WebSocket antiguos de token por query a subprotocolo y luego retirar la compatibilidad heredada.
- Revisar retención y base legal para proveedores externos, además de publicar una política de privacidad que refleje la configuración y conducta efectiva del producto.

## M. Próximos pasos

1. Configurar secretos y operador en entorno local; arrancar API y frontend con esa configuración.
2. Validar el modelo de forma independiente, preparar una firma confiable y probar inferencia de cámara antes de reactivar el modelo histórico.
3. Etiquetar dataset por firmante/sesión y capturar datos representativos con consentimiento para evaluación estática y temporal.
4. Completar verificación en Docker/Tauri, automatización CI, escaneo de dependencias y accesibilidad con usuarios.
5. Ejecutar benchmark de extremo a extremo y decidir si se necesita WAL, más división de bundles u optimización de inferencia a partir de mediciones.
6. Definir política de ciclo de vida de SQLite y migrar los clientes WebSocket heredados.
