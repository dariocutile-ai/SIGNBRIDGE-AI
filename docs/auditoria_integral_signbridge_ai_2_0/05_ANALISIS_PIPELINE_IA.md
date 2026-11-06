# 05 — ANÁLISIS DEL PIPELINE DE IA
# Auditoría Técnica Integral — SignBridge AI → 2.0
# Fecha: 2026-10-16

---

## 1. COMPONENTES DEL PIPELINE DE IA

SignBridge AI tiene dos subsistemas de IA independientes:

1. **Pipeline de reconocimiento de señas** — MediaPipe + clasificador local (sklearn/TF)
2. **Pipeline de asistencia IA** — AIRouter multiproveedor (Gemini/Groq/OpenRouter/offline)

---

## 2. PIPELINE DE RECONOCIMIENTO DE SEÑAS

### 2.1 Extracción de características — MediaPipe Hands

| Atributo | Valor |
|----------|-------|
| Librería | MediaPipe Hands (CDN: jsdelivr.net) |
| Versión | Sin fijar (usa @latest implícitamente) |
| Manos soportadas | 1 o 2 manos |
| Landmarks | 21 puntos por mano (x, y, z) |
| Dimensionalidad | 63 features (1 mano) o 126 features (2 manos) |
| Complejidad del modelo | 0 (ligero, mejor velocidad) |
| Confianza mínima detección | 0.6 |
| Confianza mínima tracking | 0.65 |

**Problema AI-006:** MediaPipe se carga desde CDN externo en `useMediaPipeScripts.js`. Sin Internet, la cámara no arranca aunque el backend esté disponible.

**Problema AI-008:** No se fija la versión de MediaPipe. Una actualización mayor del CDN podría romper el sistema. Recomendado: incluir MediaPipe como paquete npm (disponible desde @mediapipe/hands) o selfhosting.

### 2.2 Preprocesamiento

**Paso 1: Normalización de landmarks (CameraPanel.jsx)**
- Los landmarks de MediaPipe se extraen en coordenadas relativas al frame de la cámara (0.0-1.0)
- No se aplica normalización adicional antes de enviar al backend

**Paso 2: Escalado (predictor.py + StandardScaler)**
```python
features_array = np.array(landmarks, dtype=np.float32).reshape(1, -1)
scaled_features = self.scaler.transform(features_array)
```
El StandardScaler usa la media y varianza del conjunto de entrenamiento completo. Esto es correcto en inferencia.

**Problema AI-009:** No hay normalización relativa al cuerpo o a la mano principal. Las coordenadas absolutas de x/y dependen de la posición de la mano en la pantalla. Si el usuario mueve la cámara o tiene diferente resolución, los landmarks cambian en escala absoluta pero el scaler fue entrenado con valores de una configuración específica.

**Recomendación:** Normalizar landmarks relativo a la muñeca (landmark 0) antes de escalar: `landmark_i = landmark_i - landmark_0`. Esto hace el clasificador invariante a posición.

### 2.3 Clasificador — RandomForest (Modelo activo)

| Atributo | Valor |
|----------|-------|
| Tipo | RandomForestClassifier (sklearn) |
| n_estimators | 50 |
| max_depth | 15 (para >5000 muestras en entrenamiento, pero dataset tiene 2755 originales) |
| class_weight | balanced |
| n_jobs | -1 durante entrenamiento, luego 1 |
| Accuracy reportada | 98.82% en test set |
| Accuracy real estimada | Desconocida — posiblemente sobreestimada |
| Tamaño en disco | 11.64 MB |
| Tiempo de inferencia | ~5-15ms (estimado por logs) |

**Problema AI-002: Data leakage por augmentación antes del split**

En `model_manager.py` líneas 395-407:
```python
# PROBLEMA: augmentación del dataset COMPLETO antes del split
noise = np.random.default_rng(42).normal(0, 0.002, X.shape)
X_combined = np.vstack((X, X + noise, X * 1.05, X * 0.95))  # 4x el dataset
y_combined = np.concatenate((y, y, y, y))

# Luego el split divide X_combined (que ya incluye versiones aumentadas del test)
X_train, X_test, y_train, y_test = train_test_split(X_scaled, y_combined, test_size=0.2)
```

El conjunto de test contiene versiones aumentadas (con ruido/escala) de muestras que también están en entrenamiento. El clasificador "conoce" las muestras de test de forma implícita. La accuracy de 98.82% está sobreestimada.

**Solución correcta:**
```python
# Primero el split sobre datos ORIGINALES
X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, stratify=y)

# Luego augmentación solo sobre X_train
noise = np.random.default_rng(42).normal(0, 0.002, X_train.shape)
X_train_aug = np.vstack([X_train, X_train + noise, X_train * 1.05, X_train * 0.95])
y_train_aug = np.concatenate([y_train, y_train, y_train, y_train])

# Fit scaler solo con X_train_aug, transform también X_test
scaler = StandardScaler()
X_train_scaled = scaler.fit_transform(X_train_aug)
X_test_scaled = scaler.transform(X_test)
```

**Problema AI-003: Accuracy no representativa de uso real**

- Solo 1 firmante (inferido del dataset balanceado de 100 exactas por clase)
- 100 muestras por clase capturadas probablemente en la misma sesión
- Sin variación de iluminación, ángulo de cámara, tamaño de mano
- Sin evaluación Leave-One-Signer-Out (LOSO)
- Accuracy en producción real con múltiples firmantes desconocida

**Estimación de accuracy real:** Basado en literatura de reconocimiento de señas con 1 firmante y modelos similares, la accuracy real con firmantes no vistos puede caer al 60-80%.

### 2.4 Mecanismo de Aceptación de Predicciones

**En predictor.py líneas 147-157:**
```python
max_index = int(np.argmax(probabilities))
max_prob = float(probabilities[max_index])

if max_prob < self.confidence_threshold:   # threshold = 0.4
    return None, max_prob

label = self.classes_[max_index]
return label, max_prob
```

**Problema AI-004: Sin rechazo de señas desconocidas (OOD)**

El umbral de 0.4 (40%) es bajo. Si el usuario hace una seña que el modelo no conoce, el modelo igualmente devuelve la clase más probable con probabilidad mayor a 0.4. No hay detección de Out-of-Distribution (OOD).

Un modelo de 29 clases con distribución uniforme tiene probabilidad base de ~3.4% por clase. Un umbral de 40% debería filtrar señas muy ambiguas, pero no es suficiente para señas completamente desconocidas que pueden alcanzar 40-60% de confianza en la clase más parecida.

**Recomendación:** Implementar score de incertidumbre usando entropía de la distribución de probabilidades:
```python
entropy = -np.sum(probabilities * np.log(probabilities + 1e-10))
max_entropy = np.log(len(self.classes_))
uncertainty = entropy / max_entropy  # 0 = certero, 1 = totalmente incierto
if uncertainty > 0.5 or max_prob < threshold:
    return None, max_prob
```

### 2.5 Modelo Alternativo — TensorFlow Keras

| Atributo | Valor |
|----------|-------|
| Archivo | modelo.keras |
| Tamaño | 0.92 MB (12x más pequeño que RF) |
| Arquitectura | Sequential: Dense(256, relu) → BN → Dropout(0.25) → Dense(128, relu) → BN → Dropout(0.20) → Dense(64, relu) → Dropout(0.10) → Dense(29, softmax) |
| Regularización | L2(0.0005) en capas Dense, EarlyStopping, ReduceLROnPlateau |
| Épocas máximas | 80 (configurable con SIGNBRIDGE_TF_EPOCHS) |
| Batch size | 64 (configurable) |
| Optimizador | Adam(lr=0.001) |
| Precisión reportada | No disponible en model_info.json.bak actual |

El modelo TF tiene la misma arquitectura adecuada para el tamaño del problema (126 features, 29 clases). La regularización con Dropout y L2 es apropiada. El early stopping previene overfitting.

**Ventaja sobre RF:** El modelo Keras es 12x más pequeño en disco y potencialmente más rápido en CPU para inferencia en tiempo real. También es convertible a ONNX o TFLite para distribución segura sin pickle.

---

## 3. PIPELINE DE ASISTENCIA IA (AIRouter)

### 3.1 Arquitectura del AIRouter

```
POST /api/ai/chat
    │
    ▼
AIService.chat()
    │
    ├── SignContextManager (gestiona buffer de señas por sesión)
    │
    ▼
AIRouter.generate(messages, profile, use_cache)
    │
    ├── 1. Verificar caché (AICache, TTL: 900s, max 256 items)
    │
    ├── 2. Seleccionar proveedor por orden de configuración:
    │     a. GeminiService (si GEMINI_API_KEY configurada)
    │     b. GroqService (si GROQ_API_KEY configurada)
    │     c. OpenRouterService (si OPENROUTER_API_KEY configurada)
    │     d. Offline fallback (reglas locales en ai_assistant.py)
    │
    ├── 3. Si proveedor falla → siguiente proveedor
    │
    ├── 4. Guardar en caché y memoria (MemoryManager)
    │
    └── 5. Retornar respuesta con metadata de proveedor
```

### 3.2 Evaluación del AIRouter

| Criterio | Estado | Nota |
|----------|--------|------|
| Fallback multi-proveedor | BUENO | Gemini → Groq → OpenRouter → offline |
| Caché de respuestas | BUENO | TTL 900s, máx 256 items |
| Gestión de errores | BUENO | Prueba automática confirma offline fallback |
| Streaming | PARCIAL | WS implementado pero no streaming verdadero |
| Memoria conversacional | BUENO | SQLite, por sesión |
| Perfiles de prompt | BUENO | chat, sign_correction, dictionary_tutor |
| Timeout | BUENO | 25s por proveedor |
| Seguridad de claves | BUENO | API keys solo en backend, nunca en frontend |

### 3.3 Problema: GeminiService no usa sistema de mensajes oficial

**Evidencia — gemini_service.py línea 48-54:**
```python
def _messages_to_prompt(self, messages: list[dict[str, str]]) -> str:
    lines = []
    for message in messages:
        role = message.get("role", "user")
        content = message.get("content", "")
        lines.append(f"{role.upper()}:\n{content}")
    return "\n\n".join(lines)
```

La API de Gemini soporta roles separados en `contents`, pero GeminiService concatena todos los mensajes en un único texto plano. Esto puede hacer que el modelo de Gemini no distinga correctamente entre el sistema prompt, el contexto y la solicitud del usuario.

**Solución recomendada:** Usar la estructura multi-turn de Gemini API con `role: "user"` y `role: "model"` correctamente.

### 3.4 Offline Fallback — Limitaciones

**Evidencia — ai_assistant.py:**
El fallback offline usa un diccionario de correcciones y respuestas fijas para frases predefinidas ("HOLA", "AYUDA", etc.). Para frases no reconocidas, devuelve la frase original sin corrección.

Esto es adecuado como degradación graciosa, pero la experiencia del usuario en modo offline es muy limitada.

---

## 4. EVALUACIÓN DEL MODELO DE DATOS DE ENTRENAMIENTO

| Criterio | Estado | Detalle |
|----------|--------|---------|
| Balance de clases | EXCELENTE | 100 muestras exactas por clase |
| Número de clases | BUENO | 29 clases (alfabeto + señas comunes) |
| Número de muestras totales | BAJO | 2755 muestras originales |
| Variedad de firmantes | CRÍTICO | Solo 1 firmante |
| Variedad de condiciones | DESCONOCIDO | Sin metadata de captura |
| Calidad de landmarks | BUENO | 126 features, capturadas con MediaPipe |
| Validación de anomalías | BUENO | IsolationForest con contamination=5% |
| Representación de señas dinámicas | MALO | J, Z, Ñ son señas dinámicas tratadas como estáticas |

### 4.1 Señas con Problemas Conocidos

Las siguientes señas en LSB (Lengua de Señas Boliviana) tienen componentes dinámicos que no se capturan correctamente con un solo frame estático:

| Seña | Tipo | Problema |
|------|------|---------|
| J | Dinámica (curva en el aire) | Capturada como frame final = similar a I |
| Z | Dinámica (zig-zag) | Capturada como frame final = similar a Z estática |
| Ñ | Dinámica (oscilación) | Capturada como N con movimiento |

Para estas señas, la accuracy real es probablemente menor que para señas estáticas.

---

## 5. MÉTRICAS REGISTRADAS Y EVALUACIÓN DE XAI

### 5.1 Métricas disponibles en model_info.json
- Accuracy global: 98.82%
- Classification report por clase (precision, recall, F1)
- Confusion matrix (29x29)
- Número de anomalías removidas
- Segundos de entrenamiento
- SHA-256 de artefactos

### 5.2 XAI (Explainability)
El campo `important_landmarks` contiene los 5 landmarks más importantes según `feature_importances_` del RandomForest:
```json
"important_landmarks": {
  "Landmark_X": 0.XXXX,
  ...
}
```

**Limitación:** Los índices de landmarks (p0-p125) no están mapeados a nombres anatómicos (p.ej: "dedo índice — articulación proximal"). Esto hace que la interpretación sea difícil sin código de referencia.

---

## 6. ANÁLISIS DE RENDIMIENTO DEL PIPELINE

| Etapa | Tiempo típico | Medido |
|-------|--------------|--------|
| MediaPipe hands detection | 15-30ms | Estimado del HANDS_FRAME_INTERVAL_MS=16ms |
| Envío por WebSocket | 1-2ms | Overhead de red local |
| Predicción sklearn (RF) | 5-20ms | inference_ms en logs SQLite |
| Predicción TF Keras | 3-10ms | No medido en producción |
| Buffer estabilidad (3 frames) | 360ms mínimo | 3 × PREDICT_INTERVAL_MS=120ms |
| Latencia total percibida | ~400-600ms | Desde seña hasta texto visible |

La latencia total es aceptable para uso en tiempo real pero podría mejorarse:
1. Reducir PREDICT_INTERVAL_MS de 120ms a 80ms
2. Usar modelo TF (más pequeño y rápido) en lugar de RF
3. Agregar modelo de predicción en el frontend con TFLite para reducir round-trips

---

## 7. RECOMENDACIONES PARA SIGNBRIDGE AI 2.0

### Corto plazo (obligatorio):
1. Corregir data leakage: split antes de augmentación
2. Aumentar umbral de confianza de 0.4 a 0.6-0.7 con validación
3. Implementar OOD detection básica con entropía
4. Normalizar landmarks relativo a muñeca (landmark 0)
5. Incluir MediaPipe como paquete npm, no CDN

### Mediano plazo:
6. Recolectar datos de 5+ firmantes diferentes
7. Implementar evaluación LOSO (Leave-One-Signer-Out)
8. Migrar modelo a ONNX o TFLite para eliminar pickle
9. Agregar reconocimiento de señas dinámicas (J, Z, Ñ) con pipeline temporal
10. Mejorar XAI: mapear landmark índices a nombres anatómicos

### Largo plazo:
11. Investigar modelos basados en transformers para secuencias de señas
12. Implementar feedback loop para mejorar el modelo con predicciones corregidas
13. Agregar dataset de señas más amplio (LSB completa)
14. Explorar adaptación de dominio para nuevos firmantes
