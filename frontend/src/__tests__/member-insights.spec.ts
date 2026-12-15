import { describe, expect, it } from 'vitest';
import { effectiveLimit, invitationExpiry, seatUsage } from '@/utils/member-insights';

describe('member insights', () => {
  it('usa el override de la empresa antes que el límite del plan', () => {
    const limit = (value: number | null) => ({
      moduleCode: 'core.users', featureCode: 'max_active', limitValue: value, period: 'none', isHard: true,
    });
    expect(effectiveLimit({ limits: [limit(5)] as any, overrides: [] }, 'core.users', 'max_active')).toBe(5);
    expect(
      effectiveLimit({ limits: [limit(5)] as any, overrides: [limit(20)] as any }, 'core.users', 'max_active'),
    ).toBe(20);
    expect(effectiveLimit({ limits: [limit(null)] as any, overrides: [] }, 'core.users', 'max_active')).toBeNull();
    expect(effectiveLimit({ limits: [], overrides: [] }, 'core.users', 'max_active')).toBeUndefined();
  });

  it('cuenta invitaciones pendientes como cupos usados', () => {
    expect(seatUsage(3, 1, 10)).toMatchObject({ used: 4, available: 6, state: 'ok', percent: 40 });
    expect(seatUsage(7, 1, 10)?.state).toBe('warn');
    expect(seatUsage(9, 2, 10)).toMatchObject({ state: 'full', available: 0, percent: 100 });
    expect(seatUsage(3, 0, null)).toBeNull();
    expect(seatUsage(3, 0, undefined)).toBeNull();
  });

  it('describe el vencimiento de una invitación', () => {
    const now = new Date('2026-12-15T12:00:00Z');
    expect(invitationExpiry('2026-12-20T13:00:00Z', now)).toEqual({
      expired: false, soon: false, text: 'Vence en 5 días',
    });
    expect(invitationExpiry('2026-12-15T20:00:00Z', now)).toMatchObject({ soon: true, text: 'Vence hoy' });
    expect(invitationExpiry('2026-12-13T11:00:00Z', now)).toMatchObject({
      expired: true, text: 'Venció hace 2 días',
    });
  });
});
