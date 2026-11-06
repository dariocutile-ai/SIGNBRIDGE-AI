# Objetivos del Proyecto — SignBridge AI v2.1

## 1. Objetivo General

Desarrollar un sistema de traducción de Lengua de Señas Boliviana (LSBO) a texto en español mediante visión por computadora e inteligencia artificial, que permita la comunicación accesible entre personas sordas y oyentes en contextos cotidianos de servicio público en Bolivia.

## 2. Objetivos Específicos

### OE-1. Captura y procesamiento de landmarks holísticos
Implementar un módulo de captura en tiempo real que extraiga landmarks de manos, rostro y postura corporal mediante MediaPipe Holistic Landmarker, procesando los datos en un Web Worker para no bloquear la interfaz de usuario.

### OE-2. Clasificación de señas aisladas (estáticas)
Entrenar y evaluar modelos de clasificación supervisada (Random Forest, SVM, MLP, TensorFlow) sobre un dataset de landmarks de 126 features (63 por mano × 2 manos) para reconocer señas aisladas de la LSBO con accuracy superior al 90% en validación por firmante.

### OE-3. Reconocimiento de señas dinámicas (secuencias temporales)
Diseñar e implementar un pipeline de captura cifrada de secuencias temporales completas (manos + rostro + postura + blendshapes) con validación cruzada por firmante independiente, que permita reconocer señas que requieren movimiento.

### OE-4. Corrección gramatical automática
Integrar un módulo de procesamiento de lenguaje natural (NLP) con más de 130 reglas lingüísticas específicas para la LSBO que transforme las secuencias de etiquetas detectadas en oraciones gramaticalmente correctas en español, considerando las diferencias sintácticas entre la LSBO y el castellano.

### OE-5. Asistente conversacional con IA
Incorporar un asistente de inteligencia artificial multiproveedor (Gemini, Groq, OpenRouter + fallback offline) que contextualice las detecciones de señas, genere respuestas culturalmente apropiadas y ofrezca sugerencias pedagógicas sobre la LSBO.

### OE-6. Interfaz accesible y gamificada
Construir una interfaz web progresiva (PWA) con React que incluya un modo academia gamificado con sistema de XP, combos y niveles, un modo kiosco para terminales de atención pública, y soporte de accesibilidad ARIA para lectores de pantalla.

### OE-7. Seguridad y privacía del dato sensible
Garantizar la protección de los datos biométricos mediante cifrado AES-256-GCM de las capturas de secuencias, autenticación JWT con rotación de secretos, hash bcrypt de credenciales, y consentimiento informado explícito del participante antes de almacenar cualquier muestra.

### OE-8. Evaluación rigurosa con separación por firmante
Implementar un protocolo de evaluación que separe estrictamente los datos de entrenamiento y prueba por firmante (no por muestra), reportando métricas de F1 macro y accuracy en particiones independientes para garantizar que las métricas reflejen generalización real.

## 3. Alcance

### Incluido
- Reconocimiento de señas aisladas (estáticas, ambas manos)
- Reconocimiento de señas dinámicas (secuencias temporales holísticas)
- Corrección gramatical LSBO → español
- Asistente IA contextual multiproveedor
- Interfaz PWA responsive con modo kiosco
- Módulo academia gamificado
- Pipeline de captura ética con cifrado y consentimiento
- API REST + WebSocket para inferencia en tiempo real

### Excluido
- Traducción inversa (español → LSBO animada)
- Reconocimiento continuo de discurso largo en LSBO
- Soporte para otras lenguas de señas (ASL, LSM, etc.)
- Aplicación móvil nativa (solo PWA)
- Integración con hardware especializado (guantes, sensores)

## 4. Supuestos y Restricciones

### Supuestos
- Los usuarios disponen de una webcam estándar con resolución mínima de 640×480
- El entorno de uso tiene iluminación suficiente para la detección de landmarks
- Los firmantes se ubican a 30-50 cm de la cámara
- El navegador soporta WebRTC, Web Workers y WebAssembly (Chrome 90+ / Edge 90+)

### Restricciones
- El sistema funciona exclusivamente con señas del vocabulario entrenado
- La accuracy del modelo depende de la calidad y diversidad del dataset
- El procesamiento de video se realiza en el navegador del cliente (no en servidor)
- Las señas dinámicas requieren un modelo entrenado con muestras de al menos 3 firmantes independientes por clase

