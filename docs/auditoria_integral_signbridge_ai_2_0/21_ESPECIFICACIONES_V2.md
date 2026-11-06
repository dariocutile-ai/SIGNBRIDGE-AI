# 21 — ESPECIFICACIONES PARA SIGNBRIDGE AI 2.0
# Auditoría Técnica Integral — SignBridge AI → 2.0
# Fecha: 2026-10-16

---

## 1. VISIÓN Y ALCANCE

**SignBridge AI 2.0** es la versión profesional del sistema de reconocimiento de lengua de señas, diseñada para ser:
- **Segura**: Sin credenciales hardcodeadas, JWT correcto, endpoints protegidos
- **Confiable**: Pruebas automáticas, CI/CD, rollback de modelos
- **Precisa**: Datos multi-firmante, pipeline ML correcto, evaluación real
- **Accesible**: WCAG 2.2 AA, modo usuario final simplificado
- **Mantenible**: Código modular, TypeScript, documentación completa

---

## 2. ESPECIFICACIONES FUNCIONALES

### 2.1 RF-001: Autenticación y Gestión de Usuarios

**Descripción:** El sistema debe gestionar autenticación de operadores de forma segura.

**Requisitos:**
- RF-001.1: Las credenciales de operadores deben almacenarse como hashes bcrypt, NO en texto claro
- RF-001.2: La clave secreta JWT debe ser aleatoria (32+ bytes) y obligatoria via variable de entorno
- RF-001.3: Los tokens JWT deben expirar en 8 horas (configurable)
- RF-001.4: Todos los endpoints que modifican datos deben requerir token válido
- RF-001.5: Los WebSockets que proveen datos sensibles deben requerir token válido
- RF-001.6: El formulario de login NO debe pre-rellenar credenciales
- RF-001.7: Los intentos de login fallidos deben registrarse en logs

### 2.2 RF-002: Reconocimiento de Señas

**Descripción:** El sistema debe reconocer señas de manos en tiempo real con precisión y confiabilidad.

**Requisitos:**
- RF-002.1: El sistema debe procesar landmarks de MediaPipe (63 o 126 features)
- RF-002.2: Los landmarks deben normalizarse relativos a la muñeca (landmark 0) antes de clasificar
- RF-002.3: El umbral de confianza debe ser configurable (default: 0.6, rango 0.3-0.9)
- RF-002.4: El sistema debe calcular y exponer un score de incertidumbre para detección OOD
- RF-002.5: Las señas con confianza < umbral O incertidumbre > 0.5 deben devolver None
- RF-002.6: La latencia de inferencia debe ser < 15ms en hardware de referencia (CPU moderno)
- RF-002.7: La integridad del modelo debe verificarse (SHA-256) antes de cada carga

### 2.3 RF-003: Captura y Entrenamiento

**Descripción:** El sistema debe permitir capturar nuevas muestras y entrenar modelos personalizados.

**Requisitos:**
- RF-003.1: La captura debe requerir autenticación de operador
- RF-003.2: Los datos capturados deben incluir metadata: timestamp, operador, sesión
- RF-003.3: El entrenamiento debe requerir autenticación de operador
- RF-003.4: El proceso de entrenamiento debe ejecutarse de forma asíncrona sin bloquear el servidor
- RF-003.5: El split tren/test debe realizarse ANTES de la augmentación de datos
- RF-003.6: El entrenamiento debe guardar automáticamente el hash del CSV usado
- RF-003.7: El historial de modelos debe mantenerse con límite de 30 versiones
- RF-003.8: Debe existir un endpoint para listar y seleccionar versiones históricas

### 2.4 RF-004: Asistente IA

**Descripción:** El sistema debe proveer asistencia IA con fallback gracioso.

**Requisitos:**
- RF-004.1: El chat IA debe funcionar en modo offline sin necesidad de APIs externas
- RF-004.2: El sistema debe mostrar al usuario qué proveedor IA está activo
- RF-004.3: El usuario debe poder optar por modo solo offline desde configuración
- RF-004.4: La memoria conversacional debe persistirse por sesión

### 2.5 RF-005: Panel de Control y Métricas

**Descripción:** El sistema debe proveer visibilidad sobre su funcionamiento.

**Requisitos:**
- RF-005.1: El dashboard debe mostrar métricas de sesión en tiempo real
- RF-005.2: Debe existir un indicador de drift del modelo (confianza promedio reciente)
- RF-005.3: El sistema debe alertar cuando la confianza promedio cae por debajo del umbral
- RF-005.4: El glosario debe mostrar las señas entrenadas con ejemplos visuales

---

## 3. ESPECIFICACIONES NO FUNCIONALES

### 3.1 RNF-001: Seguridad

| Req | Descripción | Métrica |
|-----|-------------|---------|
| RNF-001.1 | Sin vulnerabilidades CRÍTICAS o ALTAS de OWASP Top 10 | 0 hallazgos P0/P1 |
| RNF-001.2 | Sin credenciales hardcodeadas | Verificado por test |
| RNF-001.3 | JWT correcto y seguro | Key aleatoria ≥ 32 bytes |
| RNF-001.4 | Pickle reemplazado por ONNX o con verificación SHA-256 | 100% de cargas verificadas |

### 3.2 RNF-002: Rendimiento

| Req | Descripción | Métrica |
|-----|-------------|---------|
| RNF-002.1 | Latencia de inferencia | < 15ms (percentil 95) |
| RNF-002.2 | Latencia percibida (primera seña) | < 400ms |
| RNF-002.3 | Tiempo de arranque del backend | < 5 segundos |
| RNF-002.4 | Carga inicial del frontend | < 3 segundos (gzipped) |
| RNF-002.5 | Tamaño de bundle JS gzipped | < 250KB |

### 3.3 RNF-003: Calidad

| Req | Descripción | Métrica |
|-----|-------------|---------|
| RNF-003.1 | Cobertura de tests | ≥ 75% |
| RNF-003.2 | Tests pasando | 100% |
| RNF-003.3 | Sin código muerto | 0 funciones inalcanzables |
| RNF-003.4 | Líneas máximas por archivo | ≤ 400 líneas |

### 3.4 RNF-004: Fiabilidad

| Req | Descripción | Métrica |
|-----|-------------|---------|
| RNF-004.1 | Accuracy del modelo | ≥ 85% con 3+ firmantes |
| RNF-004.2 | Fallback IA offline | Siempre disponible |
| RNF-004.3 | Reconexión automática de WebSocket | Backoff exponencial |
| RNF-004.4 | Backup automático de modelos | Antes de cada reentrenamiento |

### 3.5 RNF-005: Accesibilidad

| Req | Descripción | Métrica |
|-----|-------------|---------|
| RNF-005.1 | Cumplimiento WCAG 2.2 | Nivel AA |
| RNF-005.2 | Aria-labels en controles | 100% de botones de icono |
| RNF-005.3 | Respeto a prefers-reduced-motion | Todas las animaciones |
| RNF-005.4 | Contraste de texto | ≥ 4.5:1 (WCAG AA) |

### 3.6 RNF-006: Privacidad

| Req | Descripción | Métrica |
|-----|-------------|---------|
| RNF-006.1 | Video no almacenado | Solo landmarks |
| RNF-006.2 | Consentimiento para IA externa | Modal explícito al configurar |
| RNF-006.3 | Política de retención de datos | ≤ 90 días para detecciones |
| RNF-006.4 | Política de privacidad | Documento docs/PRIVACIDAD.md |

---

## 4. CRITERIOS DE ACEPTACIÓN POR FASE

### Fase 0 — Seguridad (1 semana)
- [ ] 0 vulnerabilidades críticas (P0) en la matriz de hallazgos
- [ ] test_security_audit.py: 100% PASS
- [ ] docker build exitoso con backend/ incluido

### Fase 1 — Calidad (2-3 semanas)
- [ ] Sin código muerto en api_server.py
- [ ] Verificación SHA-256 en predictor.py
- [ ] Data leakage corregido en model_manager.py
- [ ] Accuracy reentrenada sin leakage: ≥ 92% (con 1 firmante)

### Fase 2 — Pruebas (2-3 semanas)
- [ ] Cobertura: ≥ 70%
- [ ] Tests de seguridad: 100% PASS
- [ ] GitHub Actions CI: verde

### Fase 3 — IA (3-4 semanas)
- [ ] Dataset con ≥ 3 firmantes
- [ ] Accuracy LOSO: ≥ 75%
- [ ] OOD detection implementado
- [ ] MediaPipe en bundle local (sin CDN)

### Fase 4 — Backend (2-3 semanas)
- [ ] api_server.py < 200 líneas (solo wrapper)
- [ ] Sin rutas duplicadas
- [ ] Entrenamiento asíncrono
- [ ] WAL mode en SQLite

### Fase 5 — Frontend (2-3 semanas)
- [ ] CameraPanel.jsx < 300 líneas
- [ ] Bundle < 250KB gzipped
- [ ] TypeScript en api.ts y stores

### Fase 6 — Accesibilidad (2-3 semanas)
- [ ] axe-core: 0 violaciones WCAG 2.2 AA
- [ ] Navegación por teclado verificada

### Fase 7 — Documentación (1-2 semanas)
- [ ] README.md sin credenciales
- [ ] docs/API.md completo
- [ ] docs/GUIA_USUARIO.md completo
- [ ] LICENSE presente

---

## 5. STACK TECNOLÓGICO PARA v2.0

### Backend
```
Python 3.11+
FastAPI 0.100+
uvicorn[standard]
python-jose[cryptography]  # JWT obligatorio
passlib[bcrypt]            # Hash seguro
scikit-learn               # Modelo RF baseline
tensorflow-cpu (opcional)  # requirements-tensorflow.txt
onnxruntime                # Inferencia ONNX (reemplaza pickle)
pandas, numpy
psutil, slowapi
mlflow (ligero, solo tracking local)
```

### Frontend
```
React 19 (o 18 LTS para compatibilidad)
TypeScript (migración progresiva)
Vite 6
Tailwind CSS 4
framer-motion
zustand
lucide-react
recharts
sonner
@mediapipe/hands (npm local, no CDN)
```

### Infraestructura
```
SQLite 3 (WAL mode)
Docker (Dockerfile corregido)
GitHub Actions (CI/CD básico)
pytest + pytest-asyncio + pytest-cov
Vitest + React Testing Library
Playwright (E2E)
```

---

## 6. RESTRICCIONES Y DECISIONES DE DISEÑO

| Decisión | Justificación |
|----------|--------------|
| Mantener SQLite (no PostgreSQL) | Sistema local de 1 usuario; PostgreSQL es overhead innecesario |
| No usar microservicios | Proyecto académico/local; la complejidad no está justificada |
| Mantener MediaPipe (no cambiar) | Madurez probada para detección de manos; costo de migración alto |
| ONNX como objetivo de modelo | Elimina pickle inseguro; portabilidad entre frameworks |
| React Router (no Next.js) | Suficiente para este SPA; Next.js es overhead |
| TypeScript progresivo | Migración gradual reduce riesgo; empezar por api.ts y stores |
| MLflow local (no servidor) | Tracking ligero sin infraestructura adicional |
