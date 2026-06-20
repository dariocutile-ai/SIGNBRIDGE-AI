#!/usr/bin/env bash
set -e

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WEB_DIR="$ROOT_DIR/signbridge-web"
BACKEND_FILE="api_server.py"
APP_URL="http://127.0.0.1:5173/app"

cd "$ROOT_DIR"

if ! command -v python3 >/dev/null 2>&1; then
  echo "Instala Python desde https://python.org"
  read -r -p "Presiona Enter para salir..."
  exit 1
fi

if ! command -v node >/dev/null 2>&1; then
  echo "Instala Node desde https://nodejs.org"
  read -r -p "Presiona Enter para salir..."
  exit 1
fi

if [ ! -f "$ROOT_DIR/venv/bin/activate" ]; then
  echo "Creando entorno virtual..."
  python3 -m venv "$ROOT_DIR/venv"
fi

source "$ROOT_DIR/venv/bin/activate"

echo "Instalando dependencias Python..."
pip install -r "$ROOT_DIR/requirements.txt"

if [ ! -d "$WEB_DIR/node_modules" ]; then
  echo "Instalando dependencias Node..."
  (cd "$WEB_DIR" && npm install)
fi

echo "Arrancando servidor Python..."
python3 "$ROOT_DIR/$BACKEND_FILE" &
API_PID=$!

sleep 3

echo "Arrancando frontend..."
(cd "$WEB_DIR" && npm run dev -- --host 127.0.0.1 --port 5173) &
WEB_PID=$!

sleep 3

echo "Abriendo navegador en $APP_URL..."
case "$(uname -s)" in
  Darwin*)
    open "$APP_URL"
    ;;
  Linux*)
    if command -v xdg-open >/dev/null 2>&1; then
      xdg-open "$APP_URL"
    else
      echo "Abre manualmente: $APP_URL"
    fi
    ;;
  *)
    echo "Abre manualmente: $APP_URL"
    ;;
esac

echo "SignBridge AI esta ejecutandose."
echo "Backend PID: $API_PID"
echo "Frontend PID: $WEB_PID"
wait
