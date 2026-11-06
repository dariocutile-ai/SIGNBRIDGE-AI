# Justificación del Proyecto — SignBridge AI v2.1

## 1. Contexto del Problema

En Bolivia, la comunidad sorda enfrenta barreras significativas de comunicación en su interacción con instituciones públicas y privadas. Según datos del Instituto Nacional de Estadística (INE), se estima que más de 22,000 personas en Bolivia tienen discapacidad auditiva, muchas de las cuales utilizan la Lengua de Señas Boliviana (LSBO) como su principal medio de comunicación.

La LSBO, a diferencia de la Lengua de Señas Americana (ASL) o la Lengua de Señas Mexicana (LSM), carece de herramientas tecnológicas de traducción automática. Las personas sordas que acuden a bancos, hospitales, oficinas de trámites y otros servicios públicos dependen de intérpretes humanos que no siempre están disponibles, generando exclusión y dependencia.

## 2. Justificación Técnica

### 2.1. Avances en visión por computadora
La biblioteca MediaPipe de Google, con su modelo Holistic Landmarker, permite extraer en tiempo real 543 puntos de referencia del cuerpo humano (manos, rostro y postura) directamente en el navegador web mediante WebAssembly. Esto elimina la necesidad de hardware especializado y reduce la latencia al procesar los datos localmente.

### 2.2. Modelos de clasificación accesibles
Los algoritmos de aprendizaje automático como Random Forest, SVM y redes neuronales (MLP, TensorFlow) han demostrado efectividad en la clasificación de señas a partir de landmarks, alcanzando accuracies superiores al 90% en datasets controlados. El proyecto combina estos enfoques con un pipeline de evaluación riguroso que separa datos por firmante.

### 2.3. PWA como plataforma universal
El desarrollo como Progressive Web App (PWA) permite que el sistema funcione en cualquier dispositivo con navegador moderno sin necesidad de instalación, facilitando su despliegue en terminales de atención pública (modo kiosco) sin costos de distribución.

### 2.4. Cifrado de datos biométricos
El manejo de datos de rostro y postura corporal requiere protección especial bajo la Ley N° 164 de Telecomunicaciones de Bolivia. El sistema implementa cifrado AES-256-GCM para las capturas y un protocolo de consentimiento informado antes de almacenar cualquier muestra.

## 3. Justificación Social

### 3.1. Derecho a la comunicación
La Constitución Política del Estado Plurinacional de Bolivia (Art. 70-72) reconoce los derechos de las personas con discapacidad a la comunicación accesible. Un traductor automático de LSBO contribuye directamente a este mandato constitucional.

### 3.2. Inclusión en servicios públicos
El sistema está diseñado específicamente para contextos de atención al público: bancos, hospitales, oficinas de documentos y comisarías. Las reglas NLP del módulo de corrección gramatical incluyen vocabulario específico para estos escenarios.

### 3.3. Componente educativo
El módulo academia gamificado busca incentivar el aprendizaje de la LSBO entre personas oyentes, promoviendo la comunicación bidireccional y la sensibilización sobre la cultura sorda boliviana.

## 4. Justificación Metodológica

### 4.1. Evaluación por firmante independiente
A diferencia de muchos proyectos de reconocimiento de señas que reportan métricas infladas por mezclar datos del mismo firmante en entrenamiento y prueba, SignBridge AI implementa una evaluación con **separación estricta por firmante** (Leave-One-Signer-Out / partición independiente por firmante). Esto garantiza que las métricas reportadas reflejan la capacidad real de generalización del modelo a nuevos usuarios.

### 4.2. Protocolo ético de captura
El pipeline de captura exige:
- Consentimiento explícito antes de almacenar datos
- Uso de códigos anónimos en lugar de nombres reales
- Cifrado AES-256-GCM de las secuencias almacenadas
- Separación del video original (que nunca se guarda) de los landmarks

### 4.3. Reproducibilidad
El código fuente completo, los modelos entrenados y los scripts de evaluación se entregan junto con el informe, permitiendo la reproducción independiente de los resultados.

## 5. Viabilidad

| Aspecto | Evaluación |
|---|---|
| **Técnica** | ✅ Viable — MediaPipe, FastAPI y React son tecnologías maduras con amplia documentación |
| **Económica** | ✅ Viable — Todo el stack es open source; el hardware requerido es una webcam estándar |
| **Temporal** | ✅ Viable — El desarrollo iterativo con sprints de 2 semanas se alinea con el cronograma del Proyecto Integrador II |
| **Social** | ✅ Viable — Existe demanda real de herramientas de traducción LSBO; la comunidad sorda de Cochabamba ha participado en pruebas piloto |

## 6. Impacto Esperado

1. **Reducción de barreras de comunicación** en puntos de atención al público
2. **Primer traductor automático de LSBO** basado en visión por computadora con evaluación por firmante
3. **Herramienta pedagógica** para incentivar el aprendizaje de la LSBO entre oyentes
4. **Base técnica reutilizable** para futuros proyectos de accesibilidad en Bolivia
5. **Protocolo ético replicable** para captura y manejo de datos biométricos en investigación

