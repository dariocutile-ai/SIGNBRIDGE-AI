@echo off
cd /d "%~dp0"
echo ===================================================
echo   Iniciando SignBridge AI v2.1
echo ===================================================

echo [1/3] Levantando backend FastAPI (puerto 8080)...
start "SignBridge Backend" cmd /k "python api_server.py"

ping -n 3 127.0.0.1 >nul

echo [2/3] Levantando frontend Vite (puerto 5173)...
start "SignBridge Frontend" cmd /k "cd /d signbridge-web && npm run dev -- --host 127.0.0.1 --port 5173"

ping -n 3 127.0.0.1 >nul

echo [3/3] Abriendo interfaz en el navegador...
start "" "http://127.0.0.1:5173/app"

echo.
echo SignBridge AI se esta ejecutando.
echo - Backend:  http://127.0.0.1:8080
echo - Frontend: http://127.0.0.1:5173/app
echo.
