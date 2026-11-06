# 14 — DOCUMENTACIÓN DEL SISTEMA
# Auditoría Técnica Integral — SignBridge AI → 2.0
# Fecha: 2026-10-16

---

## 1. ESTADO DE LA DOCUMENTACIÓN

| Tipo de documentación | Estado |
|----------------------|--------|
| README.md | BÁSICO — exposición de credenciales |
| Documentación de API | NO EXISTE (sin OpenAPI personalizado) |
| Guía de instalación | BÁSICA en README |
| Guía de usuario | NO EXISTE |
| Documentación de arquitectura | EXISTE — ARCHITECTURE_MODERNIZATION.md |
| Documentación de modelos | EXISTE — model_info.json (técnico) |
| Changelog | NO EXISTE |
| Contribución (CONTRIBUTING.md) | NO EXISTE |
| Licencia (LICENSE) | NO EXISTE |
| Diagrama de arquitectura | NO EXISTE (solo texto) |
| Documentación de API IA | NO EXISTE |
| Comentarios en código | PARCIAL |

---

## 2. ANÁLISIS DEL README.md

**Contenido actual:**
- Descripción básica del proyecto
- Lista de características
- Instrucciones de instalación
- **Credenciales de administrador en texto claro** ← CRÍTICO

**Problema DOC-001:** El README muestra credenciales:
```markdown
## Credenciales de acceso
- **Usuario:** admin
- **Contraseña:** [REDACTADO: credencial expuesta]
```

Esto es un riesgo de seguridad si el repositorio es público o accesible.

---

## 3. DOCUMENTACIÓN DE API

FastAPI genera automáticamente documentación en `/docs` (Swagger UI) y `/redoc`. Esta es la única documentación de API disponible.

**Fortalezas:**
- Modelos Pydantic bien definidos
- Docstrings básicos en algunos endpoints
- FastAPI genera OpenAPI spec automáticamente

**Debilidades:**
- Muchos endpoints sin docstring
- Sin ejemplos de request/response en la documentación
- Sin descripción de códigos de error

---

## 4. COMENTARIOS EN CÓDIGO

**Backend Python:**
- `ModelManager` tiene docstring de clase
- Algunos métodos tienen docstrings informativos
- Muchas funciones en api_server.py no tienen docstrings
- Comentarios en español mezclados con inglés

**Frontend React:**
- CameraPanel.jsx tiene comentarios para secciones importantes:
  ```javascript
  // ==========================================
  // ESTADOS DEL MODULO ACADEMIA (GAMIFICADO)
  // ==========================================
  ```
- La mayoría de funciones no tienen JSDoc
- Algunos comentarios explican decisiones de diseño (bueno)

---

## 5. DOCUMENTACIÓN TÉCNICA EXISTENTE

### docs/ARCHITECTURE_MODERNIZATION.md
**Estado:** ÚTIL pero DESACTUALIZADO  
Describe la migración a backend/ modular. Tiene tabla de prioridades y estructura objetivo. Sin embargo:
- La "Siguiente fase recomendada" ya está parcialmente implementada
- No refleja el estado actual completamente
- No tiene diagramas

---

## 6. DOCUMENTACIÓN RECOMENDADA PARA v2.0

### 6.1 README.md actualizado
```markdown
# SignBridge AI

Sistema de reconocimiento de lengua de señas (LSB) con asistencia por IA.

## Características
- Reconocimiento en tiempo real con MediaPipe + clasificador local
- Chat IA con soporte offline
- Entrenamiento de modelos personalizado
- Panel de métricas y glosario

## Requisitos previos
- Python 3.11+
- Node.js 22+
- Navegador moderno (Chrome recomendado)

## Instalación rápida

1. Clonar el repositorio
2. Configurar variables de entorno:
   cp .env.example .env
   # Editar .env con valores reales

3. Instalar dependencias Python:
   pip install -r requirements.txt

4. Instalar dependencias frontend:
   cd signbridge-web && npm install

5. Arrancar el sistema:
   # Windows:
   start.bat
   # Linux/Mac:
   ./start.sh

6. Abrir http://localhost:5173

## Configuración

Ver .env.example para todas las variables disponibles.
IMPORTANTE: Cambiar JWT_SECRET_KEY antes de cualquier uso en producción.

## Seguridad

Las credenciales de acceso se configuran via variables de entorno.
Ver documentación en docs/SEGURIDAD.md
```

### 6.2 Documentos prioritarios a crear

| Documento | Contenido | Prioridad |
|-----------|-----------|-----------|
| docs/SEGURIDAD.md | Configuración segura, variables de entorno | P0 |
| docs/API.md | Todos los endpoints con ejemplos | P1 |
| docs/GUIA_USUARIO.md | Flujo de captura, entrenamiento, uso | P1 |
| docs/INSTALACION.md | Guía detallada paso a paso | P1 |
| docs/MODELOS.md | Cómo entrenar, evaluar y seleccionar modelos | P2 |
| docs/CONTRIBUCION.md | Guía para contribuidores | P2 |
| CHANGELOG.md | Historial de cambios | P2 |
| LICENSE | Licencia del proyecto | P1 |

---

## 7. DOCUMENTACIÓN DE LA API (PROPUESTA PARCIAL)

### Endpoints principales

**POST /api/auth/token**
```
Descripción: Autenticar operador y obtener token JWT
Body: application/x-www-form-urlencoded
  username: string (requerido)
  password: string (requerido)
Response 200: { access_token: string, token_type: "bearer", operator: string }
Response 401: { detail: "Credenciales incorrectas" }
```

**POST /api/predict**
```
Descripción: Predecir seña a partir de landmarks de manos
Auth: Bearer token requerido
Body: application/json
  { landmarks: number[] }  // 63 o 126 valores (1 o 2 manos)
Response 200: { prediction: string|null, probability: number, inference_ms: number }
Response 422: { detail: "Formato invalido..." }
Rate limit: 300/minuto
```

**POST /api/capture**
```
Descripción: Guardar muestra de seña para entrenamiento
Auth: Bearer token requerido
Body: application/json
  { label: string, landmarks: number[] }
Response 200: { status: "success", message: string }
Response 409: { detail: "El dataset actual usa X valores..." }
Rate limit: 60/minuto
```

**POST /api/train** ⚠️
```
Descripción: Entrenar modelo con datos capturados
Auth: NINGUNA (BUG SEC-003 — debe requerir auth)
Query params: algorithm (random_forest|svm|mlp|tensorflow)
Response 200: { status: "success", message: string, metrics: {...} }
Nota: Tiempo de respuesta ~21 segundos para dataset actual
```

---

## 8. LICENCIA — FALTA DEFINIR

El proyecto no tiene archivo LICENSE. Para un sistema académico/comercial de accesibilidad, debe definirse:

**Opciones recomendadas:**

| Licencia | Uso | Apropiada si |
|---------|-----|-------------|
| MIT | Libre uso y modificación | Proyecto académico público |
| Apache 2.0 | Libre uso con atribución | Proyecto de código abierto profesional |
| CC BY 4.0 | Solo para dataset | El dataset de señas por separado |
| Propietaria | Uso comercial restringido | Si se comercializa |

**Nota importante:** El dataset de señas (datos_senas.csv) puede tener implicaciones de derechos de imagen/datos biométricos si los firmantes no consintieron explícitamente la licencia de sus datos.

---

## 9. TABLA DE HALLAZGOS Y ACCIONES

| ID | Problema | Severidad | Esfuerzo | Prioridad |
|----|----------|-----------|---------|-----------|
| DOC-001 | Credenciales en README | CRÍTICO | 30min | P0 |
| DOC-002 | Sin política de privacidad | ALTO | 4h | P1 |
| DOC-003 | Sin guía de usuario | MEDIO | 8h | P2 |
| DOC-004 | Sin documentación de API | MEDIO | 4h | P2 |
| DOC-005 | Sin LICENSE | BAJO | 30min | P2 |
| DOC-006 | Sin CHANGELOG | BAJO | 1h | P3 |
| DOC-007 | README desactualizado | BAJO | 2h | P3 |
| DOC-008 | Sin JSDoc en funciones críticas | BAJO | 4h | P3 |

