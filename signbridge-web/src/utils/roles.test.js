import { describe, expect, it } from 'vitest';
import { roleAllows } from './roles';

describe('roleAllows', () => {
  it('respeta la jerarquía viewer < operator < admin', () => {
    expect(roleAllows('admin', 'admin')).toBe(true);
    expect(roleAllows('admin', 'operator')).toBe(true);
    expect(roleAllows('operator', 'admin')).toBe(false);
    expect(roleAllows('viewer', 'operator')).toBe(false);
    expect(roleAllows('viewer', 'viewer')).toBe(true);
  });

  it('con rol desconocido o aún sin cargar no bloquea (decide el servidor)', () => {
    expect(roleAllows(null, 'admin')).toBe(true);
    expect(roleAllows(undefined, 'admin')).toBe(true);
  });

  it('un rol inesperado se trata como sin permisos', () => {
    expect(roleAllows('superuser', 'viewer')).toBe(false);
  });
});
