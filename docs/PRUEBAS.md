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

## Pruebas de extremo a extremo (Playwright)

`cd signbridge-web && npm run e2e` (primera vez: `npx playwright install chromium`).

- Levantan su **propio backend** (`scripts/e2e_backend.py`: datos temporales, puerto 8091, dos operadores de prueba) y su propio servidor de desarrollo (puerto 5175); no tocan tu base de datos ni tus servidores habituales.
- Cubren: acceso (correcto, incorrecto y contraseña visible), tema, roles (lector sin acciones de administración, auditoría solo para admin, rechazo 403 en el servidor), dashboard (Escape, widgets persistentes), tutorial con teclado y el **estudio de señas completo** (grabar con fotogramas sintéticos, consentimiento, guardar, validar).
- **Accesibilidad automatizada** (axe) en acceso, consola, 3 modos, Estadísticas, Ajustes, Glosario y Perfil, en tema oscuro y claro, en escritorio y móvil.
- En CI corren en un trabajo aparte y suben el informe si algo falla.
- Calidad Python: `python -m ruff check .` (configuración en `pyproject.toml`) y `pip-audit` informativo.
