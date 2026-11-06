# Pruebas y calidad

## Comandos

```powershell
python -m compileall -q api_server.py model_manager.py predictor.py backend tests scripts
python -m pytest -q
cd signbridge-web
npm run lint
npm run build
```

Las pruebas API usan `TestClient`; `tests/conftest.py` redirige sus SQLite, logs, datasets y modelos a un directorio temporal y configura secretos de prueba. La suite incluye autenticación, JWT inválido/expirado, protección de rutas, validación de landmarks, consentimiento sin escritura, separación de firmantes entre grupos, WebSocket, ajustes, chat offline, pipeline sin fuga, integridad de artefactos y entrenamiento sintético.

No se mide cobertura porque pytest-cov no está configurado. No hay pruebas automatizadas de navegador, lector de pantalla, cámara real, duración prolongada ni evaluación de señas por firmante. La prueba sintética de entrenamiento no valida exactitud del dataset real.
