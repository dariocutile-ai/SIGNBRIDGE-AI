"""Roles de operador: viewer < operator < admin.

- viewer: solo lectura (estado, estadísticas, glosario).
- operator: además predice, captura señas y usa el asistente de IA.
- admin: además entrena, reinicia datos, borra secuencias, cambia ajustes y consulta la auditoría.

Compatibilidad: si `SIGNBRIDGE_OPERATOR_ROLES` no está definida, todos los operadores son admin
(comportamiento anterior). Si está definida, los operadores no listados son `operator`.
"""
import json

ROLES = ("viewer", "operator", "admin")
ROLE_RANK = {role: index for index, role in enumerate(ROLES)}


def load_operator_roles(raw_value: str | None, usernames) -> dict[str, str]:
    usernames = list(usernames)
    if not raw_value or not raw_value.strip():
        return {name: "admin" for name in usernames}
    try:
        configured = json.loads(raw_value)
    except json.JSONDecodeError as exc:
        raise RuntimeError("SIGNBRIDGE_OPERATOR_ROLES debe ser un objeto JSON {usuario: rol}.") from exc
    if not isinstance(configured, dict):
        raise RuntimeError("SIGNBRIDGE_OPERATOR_ROLES debe ser un objeto JSON {usuario: rol}.")
    roles = {}
    for name in usernames:
        role = configured.get(name, "operator")
        if role not in ROLE_RANK:
            raise RuntimeError(f"Rol no válido para {name!r}: use uno de {', '.join(ROLES)}.")
        roles[name] = role
    unknown = set(configured) - set(usernames)
    if unknown:
        raise RuntimeError("SIGNBRIDGE_OPERATOR_ROLES menciona operadores sin contraseña configurada.")
    return roles


def role_allows(role: str | None, minimum: str) -> bool:
    return ROLE_RANK.get(role or "", -1) >= ROLE_RANK[minimum]
