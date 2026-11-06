# 12 — INFRAESTRUCTURA Y DEVOPS
# Auditoría Técnica Integral — SignBridge AI → 2.0
# Fecha: 2026-10-16

---

## 1. INFRAESTRUCTURA ACTUAL

| Componente | Tecnología | Estado |
|------------|-----------|--------|
| Backend server | uvicorn + FastAPI | FUNCIONAL |
| Frontend dev server | Vite | FUNCIONAL |
| Containerización | Docker + docker-compose | ROTO (Dockerfile incompleto) |
| CI/CD | Ninguno | NO IMPLEMENTADO |
| Control de versiones | Git (2 commits) | MÍNIMO |
| Monitoreo | Logs rotativos locales | BÁSICO |
| Alertas | Ninguna | NO IMPLEMENTADO |
| Backup de datos | models_history/ manual | PARCIAL |

---

## 2. ANÁLISIS DE DOCKER

### 2.1 Dockerfile.api — ROTO

**Evidencia:**
```dockerfile
FROM python:3.11-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY api_server.py ./
COPY ai_assistant.py ./
COPY model_manager.py ./
COPY predictor.py ./
# FALTA: COPY backend/ ./backend/  ← CRÍTICO
EXPOSE 8080
CMD ["uvicorn", "api_server:app", "--host", "0.0.0.0", "--port", "8080"]
```

**Consecuencia:** Al ejecutar el contenedor, `api_server.py` falla al importar:
```
ImportError: No module named 'backend'
```

**Corrección requerida:**
```dockerfile
FROM python:3.11-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY api_server.py .
COPY ai_assistant.py .
COPY model_manager.py .
COPY predictor.py .
COPY backend/ ./backend/          # LÍNEA FALTANTE
COPY assets/ ./assets/            # Para glosario con imágenes
RUN mkdir -p /app/logs /app/models_history
EXPOSE 8080
CMD ["uvicorn", "api_server:app", "--host", "0.0.0.0", "--port", "8080"]
```

### 2.2 docker-compose.yml — Problemas

**Evidencia:**
```yaml
version: '3.8'
services:
  api:
    build:
      context: .
      dockerfile: Dockerfile.api
    environment:
      - JWT_SECRET_KEY=cambia-esto-en-produccion-signbridge  # INSEGURO
      - GEMINI_API_KEY=
```

**Problema:** JWT_SECRET_KEY con valor inseguro hardcodeado en docker-compose.yml.

**Corrección:**
```yaml
services:
  api:
    environment:
      - JWT_SECRET_KEY=${JWT_SECRET_KEY:?JWT_SECRET_KEY is required}  # Falla si no está
      - GEMINI_API_KEY=${GEMINI_API_KEY:-}
```

### 2.3 .env.example — Bien estructurado

El archivo `.env.example` tiene la estructura correcta:
```
JWT_SECRET_KEY=GENERATE_WITH_python_-c_import_secrets_print_secrets.token_hex_32_
GEMINI_API_KEY=
GROQ_API_KEY=
OPENROUTER_API_KEY=
SIGNBRIDGE_LOG_LEVEL=INFO
```

Falta documentar cómo generar la clave JWT.

---

## 3. SCRIPTS DE ARRANQUE

### 3.1 start.bat (Windows)
**Estado:** FUNCIONAL

```batch
@echo off
echo Starting SignBridge AI...
start "Backend" python api_server.py
timeout /t 3
start "Frontend" cmd /c "cd signbridge-web && npm run dev"
```

**Observaciones:**
- Inicia backend y frontend en ventanas separadas
- `timeout /t 3` da 3 segundos para que el backend arranque (puede ser insuficiente en máquinas lentas)
- No verifica que el backend arrancó correctamente antes de iniciar el frontend
- No maneja el caso en que el backend falla

### 3.2 start.sh (Linux/Mac)
**Estado:** Similar al .bat

---

## 4. SISTEMA DE LOGGING

### 4.1 Logs implementados

| Log | Archivo | Rotación | Propósito |
|-----|---------|---------|-----------|
| backend.log | logs/backend.log | 1MB × 3 | Logs generales de FastAPI |
| ai.log | logs/ai.log | 1MB × 5 | Operaciones del AIRouter |
| errors.log | logs/errors.log | 1MB × 5 | Errores de negocio |
| performance.log | logs/performance.log | 1MB × 5 | Métricas de rendimiento |
| websockets.log | logs/websockets.log | 1MB × 5 | Conexiones WebSocket |
| system_ai.log | system_ai.log (raíz) | 5MB × 3 | Entrenamiento de modelos |
| logs/predictions.csv | CSV en logs/ | Sin rotación | Predicciones históricas |

**Bien implementado:** Logs rotativos separados por dominio, formato consistente con timestamp y nivel.

**Problema LOG-001:** `system_ai.log` se crea en la raíz del proyecto en lugar de en `logs/`. Inconsistencia.

**Problema LOG-002:** `logs/predictions.csv` no tiene rotación ni límite de tamaño.

**Problema LOG-003:** Duplicación de predicciones en CSV y SQLite.

### 4.2 Monitoreo en tiempo real

**Implementado:** WebSocket `/api/ws/metrics` que envía snapshots cada 30 segundos con:
- CPU y memoria
- Estado del modelo
- Proveedor IA activo
- Métricas de detecciones

**No implementado:** Alertas (no hay notificaciones cuando algo falla o degrada).

---

## 5. CI/CD — NO IMPLEMENTADO

### 5.1 Estado
Solo existen 2 commits en el repositorio Git. No hay:
- GitHub Actions / GitLab CI
- Checks de pull request
- Tests automáticos en push
- Análisis de código estático
- Análisis de seguridad (dependabot, snyk)

### 5.2 Pipeline CI/CD Recomendado

```yaml
# .github/workflows/ci.yml
name: SignBridge AI CI
on: [push, pull_request]

jobs:
  backend-tests:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with: { python-version: '3.11' }
      - run: pip install -r requirements.txt
      - run: python -m pytest tests/ -v --tb=short
      - run: pip audit  # Análisis de vulnerabilidades
    
  backend-lint:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: pip install ruff
      - run: ruff check . --select=E,W,F --ignore=E501
  
  frontend-tests:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: '22' }
      - run: cd signbridge-web && npm ci
      - run: cd signbridge-web && npm run lint
      - run: cd signbridge-web && npm audit --audit-level=high
  
  docker-build:
    runs-on: ubuntu-latest
    needs: [backend-tests]
    steps:
      - uses: actions/checkout@v4
      - run: docker build -f Dockerfile.api -t signbridge-api:test .
      - run: docker run --rm signbridge-api:test python -c "import api_server; print('OK')"
```

---

## 6. RESPALDO Y RECUPERACIÓN

### 6.1 Datos críticos y su estado de backup

| Dato | Backup actual | Recuperación |
|------|--------------|--------------|
| modelo.pkl | models_history/ (24 versiones) | restore_backup() disponible |
| datos_senas.csv | NO tiene backup sistemático | Pérdida permanente si se corrompe |
| signbridge.sqlite3 | NO tiene backup automático | Pérdida de 544 detecciones y settings |
| model_info.json | models_history/ | Disponible |

**Riesgo crítico:** `datos_senas.csv` no tiene backup automático. Si se corrompe o borra accidentalmente, se pierde el dataset completo de 2900 muestras que tomó tiempo significativo capturar.

**Solución simple:**
```python
# En ModelManager._create_backups() — agregar:
csv_backup = Path(self.history_dir) / f"datos_senas_{datetime.now().strftime('%Y%m%d_%H%M%S')}.csv.bak"
if os.path.exists(self.csv_file):
    shutil.copy2(self.csv_file, csv_backup)
```

---

## 7. CONFIGURACIÓN DE ENTORNO

### 7.1 Variables de entorno soportadas

| Variable | Por defecto | Descripción |
|----------|------------|-------------|
| JWT_SECRET_KEY | INSEGURO por defecto | Clave secreta JWT |
| SIGNBRIDGE_DATA_DIR | . (directorio actual) | Directorio de datos |
| SIGNBRIDGE_LOG_DIR | data_dir/logs | Directorio de logs |
| SIGNBRIDGE_LOG_LEVEL | INFO | Nivel de logging |
| SIGNBRIDGE_CORS_ORIGINS | localhost:5173, etc. | Orígenes permitidos |
| GEMINI_API_KEY | vacío | Clave Gemini |
| GROQ_API_KEY | vacío | Clave Groq |
| OPENROUTER_API_KEY | vacío | Clave OpenRouter |
| SIGNBRIDGE_TF_EPOCHS | 80 | Épocas para TF |
| SIGNBRIDGE_TF_BATCH_SIZE | 64 | Batch size TF |
| ACCESS_TOKEN_EXPIRE_MINUTES | 480 | Expiración JWT |
| VITE_API_URL | http://127.0.0.1:8080 | URL backend para frontend |

**Bien:** El sistema soporta muchas variables de entorno para configuración.
**Mal:** `JWT_SECRET_KEY` tiene un valor por defecto inseguro.

---

## 8. TABLA DE HALLAZGOS

| ID | Problema | Severidad | Acción |
|----|----------|-----------|--------|
| INFRA-001 | Dockerfile sin COPY backend/ | CRÍTICO | Corregir inmediatamente |
| INFRA-002 | docker-compose JWT inseguro | CRÍTICO | Usar ${VAR:?} |
| INFRA-003 | Sin CI/CD | ALTO | Implementar GitHub Actions |
| INFRA-004 | datos_senas.csv sin backup | ALTO | Agregar a models_history/ |
| INFRA-005 | SQLite sin backup automático | MEDIO | Script de backup diario |
| INFRA-006 | system_ai.log en directorio raíz | BAJO | Mover a logs/ |
| INFRA-007 | predictions.csv sin rotación | BAJO | Agregar límite de tamaño |
| INFRA-008 | start.bat sin health check | BAJO | Verificar arranque del backend |
| INFRA-009 | Git con solo 2 commits | BAJO | Establecer flujo de ramas |
