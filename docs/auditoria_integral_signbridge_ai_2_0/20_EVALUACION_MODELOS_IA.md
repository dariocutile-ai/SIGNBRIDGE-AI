# 20 — EVALUACIÓN DE MODELOS DE IA (MÉTRICAS DETALLADAS)
# Auditoría Técnica Integral — SignBridge AI → 2.0
# Fecha: 2026-10-16

---

## 1. MODELO ACTIVO: RandomForest

| Atributo | Valor |
|----------|-------|
| Archivo | modelo.pkl |
| Tipo | RandomForestClassifier (scikit-learn) |
| n_estimators | 50 |
| n_features_in_ | 126 |
| Clases | 29 |
| Accuracy reportada | 98.82% |
| Entrenado en | 2026-06-03T16:44:54 |
| Tiempo de entrenamiento | 21.01 segundos |
| Muestras procesadas | 11020 (2755 originales × 4 augmentación) |

---

## 2. CLASES DEL MODELO

Las 29 clases que el modelo puede reconocer:

| Grupo | Señas |
|-------|-------|
| Letras estáticas | A, B, C, D, E, F, G, H, I, J, K, L, M, N, O, P, Q, R, S, T, U, V, W, X, Y, Z |
| Letras especiales | Ñ |
| Palabras | HOLA, AYUDA |

**Nota sobre señas dinámicas:** J, Z y Ñ requieren movimiento de la mano en la lengua de señas real. En este sistema se capturan como frames estáticos. La precisión real para estas tres señas es probablemente menor que para las demás.

---

## 3. ANÁLISIS DEL PROCESO DE ENTRENAMIENTO

### 3.1 Configuración del algoritmo RandomForest

```python
# model_manager.py — hiperparámetros actuales
n_features = len(X_train[0])  # 126
n_samples = len(X_train)      # Muestras de entrenamiento

# Profundidad máxima según tamaño del dataset:
if n_samples > 5000:
    max_depth = 20
elif n_samples > 2000:
    max_depth = 15  # ← Esta rama aplica (11020/0.8 = 8816 muestras aug)
else:
    max_depth = 12

rf_params = {
    "n_estimators": 50,
    "max_depth": max_depth,   # 15
    "class_weight": "balanced",
    "n_jobs": -1,             # Todos los CPUs durante entrenamiento
    "random_state": 42,
}
```

**Evaluación de hiperparámetros:**
- 50 estimadores es relativamente bajo para 126 features y 29 clases. La literatura recomienda 100-200 para estabilidad. Sin embargo, 50 puede ser suficiente para este dataset pequeño.
- max_depth=15 es apropiado para prevenir overfitting.
- class_weight="balanced" es correcto para datasets balanceados (aunque el dataset ya es perfectamente balanceado).

### 3.2 Proceso de Augmentación (problemático)

```python
# ORDEN ACTUAL (con data leakage):
# 1. Escalar dataset completo
X_scaled = scaler.fit_transform(X)

# 2. Augmentar dataset completo escalado
rng = np.random.default_rng(42)
noise = rng.normal(0, 0.002, X_scaled.shape)
X_combined = np.vstack((
    X_scaled,           # Original
    X_scaled + noise,   # + ruido gaussiano pequeño
    X_scaled * 1.05,    # + escala 5% mayor
    X_scaled * 0.95,    # + escala 5% menor
))
y_combined = np.concatenate((y, y, y, y))

# 3. Split DESPUÉS de augmentación ← PROBLEMA
X_train, X_test, y_train, y_test = train_test_split(X_combined, y_combined, ...)
```

**El problema:** El test set contiene versiones augmentadas (ruidosas) de las mismas muestras que están en el train set. El modelo está evaluándose contra datos que son trivialmente similares a los de entrenamiento.

**Estimación del impacto del leakage en accuracy:**
- Con leakage: ~98.82%
- Sin leakage (estimado): ~92-96% (basado en complejidad del problema con 1 firmante)
- Con datos reales multi-firmante (estimado): ~70-85%

### 3.3 Detección de Anomalías

```python
# IsolationForest para limpiar el dataset antes de entrenar
iso = IsolationForest(contamination=0.05, random_state=42)
inlier_mask = iso.fit_predict(X) == 1
X_clean = X[inlier_mask]
y_clean = y[inlier_mask]
# Elimina ~5% de muestras más anómalas
```

**Evaluación:** Usar IsolationForest antes del entrenamiento es una buena práctica. El 5% de contaminación es razonable. Sin embargo, al aplicarlo antes del split, también puede "limpiar" muestras del futuro test set, lo que sesga ligeramente las métricas.

---

## 4. EVALUACIÓN DEL MODELO TF KERAS

### 4.1 Arquitectura

```
Input(126) 
→ Dense(256, activation='relu', kernel_regularizer=L2(0.0005))
→ BatchNormalization()
→ Dropout(0.25)
→ Dense(128, activation='relu', kernel_regularizer=L2(0.0005))
→ BatchNormalization()
→ Dropout(0.20)
→ Dense(64, activation='relu', kernel_regularizer=L2(0.0005))
→ Dropout(0.10)
→ Dense(29, activation='softmax')
```

**Evaluación de la arquitectura:**
- 3 capas ocultas (256, 128, 64) con reducción gradual — correcto para este problema
- BatchNormalization después de capas densas — ayuda a la estabilidad del entrenamiento
- Dropout decreciente (0.25 → 0.20 → 0.10) — correcto, menos regularización cerca de la salida
- L2 regularization en todas las capas densas — previene overfitting
- Softmax en la salida — correcto para clasificación multi-clase

La arquitectura está bien diseñada para el tamaño del problema. El modelo de 0.92MB es significativamente más eficiente que el RF de 11.64MB.

### 4.2 Configuración de entrenamiento

```python
callbacks = [
    ModelCheckpoint(model_path, save_best_only=True, monitor='val_accuracy'),
    EarlyStopping(patience=15, restore_best_weights=True, monitor='val_accuracy'),
    ReduceLROnPlateau(monitor='val_loss', patience=8, factor=0.5, min_lr=1e-5),
]

model.compile(
    optimizer=Adam(learning_rate=0.001),
    loss='sparse_categorical_crossentropy',
    metrics=['accuracy'],
)
```

**Evaluación:**
- EarlyStopping con patience=15 y restore_best_weights — correcto
- ReduceLROnPlateau con factor=0.5 — agresivo pero funcional
- ModelCheckpoint con save_best_only — correcto, guarda el mejor modelo
- Adam con lr=0.001 — valor estándar, apropiado

---

## 5. ANÁLISIS DE DISTRIBUCIÓN DE DATOS

### 5.1 Dataset balanceado perfectamente

```
Distribución de clases:
A: 100 muestras | B: 100 | C: 100 | D: 100 | E: 100
F: 100 | G: 100 | H: 100 | I: 100 | J: 100
K: 100 | L: 100 | M: 100 | N: 100 | Ñ: 100
O: 100 | P: 100 | Q: 100 | R: 100 | S: 100
T: 100 | U: 100 | V: 100 | W: 100 | X: 100
Y: 100 | Z: 100 | HOLA: 100 | AYUDA: 100
```

100 muestras exactas por clase. Dataset perfectamente balanceado.

**Ventaja:** Sin sesgo por desbalance de clases.  
**Desventaja:** 100 muestras por clase es poco. La literatura recomienda 300-500+ por clase para robustez real.

### 5.2 Estimación de necesidad de datos para v2.0

| Objetivo | Muestras por clase | Firmantes | Total aproximado |
|----------|-------------------|-----------|-----------------|
| Actual (prototipo) | 100 | 1 | 2900 |
| Demo mejorado | 300 | 3 | 26100 |
| Uso real básico | 500 | 10 | 145000 |
| Producción | 1000+ | 50+ | 1450000+ |

Para SignBridge AI 2.0 como sistema de accesibilidad funcional, se recomienda un mínimo de 300 muestras por clase de 5 firmantes distintos.

---

## 6. MÉTRICAS DISPONIBLES EN model_info.json

El archivo model_info.json contiene:

```json
{
  "algorithm": "random_forest",
  "model_backend": "sklearn",
  "classes": ["A", "AYUDA", ...],
  "features": 126,
  "samples": 2755,
  "processed_samples": 11020,
  "accuracy_percent": 98.82,
  "trained_at": "2026-06-03T16:44:54",
  "training_seconds": 21.01,
  "seguridad_firmas": {
    "modelo_sha256": "...",
    "scaler_sha256": "..."
  },
  "classification_report": {
    "A": {"precision": ..., "recall": ..., "f1-score": ..., "support": ...},
    ...
  },
  "confusion_matrix": [[...], ...],
  "important_landmarks": {...},
  "anomalies_removed": 145
}
```

**Fortaleza:** Registro detallado de métricas por clase y matriz de confusión.
**Debilidad:** No incluye hash del CSV usado para este entrenamiento.

---

## 7. RECOMENDACIONES TÉCNICAS PARA MEJORAR EL MODELO

### Corto plazo (sin recolectar más datos):

1. **Corregir data leakage** — Implementar split-antes-de-augmentación
2. **Calibrar umbral** — Analizar distribución de confidences en detections (SQLite) para encontrar umbral óptimo en lugar de hardcodear 0.4
3. **Normalización relativa** — Normalizar landmarks relativo a muñeca para invarianza de posición
4. **OOD detection** — Agregar score de entropía para rechazar señas no reconocidas

### Mediano plazo (con datos adicionales):

5. **Datos multi-firmante** — Recolectar de al menos 5 personas distintas
6. **Evaluación LOSO** — Medir accuracy real con firmantes no vistos
7. **Migrar a ONNX** — Convertir modelo RF a formato ONNX para eliminar pickle
8. **Comparar RF vs TF Keras** — Comparar en condiciones justas con datos correctos

### Largo plazo:

9. **Pipeline temporal para señas dinámicas** — J, Z, Ñ requieren secuencias de frames
10. **Modelos preentrenados** — Explorar transfer learning de modelos de pose
11. **Adaptación de dominio por usuario** — Fine-tuning rápido con pocas muestras

---

## 8. CONCLUSIÓN DE EVALUACIÓN DE MODELOS

| Criterio | Modelo RF | Modelo TF Keras |
|----------|-----------|----------------|
| Accuracy reportada | 98.82% | Desconocida |
| Accuracy real estimada | 60-80% | Similar |
| Tamaño en disco | 11.64 MB | 0.92 MB |
| Velocidad de inferencia | ~10ms | ~5ms |
| Interpretabilidad | Alta (feature_importances) | Baja |
| Seguridad de carga | Baja (pickle) | Media (keras) |
| Conversión a ONNX | Sí (sklearn-onnx) | Sí (tf2onnx) |
| Recomendación v2.0 | Mantener como baseline | Promover como principal |

**Recomendación:** En v2.0, usar TF Keras como modelo principal (más pequeño, más rápido, convertible a ONNX) y mantener RF como alternativa. Corregir primero el data leakage antes de cualquier comparación de accuracy.
