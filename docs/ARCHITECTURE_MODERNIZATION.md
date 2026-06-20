# SignBridge Modernization Plan

## Estado implementado en esta iteracion

La migracion se hizo de forma compatible: `api_server.py` sigue siendo el entrypoint para FastAPI, Tauri y PyInstaller, pero ahora delega funciones IA a modulos nuevos bajo `backend/`.

| Prioridad | Impacto | Dificultad | Beneficio | Archivo/ruta | Explicacion tecnica |
| --- | --- | --- | --- | --- | --- |
| P0 | Alto | Media | IA multimodelo segura | `backend/ai/ai_router.py` | Selecciona proveedor, aplica fallback `Gemini -> Groq -> OpenRouter -> offline`, cachea respuestas y registra memoria. |
| P0 | Alto | Media | No exponer claves | `backend/ai/*_service.py` | Las claves se leen desde variables de entorno backend. React nunca recibe API keys. |
| P0 | Alto | Media | Rendimiento tiempo real | `backend/ai/context_manager.py` | Buffer de senas para activar IA por frase/pausa, no por frame. |
| P1 | Medio | Baja | Persistencia local | `backend/ai/memory_manager.py`, `backend/database/sqlite_store.py` | SQLite guarda memoria conversacional, ajustes operativos y metricas. |
| P1 | Medio | Baja | Observabilidad | `backend/utils/logging_config.py` | Logs rotativos separados: IA, errores, rendimiento y WebSockets. |
| P1 | Alto | Media | Chat IA real | `api_server.py`, `signbridge-web/src/components/ChatPanel.jsx` | Nuevos endpoints `/api/ai/chat`, `/api/ai/sign-phrase`, `/api/ws/ai`; el chat consume IA con fallback offline. |
| P1 | Medio | Baja | Configuracion profesional | `signbridge-web/src/components/SettingsPanel.jsx` | Selector de proveedor IA, modelo personalizado, modo offline y voz. |
| P2 | Medio | Baja | Metricas de sistema | `signbridge-web/src/components/DashboardPanel.jsx` | Muestra disponibilidad de proveedores IA junto a metricas existentes. |
| P2 | Medio | Baja | IA educativa | `signbridge-web/src/components/DictionaryPanel.jsx` | El glosario puede pedir explicaciones educativas por sena. |
| P0 | Alto | Media | Refactor progresivo backend | `backend/config/`, `backend/services/`, `backend/api/routes/` | Se agrego configuracion central, servicios de settings/metricas/IA y rutas modulares sin romper `api_server.py`. |
| P0 | Alto | Baja | Persistencia SQLite ampliada | `backend/database/sqlite_store.py` | Se agregaron tablas para settings, sesiones, detecciones, conversaciones y metricas. |
| P1 | Alto | Media | WebSockets de metricas | `backend/api/routes/system_routes.py`, `signbridge-web/src/hooks/useMetricsSocket.js` | El frontend puede recibir snapshot de sistema, modelo, actividad e IA por `/api/ws/metrics`. |
| P1 | Alto | Media | Estado global frontend | `signbridge-web/src/store/` | Zustand guarda settings, estado API, modelo, telemetria, metricas y chat con persistencia local parcial. |
| P1 | Medio | Media | Code splitting | `signbridge-web/src/App.jsx` | Dashboard, diccionario, perfil y ajustes se cargan bajo demanda con `lazy()` y `Suspense`. |
| P1 | Medio | Baja | Tests backend | `tests/test_backend_contracts.py` | Contratos de settings, router IA offline y snapshot de metricas cubiertos con `unittest`. |

## Estructura objetivo progresiva

```txt
signbridge/
├── backend/
│   ├── ai/
│   ├── database/
│   ├── realtime/
│   └── utils/
├── signbridge-web/
│   ├── src/
│   └── src-tauri/
├── docs/
├── assets/
├── logs/
└── models_history/
```

## Siguiente fase recomendada

1. Crear `backend/api/` y mover rutas por dominio: `auth`, `prediction`, `training`, `ai`, `metrics`.
2. Mantener `api_server.py` como wrapper que importe `create_app()` para no romper Tauri.
3. Mover modelos `.pkl`, CSV y assets a `data/` mediante variables `SIGNBRIDGE_*`.
4. Agregar pruebas de contrato para `/api/predict`, `/api/ai/chat`, `/api/ws/predict` y `/api/ws/ai`.
5. Preparar adaptador ONNX sin reemplazar `modelo.pkl` hasta validar equivalencia.
