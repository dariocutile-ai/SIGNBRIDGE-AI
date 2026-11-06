# Señas dinámicas

El reconocimiento dinámico usa el modelo Holistic de MediaPipe en un trabajador del navegador. La cámara y el modelo se ejecutan localmente; no se envía ni se guarda video. Para entrenar, el backend recibe landmarks de manos, rostro y postura, los cifra antes de guardarlos en SQLite y guarda solo un HMAC del código anónimo del participante.

## Preparar el entorno

1. Instala las dependencias del frontend desde `signbridge-web` con `npm install`. Los scripts `predev` y `prebuild` copian los archivos WASM necesarios de MediaPipe a `public/mediapipe/wasm/`.
2. Descarga y fija `SIGNBRIDGE_SEQUENCE_ENCRYPTION_KEY` en `.env` con el comando de `.env.example`. Conserva esa clave: si cambia, las grabaciones existentes no podrán descifrarse para entrenar. Usa una clave distinta de `SIGNBRIDGE_MODEL_INTEGRITY_KEY`.
3. Inicia el backend y el frontend como de costumbre. La primera vez, permite acceso a la cámara.

## Capturar y entrenar

La última versión aprobada permanece activa mientras se evalúan capturas nuevas. El panel **Entrenar** ofrece restaurar la versión dinámica anterior si la nueva no da el resultado esperado.

1. En **Capturar**, encuadra el rostro, el torso y las manos. Escribe la etiqueta y un código aleatorio que puedas repetir para identificar al mismo participante; no uses nombres ni datos personales. Lee y acepta el consentimiento antes de grabar.
2. Elige `Desarrollo` o `Prueba final` para el firmante. Usa el mismo grupo en todas sus señas; el backend rechaza un código que intente aparecer en ambos.
3. Graba el movimiento completo durante 0,7 a 8 segundos. Se exige continuidad mínima de manos (80%), rostro y torso (65% cada uno). Las capturas que no cumplen se descartan.
4. Reúne al menos 9 muestras por seña y 3 participantes distintos por seña en cada grupo. Son mínimos operativos, no una cantidad suficiente para demostrar precisión. Para el primer piloto apunta a unas 100 secuencias de prueba por seña y varios firmantes que nunca aparezcan en desarrollo. Varía velocidad, sesión, distancia, iluminación, orientación y cámara.
5. En **Entrenar**, el modelo valida por firmante solo con desarrollo, se ajusta solo con ese grupo y comprueba el candidato con la prueba final reservada. Solo activa si supera el umbral configurable (85% por defecto) en ambas evaluaciones. Si faltan datos o no pasa, el modelo anterior se conserva.
6. En **Seña dinámica**, graba una prueba de reconocimiento. Esa secuencia se envía para inferencia y se descarta; nunca se agrega al dataset. Si la confianza queda por debajo del umbral configurable (75% por defecto), el modelo responde “No estoy seguro”.

La evaluación reporta métricas por seña, F1 macro, matriz de confusión, abstenciones y latencia. El informe actual no calcula intervalos de confianza; para cuantificar incertidumbre se recomienda remuestrear agrupando por firmante, porque varias grabaciones de una persona no son observaciones independientes. El conjunto dinámico local observado tiene una sola secuencia y no cuenta con prueba independiente, así que no permite entrenar ni demostrar rendimiento. La clasificación de una seña aislada y la concatenación de etiquetas no constituyen traducción gramatical de frases LSBO. Para esa función hacen falta un corpus de frases con anotación temporal/contextual y evaluación con personas conocedoras de LSBO.
