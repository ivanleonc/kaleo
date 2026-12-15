/**
 * Borrador editable de los límites de un plan y su conversión al formato de
 * la API. Separado del componente para poder probarlo sin montarlo.
 */
import type { PlanLimitInput } from '@saas/shared';
import { countingToLimit, limitCounting, type LimitCounting } from '@/utils/plan-format';

export interface LimitDraft {
  key: string;
  moduleCode: string;
  featureCode: string;
  /** El usuario eligió "Otro" y escribe el código a mano. */
  customFeature: boolean;
  counting: LimitCounting;
  /** Texto del input; puede llegar como número desde un input numérico. */
  value: string | number;
  unlimited: boolean;
  isHard: boolean;
}

export interface LimitDraftErrors {
  moduleCode?: string;
  featureCode?: string;
  value?: string;
  duplicate?: string;
}

export function toDrafts(limits: PlanLimitInput[]): LimitDraft[] {
  return limits.map((limit, index) => ({
    key: `${limit.moduleCode}:${limit.featureCode}:${index}`,
    moduleCode: limit.moduleCode,
    featureCode: limit.featureCode,
    customFeature: false,
    counting: limitCounting(limit),
    value: limit.limitValue === null ? '' : String(limit.limitValue),
    unlimited: limit.limitValue === null,
    isHard: limit.isHard,
  }));
}

export function toLimitInputs(drafts: LimitDraft[]): PlanLimitInput[] {
  return drafts.map((draft) => ({
    moduleCode: draft.moduleCode,
    featureCode: draft.featureCode.trim(),
    limitValue: draft.unlimited ? null : Number(draft.value),
    isHard: draft.isHard,
    ...countingToLimit(draft.counting),
  }));
}

/** Errores por fila; un arreglo sin entradas con contenido = válido. */
export function validateDrafts(
  drafts: LimitDraft[],
  allowedModules?: Set<string>,
): LimitDraftErrors[] {
  const seen = new Map<string, number>();
  return drafts.map((draft, index) => {
    const errors: LimitDraftErrors = {};
    if (allowedModules && !allowedModules.has(draft.moduleCode)) {
      errors.moduleCode = 'Este módulo ya no está en el plan: agrégalo o quita el límite';
    }
    const feature = draft.featureCode.trim();
    if (!feature) errors.featureCode = 'Indica qué se limita';
    else if (!/^[a-z][a-z0-9_.]*$/.test(feature)) {
      errors.featureCode = 'Solo minúsculas, números, punto y guion bajo';
    }

    if (!draft.unlimited) {
      const raw = String(draft.value ?? '').trim();
      const value = Number(raw);
      if (raw === '' || !Number.isInteger(value) || value < 0) {
        errors.value = 'Escribe un número entero (0 o más) o marca Ilimitado';
      }
    }

    const key = `${draft.moduleCode}:${feature}`;
    if (feature && seen.has(key)) {
      errors.duplicate = `Repite el límite de la fila ${seen.get(key)! + 1}: deja solo uno.`;
    } else {
      seen.set(key, index);
    }
    return errors;
  });
}

export function hasErrors(errors: LimitDraftErrors[]): boolean {
  return errors.some((row) => Object.keys(row).length > 0);
}
