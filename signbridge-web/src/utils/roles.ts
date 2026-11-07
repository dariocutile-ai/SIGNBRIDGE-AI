// Roles del operador (deben coincidir con backend/security/roles.py): viewer < operator < admin.
export type Role = 'viewer' | 'operator' | 'admin';

export const ROLE_RANK: Record<Role, number> = { viewer: 0, operator: 1, admin: 2 };

export const ROLE_LABELS: Record<Role, string> = {
  viewer: 'Solo lectura',
  operator: 'Operador',
  admin: 'Administrador',
};

/**
 * ¿Permite `role` una acción de nivel `minimum`?
 * Con rol desconocido (aún no cargado) se permite: el servidor es quien decide y devuelve 403.
 */
export const roleAllows = (role: string | null | undefined, minimum: Role): boolean => {
  if (role == null) return true;
  const rank = (ROLE_RANK as Record<string, number | undefined>)[role];
  return rank !== undefined && rank >= ROLE_RANK[minimum];
};

export const ADMIN_ONLY_HINT = 'Requiere rol de administrador.';
