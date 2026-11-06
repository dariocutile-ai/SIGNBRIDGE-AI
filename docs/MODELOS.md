# Modelos, datasets y evaluación

## Dos flujos de reconocimiento

El flujo heredado usa MediaPipe Hands y vectores planos de 63 valores por mano (126 para dos manos). La API valida dimensión y finitud antes de la inferencia. Sus predicciones se estabilizan entre fotogramas y se concatenan en un buffer de palabras; esto no representa una traducción gramatical validada.

El flujo dinámico usa MediaPipe Holistic en un Web Worker y conserva la secuencia completa en el cliente hasta enviarla para captura o inferencia. Cada fotograma parte de 1.711 valores: manos (126), postura (99), malla facial (1.434) y blendshapes faciales (52). El backend normaliza manos y postura respecto al ancho de hombros, conserva las blendshapes y las máscaras de visibilidad, y obtiene 280 características por fotograma. Re-muestrea cada secuencia a 64 fotogramas y usa una red Conv1D bidireccional GRU.

## Entrenamiento y evaluación

El modelo por fotograma particiona muestras originales antes de filtrado/aumento y ajusta su escalador solo con entrenamiento. El CSV disponible no contiene metadatos fiables de firmante o sesión; por ello su holdout no mide generalización a personas nuevas y no se presenta como precisión fiable.

El modelo dinámico separa dos grupos por firmante: `development` y `independent_test`. Ejecuta validación leave-one-participant-out solo dentro de desarrollo, ajusta el modelo final solo con ese grupo y mide el resultado una vez más con la cohorte independiente. El API impide asignar un código de firmante a ambos grupos. Las capturas antiguas sin asignación se tratan como desarrollo.

Como piso operativo, cada seña requiere al menos 9 secuencias y 3 firmantes distintos en cada grupo. Ese piso permite ejecutar el pipeline; no demuestra precisión. Para un primer piloto se recomienda alrededor de 100 secuencias de prueba por seña, recogidas de varios firmantes completamente excluidos de desarrollo. Clips de una persona no son observaciones independientes: estima incertidumbre mediante remuestreo agrupado por firmante y evalúa con especialistas LSBO. El informe actual no calcula intervalos de confianza.

El informe registra conteos por seña y grupo, accuracy, F1 macro, métricas por clase, matriz de confusión con abstenciones, umbral configurable, cobertura, tasa de abstención y latencia media por secuencia en la prueba. El candidato solo se escribe y activa si supera el umbral configurable de F1 macro (85% por defecto) tanto en validación como en prueba independiente. El umbral de abstención de inferencia (75% por defecto) es una regla configurable; no garantiza detectar todas las señas desconocidas. Si faltan datos o falla una evaluación, se conserva el modelo previo. Reutilizar una cohorte de prueba para escoger entre muchos candidatos reduce su independencia; para decisiones finales reúne una cohorte nueva.

Cada versión nueva registra hash del dataset, conteos, parámetros, métricas y método de evaluación. Los artefactos se escriben atómicamente y se firman con HMAC usando `SIGNBRIDGE_MODEL_INTEGRITY_KEY`. Las versiones dinámicas anteriores verificadas pueden restaurarse desde el panel de entrenamiento. Al agregar capturas, la última versión aprobada permanece disponible mientras se valida el siguiente candidato; el estado indica si hay ejemplos nuevos pendientes de evaluación.

## Modelos heredados

Los archivos existentes no se borraron. Los artefactos que no incluyen una firma autenticada se rechazan antes de `pickle.load()` o del cargador de Keras. No deben firmarse automáticamente sus digests actuales: esto probaría consistencia desde ahora, no origen confiable. Un operador debe proporcionar una procedencia verificable o entrenar un nuevo modelo.

## Límites de los datos disponibles

El conjunto dinámico local observado contiene una sola secuencia de desarrollo, de una sola persona y una sola clase; no permite entrenar ni evaluar y no tiene cohorte de prueba independiente. El CSV actual contiene 2.911 filas, 126 características y 29 etiquetas, con 100–111 filas por etiqueta. Carece de identificadores fiables de firmante/sesión y conserva una etiqueta sospechosa sin corregir hasta confirmar su procedencia. Para medir fiabilidad hacen falta ejecuciones naturales en varias sesiones y participantes, con prueba bloqueada por firmante y revisión de personas conocedoras de LSBO.
