import type { EntitlementsSnapshot } from '@saas/shared';
import type { UsageState } from './plan-format';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Límite efectivo de una funcionalidad (el override de la empresa gana al
 * del plan). `undefined` = el plan no define límite; `null` = ilimitado.
 */
export function effectiveLimit(
  snapshot: Pick<EntitlementsSnapshot, 'limits' | 'overrides'> | null | undefined,
  moduleCode: string,
  featureCode: string,
): number | null | undefined {
  if (!snapshot) return undefined;
  const match = (l: { moduleCode: string; featureCode: string }) =>
    l.moduleCode === moduleCode && l.featureCode === featureCode;
  const limit = snapshot.overrides.find(match) ?? snapshot.limits.find(match);
  return limit ? limit.limitValue : undefined;
}

export interface SeatUsage {
  used: number;
  max: number;
  percent: number;
  state: UsageState;
  available: number;
}

/**
 * Cupos de usuarios del plan. Igual que el backend al invitar, las
 * invitaciones pendientes reservan un cupo.
 */
export function seatUsage(
  activeMembers: number,
  pendingInvitations: number,
  max: number | null | undefined,
): SeatUsage | null {
  if (max === null || max === undefined) return null;
  const used = activeMembers + pendingInvitations;
  const percent = max === 0 ? 100 : Math.min(100, Math.round((used / max) * 100));
  return {
    used,
    max,
    percent,
    state: used >= max ? 'full' : percent >= 80 ? 'warn' : 'ok',
    available: Math.max(0, max - used),
  };
}

export interface InvitationExpiry {
  expired: boolean;
  /** Vence en menos de 2 días. */
  soon: boolean;
  text: string;
}

/** "Vence en 5 días", "Vence hoy", "Venció hace 2 días". */
export function invitationExpiry(expiresAt: string, now: Date = new Date()): InvitationExpiry {
  const diff = new Date(expiresAt).getTime() - now.getTime();
  if (Number.isNaN(diff)) return { expired: false, soon: false, text: '' };
  if (diff <= 0) {
    const days = Math.floor(-diff / DAY_MS);
    return {
      expired: true,
      soon: false,
      text: days === 0 ? 'Venció hoy' : `Venció hace ${days} ${days === 1 ? 'día' : 'días'}`,
    };
  }
  const days = Math.floor(diff / DAY_MS);
  return {
    expired: false,
    soon: diff < 2 * DAY_MS,
    text: days === 0 ? 'Vence hoy' : `Vence en ${days} ${days === 1 ? 'día' : 'días'}`,
  };
}
