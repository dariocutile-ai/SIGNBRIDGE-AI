"""Create a bcrypt operator hash for SignBridge AI."""

import argparse
import getpass
import json
import os
import sys
from pathlib import Path

from passlib.context import CryptContext


ENV_KEY = "SIGNBRIDGE_OPERATOR_HASHES"
PASSWORD_CONTEXT = CryptContext(schemes=["bcrypt"], deprecated="auto")


def _read_existing_hashes(env_path: Path) -> tuple[str, list[str], bool, str]:
    """Return the existing setting, lines, and whether the file had a final newline."""
    if not env_path.is_file():
        raise OSError("No existe el archivo .env en el directorio actual.")

    with env_path.open("r", encoding="utf-8-sig", newline="") as env_file:
        content = env_file.read()
    had_final_newline = content.endswith(("\n", "\r"))
    newline = "\r\n" if "\r\n" in content else "\n"
    lines = content.splitlines()
    existing_value = ""

    for line in lines:
        key, separator, raw_value = line.partition("=")
        if separator and key.strip() == ENV_KEY:
            value = raw_value.strip()
            if value.startswith("'") and value.endswith("'"):
                value = value[1:-1].replace("\\'", "'")
            elif value.startswith('"') and value.endswith('"'):
                try:
                    decoded = json.loads(value)
                except json.JSONDecodeError as exc:
                    raise ValueError("La configuración de operadores en .env no es válida.") from exc
                if not isinstance(decoded, str):
                    raise ValueError("La configuración de operadores en .env no es válida.")
                value = decoded
            existing_value = value
            break

    return existing_value, lines, had_final_newline, newline


def write_operator_hash(env_path: Path, username: str, password_hash: str) -> None:
    """Add or update one operator while preserving other .env settings and accounts."""
    existing_value, lines, had_final_newline, newline = _read_existing_hashes(env_path)
    hashes: dict[str, str] = {}
    if existing_value:
        try:
            parsed = json.loads(existing_value)
        except json.JSONDecodeError as exc:
            raise ValueError("La configuración de operadores en .env no es JSON válido.") from exc
        if not isinstance(parsed, dict) or not all(
            isinstance(name, str) and isinstance(value, str)
            for name, value in parsed.items()
        ):
            raise ValueError("La configuración de operadores en .env debe ser un objeto JSON.")
        hashes.update(parsed)

    hashes[username] = password_hash
    json_value = json.dumps(hashes, separators=(",", ":"), ensure_ascii=False)
    # JSON-quote the value so dotenv parsers handle quotes in usernames safely.
    replacement = f"{ENV_KEY}={json.dumps(json_value, ensure_ascii=False)}"

    output_lines: list[str] = []
    setting_written = False
    for line in lines:
        key, separator, _ = line.partition("=")
        if separator and key.strip() == ENV_KEY:
            if not setting_written:
                output_lines.append(replacement)
                setting_written = True
            continue
        output_lines.append(line)

    if not setting_written:
        if output_lines and output_lines[-1] != "":
            output_lines.append("")
        output_lines.append(replacement)

    content = newline.join(output_lines)
    if had_final_newline or not content:
        content += newline

    temp_path = env_path.with_name(env_path.name + ".tmp")
    try:
        with temp_path.open("w", encoding="utf-8", newline="") as env_file:
            env_file.write(content)
        os.replace(temp_path, env_path)
    finally:
        if temp_path.exists():
            temp_path.unlink()


def main() -> int:
    parser = argparse.ArgumentParser(description="Configura una contraseña de operador de SignBridge AI.")
    parser.add_argument(
        "--write-env",
        action="store_true",
        help="guarda el hash en .env sin mostrarlo ni copiarlo manualmente",
    )
    args = parser.parse_args()

    username = input("Nombre del operador: ").strip()
    if not username or len(username) > 64:
        print("El nombre debe tener entre 1 y 64 caracteres.", file=sys.stderr)
        return 2

    password = getpass.getpass("Contraseña nueva (mínimo 12 caracteres): ")
    confirmation = getpass.getpass("Repite la contraseña: ")
    if password != confirmation or len(password) < 12 or len(password.encode("utf-8")) > 72:
        print("Las contraseñas no coinciden o no cumplen la longitud permitida.", file=sys.stderr)
        return 2

    password_hash = PASSWORD_CONTEXT.hash(password)
    if args.write_env:
        try:
            write_operator_hash(Path(".env"), username, password_hash)
        except (OSError, ValueError) as exc:
            print(str(exc), file=sys.stderr)
            return 1
        print("Contraseña guardada en .env. Reinicia el backend antes de iniciar sesión.")
    else:
        encoded = json.dumps({username: password_hash}, separators=(",", ":"), ensure_ascii=False)
        print(f"SIGNBRIDGE_OPERATOR_HASHES='{encoded}'")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
