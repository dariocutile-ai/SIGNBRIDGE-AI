# 10 — MLOPS Y GOBIERNO DE DATOS
# Auditoría Técnica Integral — SignBridge AI → 2.0
# Fecha: 2026-10-16

---

## 1. ESTADO ACTUAL DE MLOPS

| Práctica MLOps | Estado | Implementación |
|----------------|--------|----------------|
| Versionado de modelos | PARCIAL | models_history/ con 24 versiones |
| Registro de experimentos | NO | Sin MLflow, wandb u otro |
| Rollback de modelos | PARCIAL | restore_backup() disponible, no automático |
| Integridad de artefactos | PARCIAL | SHA-256 calculado pero no verificado en carga |
| CI/CD de modelos | NO | Sin pipeline automatizado |
| Monitoreo de deriva (drift) | NO | Sin alertas de degradación de accuracy |
| Validación de datos | PARCIAL | IsolationForest para anomalías |
| Gobierno de datos | NO | Sin trazabilidad de origen de muestras |
| Reproducibilidad | PARCIAL | random_state=42 fijado, pero datos mutables |
| Documentación de experimentos | PARCIAL | model_info.json por entrenamiento |

---

## 2. VERSIONADO DE MODELOS (LO QUE EXISTE)

### 2.1 Sistema Actual

El `ModelManager` implementa versionado automático en `models_history/`:

```
models_history/
├── version_20260404_111503/    ← Primera versión
│   ├── modelo.pkl
│   ├── scaler.pkl
│   └── model_info.json
├── version_20260501_XXXXXX/
│   ├── modelo.pkl
│   ...
... (24 versiones en total)
└── version_20260603_164454/    ← Versión más reciente
    ├── modelo.pkl
    ├── scaler.pkl
    ├── model_info.json
    └── modelo.keras (si se usó TF)
```

**Bien implementado:**
- Backups automáticos antes de cada reentrenamiento
- Nomenclatura con timestamp
- SHA-256 en `model_info.json` de cada versión

**Problemas:**
- No hay límite en el número de versiones históricas (puede crecer indefinidamente)
- No hay metadata sobre QUÉ DATOS se usaron para cada versión (no hay hash del CSV)
- No hay comparativa automática entre versiones
- No hay comando/endpoint para listar o seleccionar versiones históricas
- Los backups `.bak` en la raíz son redundantes con models_history/

---

## 3. GOBIERNO DE DATOS

### 3.1 Trazabilidad del Dataset

**Estado:** SIN GOBIERNO FORMAL

| Aspecto | Estado | Impacto |
|---------|--------|---------|
| Origen de las muestras | Desconocido (sin metadata) | No se sabe quién, cuándo, en qué condiciones |
| Consentimiento de captura | No documentado | Riesgo legal si se publica el dataset |
| Firmantes | 1 firmante inferido | Sin diversidad demográfica |
| Condiciones de captura | No registradas | Sin info de iluminación, cámara, distancia |
| Variaciones de captura | No registradas | Todas las 100 muestras por clase parecen del mismo momento |
| Versión del CSV por entrenamiento | No rastreada | Imposible reproducir entrenamientos pasados exactamente |

### 3.2 Lineage de Datos (Propuesta)

Para v2.0, cada muestra capturada debería registrar:

```python
{
    "timestamp": "2026-10-16T10:00:00",
    "operator": "admin",
    "sign": "HOLA",
    "session_id": "session_001",
    "device_info": {
        "resolution": "480x360",
        "fps": 30,
        "camera": "built-in"
    },
    "mediapipe_confidence": 0.85,
    "landmarks_raw": [...],
    "normalized_landmarks": [...]
}
```

Actualmente solo se guarda `[clase, p0, p1, ..., p125]` sin ningún metadata.

---

## 4. REPRODUCIBILIDAD

### 4.1 Lo que favorece reproducibilidad
- `random_state=42` fijado en todos los algoritmos sklearn y TF
- `tf.keras.utils.set_random_seed(42)` antes del entrenamiento TF
- Hiperparámetros fijados (n_estimators, max_depth, etc.)
- SHA-256 de artefactos en model_info.json

### 4.2 Lo que rompe reproducibilidad
- `datos_senas.csv` es mutable — se puede entrenar con diferentes datos y obtener el mismo archivo de modelo (sobreescrito)
- No hay hash del CSV en model_info.json — imposible saber exactamente con qué datos se entrenó cada versión
- La augmentación usa `np.random.default_rng(42).normal(...)` pero el array de entrada puede variar

**Solución:** Agregar a model_info.json:
```python
"dataset_snapshot": {
    "csv_path": str(DATA_FILE),
    "csv_sha256": hashlib.sha256(open(DATA_FILE, "rb").read()).hexdigest(),
    "csv_rows": len(df),
    "csv_classes": sorted(df["clase"].unique().tolist()),
}
```

---

## 5. MONITOREO DE DERIVA (DRIFT)

### 5.1 Estado actual
**Sin implementación de drift detection.**

El sistema registra `confidence` por predicción en SQLite, pero no:
- Alerta cuando el promedio de confianza cae
- Detecta distribución de clases predichas vs entrenamiento (prior drift)
- Detecta cambio en la distribución de landmarks de entrada (feature drift)

### 5.2 Señales de deriva disponibles

| Señal | Fuente | Implementación |
|-------|--------|----------------|
| Promedio de confianza | SQLite detections.confidence | No calculado automáticamente |
| Distribución de clases predichas | SQLite detections.sign | get_activity_summary() parcial |
| Tasa de predicciones bajo umbral | No registrado | No implementado |
| Tiempo de inferencia | SQLite detections.inference_ms | get_session_stats() parcial |

### 5.3 Drift Detection Simple (Propuesta)

```python
# En metrics_service.py — agregar función de drift alert
def check_confidence_drift(store: SQLiteStore, window: int = 100, threshold: float = 0.60) -> dict:
    """Alerta si el promedio de confianza de las últimas N predicciones cae."""
    recent = store.get_recent_detections(limit=window)
    if not recent:
        return {"drift_detected": False, "message": "Sin datos"}
    
    avg_confidence = sum(d["confidence"] for d in recent) / len(recent)
    drift = avg_confidence < threshold
    return {
        "drift_detected": drift,
        "avg_confidence_recent": avg_confidence,
        "threshold": threshold,
        "sample_size": len(recent),
        "recommendation": "Reentrenar el modelo" if drift else "OK"
    }
```

---

## 6. REGISTRO DE EXPERIMENTOS (LO QUE FALTA)

### 6.1 Situación actual vs ideal

| Aspecto | Actual | Ideal (v2.0) |
|---------|--------|-------------|
| Comparativa de modelos | Manual (revisar múltiples model_info.json) | Dashboard automático |
| Gráficas de entrenamiento | Solo TF (history de Keras) | Todas las curvas |
| Hiperparámetros registrados | Parcial (en model_info.json) | Completo |
| Métricas por clase | classification_report en JSON | Visualizable |
| Comparativa entre versiones | No existe | Delta de accuracy |

### 6.2 Opción ligera: MLflow local

```bash
pip install mlflow
```

```python
# En model_manager.py
import mlflow

def train_model(self, algorithm: str = "random_forest"):
    with mlflow.start_run(run_name=f"{algorithm}_{datetime.now().strftime('%Y%m%d_%H%M%S')}"):
        mlflow.log_param("algorithm", algorithm)
        mlflow.log_param("n_samples", len(X))
        mlflow.log_param("n_classes", len(np.unique(y)))
        # ... entrenamiento ...
        mlflow.log_metric("accuracy", accuracy)
        mlflow.log_metric("training_seconds", training_seconds)
        mlflow.sklearn.log_model(model, "model")
```

Para un sistema académico/local, MLflow con backend de archivos (sin servidor) es suficiente.

---

## 7. CICLO DE VIDA DEL MODELO (MODELO PROPUESTO)

```
[1. Captura de Datos]
    Operador captura señas → datos_senas.csv
    Metadata: timestamp, operador, sesión
    
         │
         ▼
[2. Validación de Datos]
    IsolationForest (ya implementado)
    Validación de integridad CSV (propuesto)
    Balance de clases (ya verifica)
    
         │
         ▼
[3. Entrenamiento]
    Selección de algoritmo
    Split ANTES de augmentación (corrección requerida)
    Registro en MLflow (propuesto)
    
         │
         ▼
[4. Evaluación]
    Accuracy en test set
    Classification report
    Confusion matrix
    Verificación degradación vs versión anterior (ya implementado)
    
         │
         ▼
[5. Validación de Integridad]
    SHA-256 de artefactos (ya implementado)
    Verificación en carga (propuesto)
    
         │
         ▼
[6. Despliegue]
    predictor.reload() (ya implementado)
    
         │
         ▼
[7. Monitoreo]
    Promedio de confianza (propuesto)
    Drift detection (propuesto)
    Alertas de degradación (propuesto)
    
         │
         ▼ (si drift detectado)
[8. Rollback o Reentrenamiento]
    restore_backup() (ya implementado)
    O iniciar nuevo ciclo desde paso 1
```

---

## 8. TABLA DE BRECHAS Y RECOMENDACIONES

| ID | Brecha | Severidad | Esfuerzo | Prioridad |
|----|--------|-----------|---------|-----------|
| MLOPS-001 | Sin hash del CSV en model_info.json | ALTO | 1h | P1 |
| MLOPS-002 | Augmentación antes del split (data leakage) | ALTO | 2h | P1 |
| MLOPS-003 | Sin límite de versiones históricas (cleanup) | BAJO | 1h | P3 |
| MLOPS-004 | Sin registro de experimentos (MLflow) | MEDIO | 4h | P2 |
| MLOPS-005 | Sin drift detection | MEDIO | 4h | P2 |
| MLOPS-006 | Sin metadata de captura en CSV | ALTO | 4h | P2 |
| MLOPS-007 | Sin CI/CD para modelos | MEDIO | 8h | P2 |
| MLOPS-008 | Sin evaluación LOSO (Leave-One-Signer-Out) | ALTO | 8h | P2 |
| MLOPS-009 | Backup estático .bak redundante con history | BAJO | 1h | P3 |
| MLOPS-010 | Sin endpoint para listar/seleccionar versiones | BAJO | 4h | P3 |
