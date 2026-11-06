# Seguridad operativa

## Configuración inicial

- `.env` contiene los secretos locales; se excluye de Git. `.env.example` contiene únicamente marcadores ficticios.
- `JWT_SECRET_KEY` y `SIGNBRIDGE_MODEL_INTEGRITY_KEY` deben ser secretos aleatorios independientes, de 32 bytes o más.
- Los operadores se definen como hashes bcrypt en `SIGNBRIDGE_OPERATOR_HASHES`. El generador interactivo impone longitud mínima y no imprime la contraseña.
- Si una credencial real estuvo en el código o en documentación anterior, rotarla/revocarla en el proveedor correspondiente; editar el repositorio no invalida una clave ya expuesta.

## Controles implementados

- JWT HS256 con secreto obligatorio, emisor/audiencia, expiración y sujeto validados.
- Todas las rutas operativas y WebSockets requieren autenticación; health check público devuelve información mínima.
- Intentos de login limitados en memoria y operaciones privilegiadas con límites de frecuencia. El limitador de login es por proceso: para varios workers se requiere un almacén compartido.
- Validación de dimensiones, finitud de landmarks, tamaño de payload, enumeraciones y rangos de configuración.
- CORS de orígenes locales permitidos, sin credenciales de navegador, cabeceras de seguridad y respuestas sin caché.
- Consultas SQLite parametrizadas; operaciones de reset y sustitución de modelos preparan copias locales.
- `pickle` y Keras se cargan solo si su digest coincide con un manifiesto HMAC firmado con una clave externa al archivo de modelo; Keras usa `safe_mode`.
- IA externa desactivada por defecto. Se habilita expresamente desde el backend.

## Límites y riesgos restantes

- La firma HMAC protege contra sustitución accidental/aislada de artefactos, pero no contra un atacante que pueda modificar los artefactos y leer o cambiar el secreto de integridad en la misma máquina.
- Los modelos históricos sin firma confiable quedan bloqueados. No se calculó una firma y se aceptó para ellos; se necesita validación fuera de banda o reentrenamiento.
- Los WebSockets aún aceptan un token en query para compatibilidad. Debe retirarse tras actualizar todos los clientes antiguos.
- El rate limit usa estado local del proceso y puede reiniciarse al reiniciar el servicio.
- CORS y loopback no sustituyen TLS ni controles de red para una instalación expuesta fuera del equipo local.
- No se ejecutó un análisis de vulnerabilidades de dependencias ni una revisión de penetración en esta sesión.

## Marcos considerados (consulta: 16 de octubre de 2026)

- ISO/IEC 25010:2023 para calidad del producto; ISO/IEC 27001:2022 (con Amd 1:2024) e ISO/IEC 27002:2022 como referencias de seguridad.
- ISO/IEC 27701:2025 para gestión de privacidad; ISO/IEC 42001:2023, ISO/IEC 23894:2023 e ISO/IEC 42005:2025 para gestión e impacto de IA.
- ISO/IEC/IEEE 12207:2026 para ciclo de vida; ISO/IEC/IEEE 29148:2018 para requisitos; ISO/IEC/IEEE 29119-1:2022 para conceptos de pruebas.
- OWASP Top 10:2025, OWASP API Security Top 10:2023 y OWASP ASVS 5.0.0 como referencias para futuras verificaciones.
- NIST CSF 2.0 y AI RMF 1.0. NIST SP 800-218 SSDF 1.1 es la edición final consultada; SSDF 1.2 figura como borrador público y el AI RMF 1.0 está en revisión.
- WCAG 2.2 es una recomendación W3C y fue adoptada como ISO/IEC 40500:2025. Se aplicaron algunos criterios de teclado, foco, etiquetas y reducción de movimiento, pero no se realizó una auditoría WCAG ni se afirma nivel AA.

Se aplicaron controles técnicos parciales relacionados con estos marcos; no se ejecutó una auditoría de conformidad, certificación, evaluación de impacto organizacional ni análisis de riesgos con partes interesadas. [ISO/IEC 25010:2023](https://www.iso.org/standard/78176.html), [ISO/IEC 27701:2025](https://committee.iso.org/standard/27701), [ISO/IEC 42001:2023](https://www.iso.org/standard/42001), [ISO/IEC 23894:2023](https://www.iso.org/standard/77304.html), [ISO/IEC 42005:2025](https://committee.iso.org/standard/42005), [ISO/IEC/IEEE 12207:2026](https://www.iso.org/standard/90219.html), [ISO/IEC/IEEE 29148:2018](https://www.iso.org/standard/72089.html), [ISO/IEC/IEEE 29119-1:2022](https://www.iso.org/standard/81291.html), [ISO/IEC 27001:2022](https://www.iso.org/standard/27001), [ISO/IEC 27002:2022](https://committee.iso.org/standard/iso-iec-27000-family), [WCAG 2.2](https://www.w3.org/TR/WCAG22/), [ISO/IEC 40500:2025 announcement](https://www.w3.org/press-releases/2025/wcag22-iso-pas/), [NIST CSF 2.0](https://www.nist.gov/cyberframework), [NIST SSDF status](https://csrc.nist.gov/projects/ssdf/publications), [NIST AI RMF status](https://www.nist.gov/itl/ai-risk-management-framework), [OWASP Top 10:2025](https://owasp.org/projects/top-ten), [OWASP API Security Top 10:2023](https://api-security.owasp.org/editions/2023/en/0x03-introduction/), [OWASP ASVS 5.0.0](https://owasp.org/projects/asvs).

## Roles y auditoría

- **Roles**: `viewer` (solo lectura) < `operator` (predice, captura, usa la IA) < `admin` (entrena, reinicia datos, borra secuencias, borra la memoria de IA y consulta la auditoría). Se configuran con `SIGNBRIDGE_OPERATOR_ROLES` (ver `.env.example`). Sin esa variable, todos los operadores son `admin` (comportamiento anterior). El rol se consulta en cada petición, por lo que un cambio de configuración surte efecto al reiniciar el servidor sin depender de tokens ya emitidos.
- **Auditoría**: tabla `audit_log` en SQLite con fecha, actor, rol, acción, resultado, objetivo, IP y detalle. Se registran inicios de sesión (correctos, fallidos y limitados; nunca el usuario escrito ni la contraseña), accesos denegados (403) y acciones administrativas (`train_model`, `reset_data`, `sequence_model_train`, `sequence_model_rollback`, `sequence_delete`, `ai_history_clear`). Consulta: `GET /api/audit?limit=100&action=login` (solo `admin`).
- **Migraciones**: `backend/database/migrations.py` aplica cambios de esquema versionados y registra cada uno en `schema_migrations`. Para cambiar el esquema, añade una migración al final de `MIGRATIONS`; no edites las existentes.
