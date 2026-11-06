# 06 — AUDITORÍA DE BASE DE DATOS
# Auditoría Técnica Integral — SignBridge AI → 2.0
# Fecha: 2026-10-16

---

## 1. BASES DE DATOS EN USO

SignBridge AI utiliza dos mecanismos de persistencia principales:

| Mecanismo | Archivo | Propósito |
|-----------|---------|-----------|
| SQLite | signbridge.sqlite3 | Configuración, métricas, detecciones, IA |
| CSV | datos_senas.csv | Dataset de entrenamiento de señas |
| Pickle | modelo.pkl, scaler.pkl | Artefactos del modelo entrenado |
| JSON | model_info.json | Metadata del modelo |
| CSV (log) | logs/predictions.csv | Log de predicciones en tiempo real |

---

## 2. BASE DE DATOS SQLite

### 2.1 Estado actual
- **Archivo:** signbridge.sqlite3
- **Tamaño:** 72 KB
- **Motor:** SQLite 3 (sin WAL mode configurado explícitamente)

### 2.2 Esquema — Tablas identificadas

**Tabla: system_metrics** (13 filas)
```sql
-- Propósito: Registro de snapshots de métricas del sistema
-- Estructura inferida de metrics_service.py y sqlite_store.py:
id INTEGER PRIMARY KEY AUTOINCREMENT,
timestamp DATETIME,
cpu_percent REAL,
memory_percent REAL,
memory_used_mb REAL,
-- ...otros campos de psutil y del modelo
```

**Tabla: app_settings** (1 fila)
```sql
-- Propósito: Almacenamiento de configuración del operador (key-value JSON)
key TEXT PRIMARY KEY,
value TEXT  -- JSON serializado
```
Implementación actual: una sola fila con key='app_settings' y value=JSON del objeto completo.

**Tabla: ai_messages** (15 filas)
```sql
-- Propósito: Memoria conversacional del asistente IA
id INTEGER PRIMARY KEY AUTOINCREMENT,
session_id TEXT,
role TEXT,       -- 'user' o 'assistant'
content TEXT,
timestamp DATETIME
```

**Tabla: sessions** (0 filas)
```sql
-- Propósito: Sesiones de operador
id INTEGER PRIMARY KEY AUTOINCREMENT,
operator TEXT,
started_at DATETIME,
ended_at DATETIME
```

**Tabla: detections** (544 filas)
```sql
-- Propósito: Log de predicciones aceptadas
id INTEGER PRIMARY KEY AUTOINCREMENT,
sign TEXT,           -- Seña detectada
confidence REAL,     -- Probabilidad
inference_ms REAL,   -- Tiempo de inferencia
detected_at DATETIME DEFAULT CURRENT_TIMESTAMP
```

**Tabla: conversations** (0 filas)
```sql
-- Propósito: Resumen de conversaciones IA
id INTEGER PRIMARY KEY AUTOINCREMENT,
session_id TEXT,
summary TEXT,
updated_at DATETIME
```

---

## 3. ANÁLISIS DEL CÓDIGO DE ACCESO A DATOS

### 3.1 Concurrencia y Thread Safety

**En sqlite_store.py:**
```python
class SQLiteStore:
    def __init__(self, db_path):
        self.db_path = db_path
        self._lock = threading.Lock()

    def _get_connection(self):
        return sqlite3.connect(self.db_path, check_same_thread=False)

    def record_detection(self, sign, confidence, inference_ms):
        with self._lock:  # Lock correcto para escrituras concurrentes
            conn = self._get_connection()
            ...
```

**Evaluación:** El uso de `threading.Lock()` en escrituras es correcto para un entorno single-worker. El patrón de abrir una nueva conexión por operación en lugar de mantener una conexión persistente es seguro pero menos eficiente.

**Problema DB-001:** No se usa WAL (Write-Ahead Logging) mode. En SQLite por defecto, las escrituras bloquean lecturas. Si hay múltiples operaciones simultáneas (predicción + métricas + settings), puede haber contención.

**Recomendación:**
```python
def _get_connection(self):
    conn = sqlite3.connect(self.db_path, check_same_thread=False)
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA synchronous=NORMAL")
    return conn
```

### 3.2 Gestión de Conexiones

El patrón actual abre y cierra una conexión por operación:
```python
def record_detection(self, sign, confidence, inference_ms):
    with self._lock:
        conn = self._get_connection()
        try:
            cur = conn.cursor()
            cur.execute("INSERT INTO detections ...")
            conn.commit()
        finally:
            conn.close()
```

**Evaluación:** Es seguro pero ineficiente. Para alta frecuencia de predicciones (300/min según rate limit), 300 conexiones/min pueden agregar latencia notable. Se recomienda connection pooling o una conexión persistente con context manager.

---

## 4. DATASET CSV

### 4.1 Análisis del Archivo datos_senas.csv

| Atributo | Valor |
|----------|-------|
| Tamaño | 4.31 MB |
| Filas | 2901 (1 header + 2900 datos) |
| Columnas | 127 (clase + p0...p125) |
| Clases | 29 clases |
| Muestras por clase | 100 exactamente |
| Encoding | UTF-8 |
| Separador | Coma (,) |
| Clase con carácter especial | Ñ — 100 muestras |

### 4.2 Problemas de Integridad del CSV

**Problema DB-002: Sin versionamiento del dataset**

El CSV es un archivo único mutable. No hay:
- Snapshots automáticos del CSV cuando se capturan nuevas muestras
- Hash del CSV para detectar corrupción
- Separación entre dataset de desarrollo y producción

Si se borra accidentalmente o se corrompe (sin backup reciente), se pierden todos los datos de entrenamiento.

**Recomendación:** 
1. Hacer backups automáticos del CSV junto con los modelos en `models_history/`
2. Agregar `csv_sha256` a `model_info.json` para trazabilidad
3. Considerar migración a SQLite para el dataset (mejor consulta y atomicidad)

**Problema DB-003: Sin validación de integridad al leer CSV**

En `api_server.py` líneas 428-429:
```python
def get_dataset_feature_count() -> int | None:
    header = pd.read_csv(DATA_FILE, nrows=0)
    return max(len(header.columns) - 1, 0)
```

No se verifica que todas las filas tengan el mismo número de features que el header. Un CSV parcialmente corrompido (línea truncada) puede causar fallo silencioso en entrenamiento.

**Recomendación:**
```python
def validate_csv_integrity(csv_path: Path) -> tuple[bool, str]:
    df = pd.read_csv(csv_path)
    expected_cols = df.shape[1]
    bad_rows = df.isnull().any(axis=1).sum()
    return bad_rows == 0, f"{bad_rows} filas con valores nulos"
```

---

## 5. ANÁLISIS DEL LOG DE PREDICCIONES

### 5.1 Archivo logs/predictions.csv

El sistema escribe predicciones tanto en SQLite (tabla `detections`) como en un CSV de log (`logs/predictions.csv`). Esta duplicación existe sin justificación clara.

**Evidencia — api_server.py líneas 575-598:**
```python
def append_prediction_log(prediction, probability, features_count, inference_ms):
    # Primero en SQLite
    sqlite_store.record_detection(prediction, confidence=probability, inference_ms=inference_ms)
    # Luego en CSV (redundante)
    pd.DataFrame([row]).to_csv(PREDICTION_LOG_FILE, mode="a", index=False, header=...)
```

**Problema DB-004: Escritura dual en SQLite y CSV para predicciones**

Esto duplica datos y aumenta la latencia de `/api/predict` (que ya es rate-limited a 300/min). Recomendación: eliminar el CSV de predicciones y usar solo SQLite para consultas de actividad.

---

## 6. EVALUACIÓN DE ESCALABILIDAD

| Aspecto | Estado actual | Límite conocido |
|---------|--------------|----------------|
| Número de clases | 29 | RF puede manejar cientos sin problema |
| Número de muestras | 2900 | RF escala bien hasta ~1M |
| Tamaño de modelo.pkl | 11.64 MB | Memoria RAM suficiente |
| Frecuencia de escrituras SQLite | ~300/min predicciones | SQLite aguanta hasta ~10k/min |
| Tamaño datos_senas.csv | 4.31 MB | Sin límite práctico hasta 1GB+ |
| Número de WebSocket simultáneos | No limitado | Potencial problema en Tauri desktop (1 usuario) |
| Número de operadores | 2 hardcodeados | No soporta multi-usuario real |

---

## 7. MIGRACIÓN DE DATOS RECOMENDADA (HACIA 2.0)

### Opción A: Mantener SQLite + CSV (Recomendada para v2.0)
- Costo de migración: Bajo
- Mantener CSV para dataset (compatible con sklearn, pandas, pandas_profiling)
- Agregar backup del CSV en models_history/
- Activar WAL mode en SQLite
- Eliminar log CSV redundante

### Opción B: Migrar dataset a SQLite (Largo plazo)
- Costo de migración: Medio
- Mejor atomicidad en capturas concurrentes (aunque improbable)
- Consultas SQL más flexibles para análisis
- Compatible con pandas via `pd.read_sql()`
- Permite versionado de muestras individuales

### No recomendado: PostgreSQL
- Overhead innecesario para aplicación local de un solo usuario
- Requiere servidor de base de datos separado
- Sin beneficio claro sobre SQLite para este caso de uso

---

## 8. TABLA DE HALLAZGOS Y RECOMENDACIONES

| ID | Problema | Severidad | Solución | Esfuerzo |
|----|----------|-----------|---------|---------|
| DB-001 | SQLite sin WAL mode | BAJO | PRAGMA journal_mode=WAL | 30 min |
| DB-002 | Sin versionamiento del CSV | MEDIO | Backup CSV en models_history/ | 2h |
| DB-003 | Sin validación de integridad CSV | BAJO | Función validate_csv_integrity() | 1h |
| DB-004 | Escritura dual SQLite + CSV | BAJO | Eliminar log CSV, usar solo SQLite | 1h |
| DB-005 | Sin índices en tabla detections | BAJO | CREATE INDEX idx_detections_at ON detections(detected_at) | 30 min |
| DB-006 | Sin backup automático SQLite | MEDIO | Agregar cron backup con sqlite3 .backup | 2h |
