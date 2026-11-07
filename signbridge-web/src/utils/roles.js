// Roles del operador (deben coincidir con backend/security/roles.py): viewer < operator < admin.
export const ROLE_RANK = { viewer: 0, operator: 1, admin: 2 };

export const ROLE_LABELS = {
  viewer: 'Solo lectura',
  operator: 'Operador',
  admin: 'Administrador',
};

/**
 * ¿Permite `role` una acción de nivel `minimum`?
 * Con rol desconocido (aún no cargado) se permite: el servidor es quien decide y devuelve 403.
 */
export const roleAllows = (role, minimum) => {
  if (role == null) return true;
  const rank = ROLE_RANK[role];
  return rank !== undefined && rank >= ROLE_RANK[minimum];
};

export const ADMIN_ONLY_HINT = 'Requiere rol de administrador.';
