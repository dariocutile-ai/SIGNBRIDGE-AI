@echo off
setlocal

set "ROOT_DIR=%~dp0"
set "WEB_DIR=%ROOT_DIR%signbridge-web"
set "BACKEND_FILE=api_server.py"
set "APP_URL=http://127.0.0.1:5173/app"

cd /d "%ROOT_DIR%"

where python >nul 2>nul
if errorlevel 1 (
    echo Instala Python desde https://python.org
    pause
    exit /b 1
)

where node >nul 2>nul
if errorlevel 1 (
    echo Instala Node desde https://nodejs.org
    pause
    exit /b 1
)

if not exist "venv\Scripts\activate.bat" (
    echo Creando entorno virtual...
    python -m venv venv
    if errorlevel 1 (
        echo No se pudo crear el entorno virtual.
        pause
        exit /b 1
    )
)

call "venv\Scripts\activate.bat"
if errorlevel 1 (
    echo No se pudo activar el entorno virtual.
    pause
    exit /b 1
)

echo Instalando dependencias Python...
pip install -r requirements.txt
if errorlevel 1 (
    echo No se pudieron instalar las dependencias Python.
    pause
    exit /b 1
)

if not exist "%WEB_DIR%\node_modules" (
    echo Instalando dependencias Node...
    pushd "%WEB_DIR%"
    npm install
    if errorlevel 1 (
        popd
        echo No se pudieron instalar las dependencias Node.
        pause
        exit /b 1
    )
    popd
)

echo Arrancando servidor Python...
start "SignBridge API" /B python "%BACKEND_FILE%"

timeout /t 3 /nobreak >nul

echo Arrancando frontend...
start "SignBridge Web" cmd /k "cd /d ""%WEB_DIR%"" && npm run dev -- --host 127.0.0.1 --port 5173"

timeout /t 3 /nobreak >nul

echo Abriendo navegador en %APP_URL%...
start "" "%APP_URL%"

echo SignBridge AI se esta iniciando.
endlocal
