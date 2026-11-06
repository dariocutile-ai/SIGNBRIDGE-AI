# 11 — PRIVACIDAD Y ÉTICA DE DATOS
# Auditoría Técnica Integral — SignBridge AI → 2.0
# Fecha: 2026-10-16

---

## 1. CONTEXTO

SignBridge AI procesa datos sensibles:
- **Video en tiempo real** de personas (a través de la cámara)
- **Gestos y señas** de manos (datos biométricos comportamentales)
- **Conversaciones de chat** con el asistente IA (datos de comunicación)
- **Historial de detecciones** almacenado en SQLite

Los usuarios objetivo incluyen personas con discapacidad auditiva o de habla, lo que los convierte en una categoría especialmente protegida bajo regulaciones de privacidad.

---

## 2. DATOS PROCESADOS Y SU SENSIBILIDAD

| Tipo de dato | Sensibilidad | Almacenado | Compartido externamente |
|--------------|-------------|-----------|------------------------|
| Video de cámara (frames) | ALTA | NO (solo en memoria) | NO |
| Landmarks de manos (coordenadas) | MEDIA | PARCIAL (CSV, SQLite) | NO |
| Señas predichas | BAJA | SÍ (SQLite detections) | NO |
| Mensajes de chat IA | MEDIA-ALTA | SÍ (SQLite ai_messages) | SÍ (a API IA externa) |
| Nombre del operador | BAJA | SÍ (localStorage) | NO |
| Configuración del sistema | BAJA | SÍ (SQLite app_settings) | NO |

**Hallazgo crítico:** Los mensajes de chat se envían a proveedores externos (Gemini, Groq, OpenRouter) sin que el usuario sepa explícitamente qué proveedor se usa ni cuáles son sus políticas de privacidad.

---

## 3. PROBLEMAS DE PRIVACIDAD IDENTIFICADOS

### PRIV-001: Sin política de privacidad formal
**Severidad:** ALTO (para despliegue real)

No existe ningún documento de política de privacidad, aviso de cookies, ni términos de uso. Para un sistema que procesa video en tiempo real y datos biométricos comportamentales de personas con discapacidad, esto es una omisión significativa.

**Regulaciones potencialmente aplicables:**
- RGPD (si hay usuarios europeos)
- Ley Orgánica de Protección de Datos (Bolivia / Latinoamérica)
- COPPA (si hay menores de edad)
- HIPAA (si se usa en contexto de salud en EE.UU.)

### PRIV-002: Mensajes de chat enviados a APIs externas sin consentimiento explícito
**Severidad:** ALTO

**Evidencia — api_server.py líneas 198-206:**
```python
ai_router = AIRouter(
    ...
)
```

Los mensajes del chat se envían a Gemini, Groq o OpenRouter según disponibilidad, sin que el usuario conozca:
1. Qué proveedor se usa en cada momento
2. Las políticas de retención de Gemini/Groq/OpenRouter
3. Si los datos se usan para entrenar modelos de esos proveedores

**Mitigación actual:** El campo `provider` se devuelve en las respuestas de IA, pero el usuario final no recibe esta información de forma transparente.

**Recomendación:**
- Mostrar siempre al usuario qué proveedor IA se está usando
- Agregar consentimiento explícito antes de usar IA externa
- Implementar modo offline por defecto con opt-in para IA externa

### PRIV-003: Conversaciones almacenadas sin cifrado
**Severidad:** MEDIO

Los mensajes de chat se almacenan en SQLite (`ai_messages` tabla) en texto plano. Si alguien obtiene acceso físico al archivo `signbridge.sqlite3`, puede leer todas las conversaciones.

```sql
-- Ejemplo de datos expuestos:
SELECT role, content FROM ai_messages;
-- "user: Necesito ayuda médica urgente"
-- "assistant: ..."
```

Para un sistema de comunicación de personas con discapacidad en contextos médicos o legales, esto puede ser especialmente sensible.

### PRIV-004: Landmarks de manos almacenados indefinidamente
**Severidad:** MEDIO

El archivo `datos_senas.csv` contiene landmarks (coordenadas de manos) usados para entrenamiento. No hay:
- Política de retención (¿cuánto tiempo se guardan?)
- Mecanismo de eliminación de datos personales
- Identificación de a quién pertenecen los landmarks

Para el caso de uso actual (1 firmante académico), el riesgo es bajo. Para un sistema multiusuario, es crítico.

### PRIV-005: Historial de detecciones sin política de retención
**Severidad:** BAJO

La tabla `detections` en SQLite crece indefinidamente. A las 544 detecciones registradas, el tamaño es mínimo, pero sin límite de retención a largo plazo.

### PRIV-006: Video procesado solo en memoria — Aspecto positivo
**Severidad:** N/A (fortaleza)

Los frames de video de la cámara NO se envían al backend — solo los landmarks extraídos. Esto es arquitectónicamente correcto desde el punto de vista de privacidad:
```
CameraPanel.jsx → MediaPipe (en browser) → landmarks [números] → backend
              NO: frames de video → backend
```

### PRIV-007: Modo offline por defecto disponible
**Fortaleza identificada**

El sistema puede operar en modo offline completo (sin APIs externas). Esta característica es valiosa para entornos sensibles (hospitales, juzgados) y debe documentarse y promocionarse como característica de privacidad.

---

## 4. ANÁLISIS ÉTICO DEL SISTEMA DE IA

### 4.1 Sesgos conocidos en el dataset

| Tipo de sesgo | Evidencia | Impacto potencial |
|---------------|-----------|-----------------|
| Sesgo de firmante único | 1 firmante en todo el dataset | Sistema funciona mejor con el firmante entrenado |
| Sesgo de condiciones controladas | Sin variación de iluminación/ángulo | Degradación en condiciones reales |
| Sesgo de dominancia manual | Sin registro de cuál mano se usó | Posible diferencia entre zurdos y diestros |
| Sesgo de tamaño de mano | 1 firmante = 1 tamaño de mano | Puede no funcionar bien con manos pequeñas/grandes |

### 4.2 Impacto en poblaciones vulnerables

El sistema está diseñado para ayudar a personas con discapacidad auditiva o de habla. Los sesgos identificados tienen un impacto desproporcionado en:

- **Personas con diferentes fisiologías de mano** (artritis, manos muy pequeñas/grandes, amputaciones parciales)
- **Firmantes zurdos** (si el dataset se capturó principalmente con mano derecha)
- **Contextos de uso real** (sin las condiciones controladas de captura)

### 4.3 Declaración de limitaciones requerida

Para un despliegue ético, el sistema debe incluir:
- Advertencia de que el modelo fue entrenado con datos de un único firmante
- Instrucciones para mejorar precisión (calibración por usuario)
- Opción de retroalimentación cuando la predicción es incorrecta

---

## 5. RECOMENDACIONES DE PRIVACIDAD Y ÉTICA

### Inmediatas (antes de cualquier despliegue real):
1. **Crear política de privacidad** que describa qué datos se recopilan y para qué
2. **Mostrar proveedor IA activo** al usuario en el chat
3. **Agregar consentimiento explícito** para el uso de APIs externas
4. **Agregar política de retención**: eliminar detecciones antiguas (>90 días)

### Mediano plazo:
5. **Cifrar ai_messages** en SQLite o usar cifrado de base de datos (SQLCipher)
6. **Implementar derecho de supresión**: botón "Borrar todos mis datos"
7. **Agregar metadatos de consentimiento** al CSV de capturas
8. **Documentar limitaciones del modelo** en la interfaz (not a medical device)

### Para uso médico o legal:
9. **Auditoría de IA del mundo real** (NIST AI RMF)
10. **Evaluación de impacto algorítmico** (OECD AI)
11. **Certificación de accesibilidad** (WCAG 2.2 AA mínimo)

---

## 6. TABLA RESUMEN

| ID | Problema | Regulación afectada | Prioridad | Para despliegue real |
|----|----------|-------------------|-----------|---------------------|
| PRIV-001 | Sin política de privacidad | RGPD Art. 13-14 | P1 | OBLIGATORIO |
| PRIV-002 | Datos a APIs sin consentimiento | RGPD Art. 6 | P1 | OBLIGATORIO |
| PRIV-003 | Chat sin cifrar | Buenas prácticas | P2 | RECOMENDADO |
| PRIV-004 | Landmarks sin retención | RGPD Art. 5(1)(e) | P2 | RECOMENDADO |
| PRIV-005 | Detecciones sin límite | Buenas prácticas | P3 | BAJO |
| PRIV-006 | Video no almacenado | N/A (fortaleza) | — | MANTENER |
| PRIV-007 | Modo offline disponible | N/A (fortaleza) | — | DOCUMENTAR |
