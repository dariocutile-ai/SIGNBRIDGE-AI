# 09 — DEPENDENCIAS Y VULNERABILIDADES
# Auditoría Técnica Integral — SignBridge AI → 2.0
# Fecha: 2026-10-16

---

## 1. DEPENDENCIAS BACKEND (requirements.txt)

| Paquete | Versión declarada | Propósito | Estado |
|---------|-----------------|-----------|--------|
| fastapi | >=0.100.0 | Framework API | OK |
| uvicorn[standard] | >=0.22.0 | Servidor ASGI | OK |
| python-multipart | >=0.0.6 | Parseo de form data | OK |
| python-jose[cryptography] | >=3.3.0 | JWT (librería principal) | OK |
| passlib[bcrypt] | >=1.7.4 | Hash de contraseñas | OK |
| scikit-learn | >=1.3.0 | Modelos ML | OK |
| numpy | >=1.24.0 | Arrays numéricos | OK |
| pandas | >=2.0.0 | Manejo de CSV | OK |
| tensorflow | >=2.13.0 | Modelo Keras alternativo | GRANDE (>500MB) |
| psutil | >=5.9.0 | Métricas de sistema | OK |
| slowapi | >=0.1.9 | Rate limiting | OPCIONAL (fallback a noop) |
| pydantic | >=2.0.0 | Validación de datos | OK |

### 1.1 Observaciones sobre Dependencias Backend

**DEP-001: tensorflow como dependencia obligatoria**
TensorFlow (>=2.13.0) pesa más de 500MB instalado. Se importa solo en `_train_tensorflow_model()` dentro de un bloque try/except, lo que significa que es opcional en tiempo de ejecución pero está declarado como requerido.

**Impacto:** Instalación de 500MB+ solo para tener la opción de entrenar con TF. Para usuarios que solo usan RF (caso más común), esto es innecesario.

**Recomendación:** Separar requirements.txt en:
- `requirements.txt` — dependencias base (sin tensorflow)
- `requirements-full.txt` o `requirements-tensorflow.txt` — incluye tensorflow

**DEP-002: Sin versiones fijadas (pinning)**
Todas las versiones usan `>=` (mayor o igual). Esto puede causar que una actualización de un paquete rompa el sistema de forma inesperada.

**Recomendación:** Generar un `requirements.lock` con versiones exactas:
```bash
pip freeze > requirements.lock
```
Y usar en producción/CI: `pip install -r requirements.lock`

**DEP-003: slowapi como dependencia opcional pero no documentada**
El código tiene un try/except para `slowapi` con fallback silencioso. Si slowapi no está instalada, el rate limiting se desactiva sin advertencia al administrador.

---

## 2. DEPENDENCIAS FRONTEND (package.json)

### 2.1 Dependencias de producción

| Paquete | Versión | Propósito | Peso | Estado |
|---------|---------|-----------|------|--------|
| react | ^19.1.0 | Framework UI | ~45KB | OK |
| react-dom | ^19.1.0 | DOM rendering | Incluido | OK |
| framer-motion | ^12.23.3 | Animaciones | ~35KB | OK |
| lucide-react | ^0.517.0 | Iconos SVG | ~15KB (tree-shaking) | OK |
| recharts | ^2.15.3 | Gráficos | ~60KB | OK |
| zustand | ^5.0.5 | Estado global | ~3KB | OK |
| sonner | ^2.0.5 | Toast notifications | ~5KB | OK |
| @formkit/auto-animate | ^0.8.2 | Animaciones de listas | ~4KB | OK |
| canvas-confetti | ^1.9.3 | Efectos de confeti | ~8KB | OK |
| react-tsparticles | ^2.12.2 | Partículas animadas | ~100KB+ | PESADO |
| tsparticles | ^2.12.0 | Motor de partículas | ~50KB | PESADO |
| jspdf | ^2.5.2 | Generación de PDF | ~200KB+ | PESADO |
| jspdf-autotable | ^3.8.5 | Tablas en PDF | ~40KB | OK |

### 2.2 Dependencias de desarrollo

| Paquete | Versión | Propósito |
|---------|---------|-----------|
| @vitejs/plugin-react | ^4.5.2 | Plugin React para Vite |
| vite | ^6.3.5 | Bundler/Dev server |
| eslint | ^9.25.0 | Linter JS |
| @eslint/js | ^9.25.0 | Reglas base ESLint |
| eslint-plugin-react-hooks | ^5.2.0 | Reglas de hooks |
| eslint-plugin-react-refresh | ^0.4.19 | HMR rules |
| globals | ^16.0.0 | Variables globales ESLint |

### 2.3 Observaciones sobre Dependencias Frontend

**DEP-004: react-tsparticles + tsparticles (pesado)**
Estas dos librerías (~150KB combinadas) se usan solo en `NetworkBackground.jsx` para el efecto de partículas en el fondo. Si este efecto es solo decorativo, el impacto en el tamaño del bundle es desproporcionado.

**Recomendación:** 
- Opción A: Eliminar y reemplazar con una animación CSS pura
- Opción B: Cargar de forma lazy con `import()` dinámico

**DEP-005: jspdf + jspdf-autotable (pesado, uso no confirmado)**
jspdf (~200KB) está declarado en package.json pero no se detectó uso activo en los archivos revisados. Si no se usa actualmente, debe eliminarse. Si se usa para exportar reportes, confirmar y documentar.

**DEP-006: react versión 19 (muy reciente)**
React 19 fue lanzado recientemente. Algunas librerías pueden no tener compatibilidad completa con React 19 aún. Verificar que todas las dependencias son compatibles.

**DEP-007: Sin lockfile verificado en CI**
El proyecto tiene `package-lock.json` (asumido — Vite lo genera), pero no hay evidencia de que CI verifique el lockfile. Esto puede permitir que `npm install` instale versiones diferentes en cada entorno.

---

## 3. ANÁLISIS DE VULNERABILIDADES CONOCIDAS

### 3.1 Backend

Nota: No se ejecutó `safety check` ni `pip audit` directamente, pero se analiza por versiones conocidas.

| Paquete | Riesgo conocido | Mitigación |
|---------|----------------|-----------|
| python-jose | CVE-2024-33663 (algoritmos de confusión) si se usan algoritmos no seguros | Mitigado: sistema usa solo HS256 |
| passlib[bcrypt] | Sin CVEs activos en versiones >=1.7.4 | OK |
| tensorflow >=2.13 | Múltiples CVEs históricos; 2.13+ generalmente más seguros | Monitorear actualizaciones |
| fastapi | Sin CVEs críticos conocidos | OK |

**Recomendación:** Ejecutar regularmente:
```bash
pip audit   # o: safety check -r requirements.txt
```

### 3.2 Frontend

**Recomendación:** Ejecutar:
```bash
cd signbridge-web
npm audit
```

Las versiones actuales son relativamente recientes (react 19, vite 6) y deberían tener pocos CVEs activos, pero debe verificarse regularmente.

---

## 4. LICENCIAS DE DEPENDENCIAS

| Paquete | Licencia | Uso comercial permitido |
|---------|---------|------------------------|
| FastAPI | MIT | Sí |
| scikit-learn | BSD-3 | Sí |
| TensorFlow | Apache 2.0 | Sí |
| React | MIT | Sí |
| MediaPipe | Apache 2.0 | Sí |
| framer-motion | MIT | Sí |
| recharts | MIT | Sí |
| Gemini API | Google ToS | Verificar términos |
| Groq API | Groq ToS | Verificar términos |

**Conclusión de licencias:** Las dependencias de código abierto usan licencias permisivas (MIT, BSD, Apache). Para uso comercial, verificar los términos de uso de las APIs externas (Gemini, Groq, OpenRouter).

---

## 5. DEPENDENCIAS EXTERNAS EN TIEMPO DE EJECUCIÓN

| Servicio | Propósito | Requerido para | Sin él |
|---------|-----------|----------------|--------|
| jsdelivr.net CDN | MediaPipe Hands JS | Captura de cámara | Cámara no arranca |
| Gemini API | IA principal | Chat IA | Usa siguiente proveedor |
| Groq API | IA secundaria | Chat IA (fallback) | Usa siguiente proveedor |
| OpenRouter API | IA terciaria | Chat IA (fallback) | Usa modo offline |

**Riesgo: Un CDN externo para MediaPipe** — La cámara no funciona sin acceso a `cdn.jsdelivr.net`. Para un sistema de accesibilidad, esto es un riesgo real.

---

## 6. TABLA DE ACCIONES RECOMENDADAS

| ID | Acción | Urgencia | Esfuerzo |
|----|--------|---------|---------|
| DEP-001 | Separar requirements-tensorflow.txt | MEDIO | 1h |
| DEP-002 | Generar requirements.lock con pip freeze | ALTO | 30min |
| DEP-003 | Hacer slowapi dependencia explícita o eliminar fallback silencioso | BAJO | 30min |
| DEP-004 | Eliminar tsparticles o hacer lazy loading | BAJO | 1h |
| DEP-005 | Verificar uso de jspdf y eliminar si no se usa | BAJO | 30min |
| DEP-006 | Verificar compatibilidad de todas las libs con React 19 | BAJO | 2h |
| DEP-007 | Agregar npm ci en lugar de npm install en CI | MEDIO | 30min |
| DEP-008 | Ejecutar pip audit y npm audit como parte del CI | ALTO | 1h |
| DEP-009 | Selfhosting de MediaPipe para eliminar dependencia CDN | MEDIO | 4h |
