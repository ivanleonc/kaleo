/**
 * Textos legibles para planes, límites y suscripciones. Lo usan el catálogo
 * de planes, la pantalla de módulos de la empresa y Ajustes → Plan y uso.
 */
import type { BillingPeriod, LimitKind, PlanLimitInput, PlanRecord } from '@saas/shared';
import type { BadgeVariant } from '@/types/ui';

export type SubscriptionStatus = 'trialing' | 'active' | 'past_due' | 'canceled' | 'expired';

export const SUBSCRIPTION_STATUS: Record<SubscriptionStatus, { label: string; variant: BadgeVariant }> = {
  active: { label: 'Activo', variant: 'success' },
  trialing: { label: 'En prueba', variant: 'info' },
  past_due: { label: 'Pago pendiente', variant: 'warning' },
  canceled: { label: 'Cancelado', variant: 'danger' },
  expired: { label: 'Vencido', variant: 'danger' },
};

export function subscriptionStatus(status: string | null | undefined): {
  label: string;
  variant: BadgeVariant;
} {
  return SUBSCRIPTION_STATUS[status as SubscriptionStatus] ?? { label: status || '—', variant: 'neutral' };
}

/** Qué se limita. Los códigos son los `featureCode` de `plan_limits`. */
export const FEATURE_LABELS: Record<string, string> = {
  create: 'Registros creados',
  seats: 'Usuarios',
  users: 'Usuarios',
  members: 'Miembros',
  projects: 'Proyectos',
  documents: 'Documentos',
  storage_mb: 'Almacenamiento (MB)',
  messages: 'Mensajes',
  ai_messages: 'Mensajes de IA',
  branches: 'Sedes',
  max_active: 'Activos a la vez',
};

export function featureLabel(code: string): string {
  if (FEATURE_LABELS[code]) return FEATURE_LABELS[code];
  const text = code.replace(/[._]/g, ' ').trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : 'Sin nombre';
}

/**
 * Cómo se cuenta un límite. Une `period` y `limitKind` en una sola elección,
 * que es como se piensa: "por mes", "en total" o "a la vez".
 */
export type LimitCounting = 'month' | 'year' | 'total' | 'concurrent';

export const LIMIT_COUNTING_OPTIONS: { value: LimitCounting; label: string; hint: string }[] = [
  { value: 'month', label: 'Por mes', hint: 'El contador vuelve a cero cada mes.' },
  { value: 'year', label: 'Por año', hint: 'El contador vuelve a cero cada año.' },
  { value: 'total', label: 'En total', hint: 'Se acumula y nunca se reinicia.' },
  {
    value: 'concurrent',
    label: 'A la vez',
    hint: 'Cuenta lo que existe ahora (ej. usuarios activos); baja si se eliminan.',
  },
];

export function limitCounting(limit: { period: BillingPeriod; limitKind?: LimitKind }): LimitCounting {
  if (limit.limitKind === 'gauge') return 'concurrent';
  if (limit.period === 'month') return 'month';
  if (limit.period === 'year') return 'year';
  return 'total';
}

export function countingToLimit(counting: LimitCounting): { period: BillingPeriod; limitKind: LimitKind } {
  switch (counting) {
    case 'month':
      return { period: 'month', limitKind: 'usage' };
    case 'year':
      return { period: 'year', limitKind: 'usage' };
    case 'concurrent':
      return { period: 'none', limitKind: 'gauge' };
    default:
      return { period: 'none', limitKind: 'usage' };
  }
}

const COUNTING_SUFFIX: Record<LimitCounting, string> = {
  month: 'por mes',
  year: 'por año',
  total: 'en total',
  concurrent: 'a la vez',
};

/** "Analítica · Registros creados: hasta 50 por mes (bloquea al llegar)". */
export function describeLimit(
  limit: PlanLimitInput,
  moduleName: string,
  options: { withEnforcement?: boolean } = {},
): string {
  const feature = featureLabel(limit.featureCode);
  const amount =
    limit.limitValue === null
      ? 'ilimitado'
      : `hasta ${limit.limitValue.toLocaleString('es-CO')} ${COUNTING_SUFFIX[limitCounting(limit)]}`;
  const enforcement =
    options.withEnforcement && limit.limitValue !== null
      ? limit.isHard
        ? ' (bloquea al llegar)'
        : ' (solo avisa)'
      : '';
  return `${moduleName} · ${feature}: ${amount}${enforcement}`;
}

/** "Gratis", "$ 150.000 / mes" o "US$ 99 / año". */
export function formatPlanPrice(plan: Pick<PlanRecord, 'price' | 'currencyCode' | 'billingInterval'>): string {
  if (!plan.price) return 'Gratis';
  let amount: string;
  try {
    amount = new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: plan.currencyCode || 'COP',
      maximumFractionDigits: plan.price % 1 === 0 ? 0 : 2,
    }).format(plan.price);
  } catch {
    amount = `${plan.price} ${plan.currencyCode}`;
  }
  return `${amount} / ${plan.billingInterval === 'year' ? 'año' : 'mes'}`;
}

export function trialText(days: number): string {
  if (!days) return 'Sin periodo de prueba';
  return days === 1 ? '1 día de prueba' : `${days} días de prueba`;
}

/** Formato que exige el backend para `plans.code`. */
export const PLAN_CODE_PATTERN = /^[a-z][a-z0-9_]*$/;

/** Código a partir del nombre: "Energía Pro 2" → "energia_pro_2". */
export function planCodeFromName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^[^a-z]+|_+$/g, '')
    .slice(0, 50);
}
