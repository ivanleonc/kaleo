import { describe, expect, it } from 'vitest';
import { buildGettingStartedSteps, greetingFor, type GettingStartedInput } from '@/utils/getting-started';
import { buildUsageRows, daysUntil } from '@/utils/plan-format';
import { describeAuditAction } from '@/utils/audit-format';

const ALL = { editCompany: true, inviteMembers: true, manageRoles: true, manageBranches: true };

const input = (patch: Partial<GettingStartedInput> = {}): GettingStartedInput => ({
  missingCompanyFields: ['NIT', 'logo'],
  membersCount: 1,
  pendingInvitations: 0,
  customRolesCount: 0,
  branchesCount: 0,
  emailVerified: false,
  can: ALL,
  ...patch,
});

describe('primeros pasos', () => {
  it('marca cada paso con datos reales', () => {
    const steps = buildGettingStartedSteps(
      input({ missingCompanyFields: [], pendingInvitations: 2, customRolesCount: 1, emailVerified: true }),
    );
    expect(Object.fromEntries(steps.map((s) => [s.key, s.done]))).toEqual({
      company: true,
      team: true,
      roles: true,
      branches: false,
      email: true,
    });
  });

  it('solo muestra a cada quien lo que puede hacer', () => {
    const steps = buildGettingStartedSteps(
      input({ can: { editCompany: false, inviteMembers: false, manageRoles: false, manageBranches: false } }),
    );
    expect(steps.map((s) => s.key)).toEqual(['email']);
  });

  it('omite pasos cuyo dato no se pudo cargar', () => {
    const steps = buildGettingStartedSteps(input({ branchesCount: null, missingCompanyFields: null }));
    expect(steps.map((s) => s.key)).toEqual(['team', 'roles', 'email']);
  });

  it('saluda según la hora', () => {
    expect(greetingFor(new Date(2026, 0, 1, 8))).toBe('Buenos días');
    expect(greetingFor(new Date(2026, 0, 1, 15))).toBe('Buenas tardes');
    expect(greetingFor(new Date(2026, 0, 1, 22))).toBe('Buenas noches');
  });
});

describe('uso del plan y auditoría', () => {
  it('ordena el uso del más cercano al límite y aplica overrides', () => {
    const rows = buildUsageRows(
      {
        limits: [
          { moduleCode: 'a', featureCode: 'create', limitValue: 100, period: 'month', isHard: true },
          { moduleCode: 'b', featureCode: 'seats', limitValue: 10, period: 'none', isHard: true },
        ],
        overrides: [{ moduleCode: 'a', featureCode: 'create', limitValue: 50, period: 'month', isHard: true }],
        usage: [
          { moduleCode: 'a', featureCode: 'create', periodStart: '', used: 45 },
          { moduleCode: 'b', featureCode: 'seats', periodStart: '', used: 2 },
        ],
      },
      (code) => code.toUpperCase(),
    );
    expect(rows.map((r) => [r.module, r.valueText, r.state])).toEqual([
      ['A', '45 de 50', 'warn'],
      ['B', '2 de 10', 'ok'],
    ]);
  });

  it('cuenta días restantes y describe acciones', () => {
    const now = new Date('2026-12-15T12:00:00Z');
    expect(daysUntil('2026-12-18T12:00:00Z', now)).toBe(3);
    expect(daysUntil('2026-12-01T00:00:00Z', now)).toBe(0);
    expect(daysUntil(null, now)).toBeNull();
    expect(describeAuditAction('POST /api/roles')).toBe('Rol creado');
    expect(describeAuditAction('DELETE /api/companies/branches/1')).toBe('Sede eliminada');
  });
});
