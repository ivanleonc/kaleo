import { describe, expect, it } from 'vitest';
import type { ModuleManifest } from '@saas/shared';
import {
  countingToLimit,
  describeLimit,
  formatPlanPrice,
  limitCounting,
  PLAN_CODE_PATTERN,
  planCodeFromName,
} from '@/utils/plan-format';
import { cascadeOf, toggleModuleSelection } from '@/utils/module-dependencies';
import {
  toDrafts,
  toLimitInputs,
  validateDrafts,
  type LimitDraft,
} from '@/components/features/plans/plan-limits';

describe('plan-format', () => {
  it('describe precios y límites en palabras', () => {
    expect(formatPlanPrice({ price: 0, currencyCode: 'COP', billingInterval: 'month' })).toBe('Gratis');
    expect(formatPlanPrice({ price: 150000, currencyCode: 'COP', billingInterval: 'year' })).toMatch(
      /150\.000 \/ año$/,
    );

    expect(
      describeLimit(
        { moduleCode: 'energy.analytics', featureCode: 'create', limitValue: 50, period: 'month', isHard: true, limitKind: 'usage' },
        'Analítica',
        { withEnforcement: true },
      ),
    ).toBe('Analítica · Registros creados: hasta 50 por mes (bloquea al llegar)');

    expect(
      describeLimit(
        { moduleCode: 'core.users', featureCode: 'seats', limitValue: null, period: 'none', isHard: true },
        'Usuarios',
      ),
    ).toBe('Usuarios · Usuarios: ilimitado');
  });

  it('une periodo y tipo en una sola forma de contar', () => {
    expect(limitCounting({ period: 'none', limitKind: 'gauge' })).toBe('concurrent');
    expect(limitCounting({ period: 'none', limitKind: 'usage' })).toBe('total');
    expect(countingToLimit('month')).toEqual({ period: 'month', limitKind: 'usage' });
    expect(countingToLimit('concurrent')).toEqual({ period: 'none', limitKind: 'gauge' });
  });

  it('genera códigos válidos para el backend', () => {
    expect(planCodeFromName('Energía Pro 2')).toBe('energia_pro_2');
    expect(planCodeFromName('2024 Plan')).toBe('plan');
    expect(PLAN_CODE_PATTERN.test(planCodeFromName('Ñandú & Cía.'))).toBe(true);
  });
});

describe('module-dependencies', () => {
  const m = (code: string, dependsOn: string[] = [], isCore = false) =>
    ({ code, name: code, dependsOn, isCore }) as unknown as ModuleManifest;
  const catalog = [m('core.users', [], true), m('a'), m('b', ['a']), m('c', ['b'])];

  it('al marcar agrega dependencias; al desmarcar quita dependientes', () => {
    expect(toggleModuleSelection(catalog, [], 'c', true).sort()).toEqual(['a', 'b', 'c']);
    expect(toggleModuleSelection(catalog, ['a', 'b', 'c'], 'a', false)).toEqual([]);
    expect(cascadeOf(catalog, [], 'c', true).sort()).toEqual(['a', 'b']);
    expect(cascadeOf(catalog, ['a', 'b', 'c'], 'b', false)).toEqual(['c']);
  });
});

describe('plan-limits', () => {
  const draft = (patch: Partial<LimitDraft> = {}): LimitDraft => ({
    key: 'k',
    moduleCode: 'energy.analytics',
    featureCode: 'create',
    customFeature: false,
    counting: 'month',
    value: '50',
    unlimited: false,
    isHard: true,
    ...patch,
  });

  it('convierte ida y vuelta sin perder datos', () => {
    const limits = [
      { moduleCode: 'energy.analytics', featureCode: 'create', limitValue: 50, period: 'month' as const, isHard: true, limitKind: 'usage' as const },
      { moduleCode: 'core.users', featureCode: 'seats', limitValue: null, period: 'none' as const, isHard: false, limitKind: 'gauge' as const },
    ];
    expect(toLimitInputs(toDrafts(limits))).toEqual(limits);
  });

  it('valida cantidades, duplicados y módulos fuera del plan', () => {
    const errors = validateDrafts(
      [draft(), draft({ value: '-1' }), draft({ moduleCode: 'construction.projects' }), draft({ unlimited: true, featureCode: '' })],
      new Set(['energy.analytics']),
    );
    expect(errors[0]).toEqual({});
    expect(errors[1]!.value).toBeDefined();
    expect(errors[1]!.duplicate).toContain('fila 1');
    expect(errors[2]!.moduleCode).toBeDefined();
    expect(errors[3]!.featureCode).toBeDefined();
  });
});
