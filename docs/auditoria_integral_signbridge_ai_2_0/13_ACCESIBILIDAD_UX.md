# 13 — ACCESIBILIDAD Y UX
# Auditoría Técnica Integral — SignBridge AI → 2.0
# Fecha: 2026-10-16

---

## 1. CONTEXTO CRÍTICO

SignBridge AI es un sistema de accesibilidad para personas con discapacidad auditiva o de habla. Irónicamente, la interfaz de usuario misma no ha sido evaluada con estándares de accesibilidad (WCAG 2.2). El sistema está diseñado para ayudar a personas con discapacidad, pero puede no ser accesible para ellos mismos.

---

## 2. EVALUACIÓN DE ACCESIBILIDAD (ESTIMADA)

*Nota: No se realizó testing automático con axe, Lighthouse o testing manual con lectores de pantalla. Esta evaluación es ESTIMADA basada en análisis de código.*

### 2.1 WCAG 2.2 — Criterios evaluados

| Criterio | Nivel | Estado estimado | Evidencia |
|----------|-------|-----------------|-----------|
| 1.1.1 Non-text Content | A | PARCIAL | Iconos de lucide-react sin aria-label en algunos casos |
| 1.3.1 Info and Relationships | A | PARCIAL | Estructura semántica básica |
| 1.4.1 Use of Color | A | DESCONOCIDO | No analizado |
| 1.4.3 Contrast (Minimum) | AA | PREOCUPANTE | Diseño dark mode con colores grises (slate-400/500) puede tener bajo contraste |
| 2.1.1 Keyboard | A | DESCONOCIDO | No se probó navegación por teclado |
| 2.4.7 Focus Visible | AA | DESCONOCIDO | CSS `focus` no inspeccionado |
| 3.3.1 Error Identification | A | PARCIAL | Mensajes de error en toast, algunos sin descripción completa |
| 4.1.2 Name, Role, Value | A | PARCIAL | aria-labels no verificados sistemáticamente |

### 2.2 Hallazgos positivos de accesibilidad

1. **Modo de alto contraste** disponible en SettingsPanel (toggle `high_contrast`)
2. **Texto a voz (TTS)** implementado para predicciones detectadas
3. **Ajuste de tamaño de fuente** en configuración (font_size: normal/large)
4. **Modo kiosco** para presentaciones sin elementos de navegación distractores
5. **Subtítulos en tiempo real** en el panel de cámara

### 2.3 Hallazgos negativos

**ACC-001: Aplicación diseñada para usuarios OYENTES que ayudan a personas sordas**

El análisis de la interfaz sugiere que el operador del sistema es una persona oyente que ayuda a un usuario sordo. La pantalla de login, el dashboard, los controles son para el operador. No existe un modo de "usuario final" simplificado para la persona con discapacidad.

**ACC-002: Iconos sin texto alternativo**

En `CameraPanel.jsx`, muchos controles usan solo iconos (Lucide React) sin texto visible:
```jsx
<Camera className="h-5 w-5" />  // Sin aria-label
<Lock className="h-4 w-4" />   // Sin aria-label
```

Para usuarios con baja visión que usan lectores de pantalla, estos controles serían inaccesibles.

**ACC-003: Flash y efectos de partículas**

Los efectos de confeti (`canvas-confetti`) y partículas (`tsparticles`) pueden causar problemas para usuarios con epilepsia fotosensible.

**ACC-004: Sin modo sin animaciones (prefers-reduced-motion)**

No se detectó respeto por la media query `prefers-reduced-motion` en el CSS ni en las animaciones de Framer Motion.

**ACC-005: Dependencia de video en tiempo real**

Toda la funcionalidad principal depende de la cámara. Sin soporte para entrada alternativa (imágenes estáticas, upload de video), el sistema es completamente inutilizable para personas con discapacidad visual o que no pueden usar la cámara.

---

## 3. EVALUACIÓN DE UX

### 3.1 Fortalezas de UX

1. **Modo Academia gamificado** — excelente idea para aprendizaje de señas
2. **Buffer de palabras visible** — el usuario ve qué se está escribiendo
3. **Subtítulos en tiempo real** — feedback inmediato de la detección
4. **Feedback de confianza** — barra de confianza de predicción visible
5. **Toast notifications** — retroalimentación no intrusiva con Sonner
6. **Animaciones de estado** — transiciones suaves con Framer Motion
7. **Indicador de estado del backend** — visible en LoginScreen
8. **Modo focus** — reduce distracciones en uso real

### 3.2 Debilidades de UX

**UX-001: Flujo de primeros pasos confuso**
El `OnboardingWizard` se muestra la primera vez, pero no hay guía clara sobre:
1. Capturar señas primero
2. Entrenar el modelo
3. Usar la cámara para predecir

Sin completar estos pasos en orden, el sistema muestra "Sin modelo" y el usuario no sabe qué hacer.

**UX-002: CameraPanel sobrecargado**
El panel de cámara contiene demasiadas funciones en una sola pantalla:
- Cámara en vivo
- Buffer de palabras
- Controles de modo (traducir/capturar/academia)
- Configuración de umbral
- Selección de algoritmo
- Conteo de capturas
- Estado del modelo
- HUD técnico (FPS, tiempo de inferencia)

**UX-003: Sin indicación clara del estado de MediaPipe**
Si MediaPipe no cargó (CDN no disponible), el usuario solo ve que la cámara "no funciona" sin mensaje específico.

**UX-004: Modo offline no documentado en la interfaz**
Si el usuario activa modo offline en configuración, no hay indicación visual clara de que el chat IA usa respuestas limitadas.

**UX-005: Academia sin progreso guardado**
El módulo academia acumula puntos y nivel, pero estos se reinician al cambiar de modo o recargar. No se persiste el progreso del aprendizaje.

---

## 4. FLUJO DE USUARIO ANALIZADO

### 4.1 Flujo feliz (primera vez)
```
1. Instalar y arrancar sistema (start.bat)
2. Abrir navegador → OnboardingWizard
3. Hacer clic en "Comenzar" → LoginScreen
4. Ingresar credenciales → Dashboard principal
5. Ir a "Captura" → CameraPanel en modo captura
6. Escribir nombre de seña → hacer seña → capturar 100+ veces
7. Repetir para cada seña
8. Ir a "Entrenar" → POST /api/train → 21 segundos
9. Ir a "Traducir" → CameraPanel en modo predicción
10. Hacer señas → ver predicciones en buffer
```

**Problema:** El paso 6-8 requiere repetir un proceso tedioso 29 veces (una por clase). Sin guía de progreso, el operador no sabe cuántas muestras tiene de cada seña ni cuántas faltan.

### 4.2 Flujo de chat IA
```
1. Panel lateral de chat
2. Las predicciones se acumulan en el buffer de palabras
3. El operador hace clic "Enviar" o espera auto-envío
4. El texto se envía al chat como mensaje del usuario
5. AIRouter procesa y devuelve respuesta
6. Chat muestra provider, respuesta y metadata
```

**Bien diseñado:** El flujo de chat integrado con las predicciones de señas es una característica diferenciadora.

---

## 5. ANÁLISIS DE COMPATIBILIDAD

| Plataforma | Estado | Notas |
|-----------|--------|-------|
| Chrome (Windows) | FUNCIONAL | Plataforma de desarrollo |
| Firefox | PROBABLE | MediaPipe soportado |
| Safari | DESCONOCIDO | getUserMedia puede diferir |
| Edge | PROBABLE | Basado en Chromium |
| Mobile (Android) | POSIBLE | Requiere cámara frontal |
| Mobile (iOS) | PROBLEMÁTICO | WebRTC limitaciones |
| Tauri Desktop | FUNCIONAL | Build de escritorio disponible |
| PWA | IMPLEMENTADO | InstallPrompt.jsx existe |

---

## 6. RECOMENDACIONES

### Accesibilidad (inmediatas):
1. Agregar `aria-label` a todos los botones de solo icono
2. Implementar `prefers-reduced-motion` para desactivar animaciones
3. Agregar `role="alert"` a toasts y mensajes de error
4. Verificar contraste de colores con una herramienta (WebAIM Contrast Checker)

### UX (corto plazo):
5. Agregar panel de progreso de captura (cuántas muestras por clase)
6. Separar CameraPanel en paneles más pequeños por modo
7. Mejorar mensajes de error de MediaPipe CDN
8. Persistir progreso del módulo academia en SQLite

### Largo plazo:
9. Evaluación formal con WCAG 2.2 usando axe-core
10. Testing con usuarios reales con discapacidad auditiva
11. Modo de usuario final (simplificado para la persona sorda)
12. Soporte para entrada por imagen estática (no solo cámara en vivo)
