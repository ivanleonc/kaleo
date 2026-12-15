import { describe, expect, it } from 'vitest';
import {
  auditCategory,
  auditChanges,
  auditDayLabel,
  auditSentence,
  describeAuditEvent,
  groupAuditByDay,
} from '@/utils/audit-describe';
import type { AuditLog } from '@/types/audit';

const log = (patch: Partial<AuditLog>): AuditLog => ({
  id: 'l-1',
  action: 'GET /api/roles',
  entity_type: 'Role',
  entity_id: 'e-1',
  created_at: '2026-12-15T15:00:00Z',
  user_id: 'u-1',
  user_name: 'Ana',
  ...patch,
});

describe('frases de auditoría', () => {
  it('describe cambios del equipo según lo que cambió', () => {
    const deactivate = log({
      action: 'PATCH /api/companies/users/:id',
      old_values: { name: 'Pedro', status: 'active' },
      new_values: { name: 'Pedro', status: 'inactive' },
    });
    expect(auditSentence(deactivate)).toBe('Ana desactivó a Pedro');

    const roles = log({
      action: 'PATCH /api/companies/users/:id',
      old_values: { name: 'Pedro', roleIds: ['r-1'] },
      new_values: { name: 'Pedro', roleIds: ['r-2'] },
    });
    expect(auditSentence(roles)).toBe('Ana cambió los roles de Pedro');

    expect(auditSentence(log({ action: 'POST /api/companies/users/invitations', new_values: { email: 'x@acme.co' } })))
      .toBe('Ana invitó a x@acme.co');
    expect(auditSentence(log({ action: 'POST /api/companies/users/invitations/:id/resend' })))
      .toBe('Ana reenvió la invitación a un miembro');
  });

  it('describe roles, sedes, empresa y módulos de negocio', () => {
    expect(auditSentence(log({ action: 'POST /api/roles', new_values: { name: 'Analista' } }))).toBe('Ana creó el rol Analista');
    expect(auditSentence(log({ action: 'DELETE /api/companies/branches/:id', old_values: { name: 'Norte' } })))
      .toBe('Ana eliminó la sede Norte');
    expect(auditSentence(log({ action: 'PUT /api/companies/:id', new_values: { name: 'Acme' } })))
      .toBe('Ana actualizó los datos de la empresa');
    expect(auditSentence(log({ action: 'POST /api/projects/:id/shares' }))).toBe('Ana creó un enlace compartido');
    expect(auditCategory(log({ action: 'POST /api/companies/analyses' }))).toBe('modules');
  });

  it('describe acciones de cuenta sin objeto y respeta la categoría del backend', () => {
    expect(auditSentence(log({ action: 'USER_LOGIN', new_values: { email: 'ana@acme.co' } }))).toBe('Ana inició sesión');
    expect(auditSentence(log({ action: 'POST /api/auth/change-password' }))).toBe('Ana cambió su contraseña');
    expect(auditCategory(log({ action: 'POST /api/roles', category: 'security' }))).toBe('security');
  });

  it('resume las importaciones masivas', () => {
    const event = describeAuditEvent(
      log({
        action: 'DATA_IMPORTED',
        category: 'company',
        new_values: { resourceLabel: 'Sedes', fileName: 'sedes.xlsx', created: 3, updated: 1, skipped: 0, failed: 2 },
      }),
    );
    expect(event).toMatchObject({ verb: 'importó', tone: 'update' });
    expect(auditSentence(log({ action: 'DATA_IMPORTED', new_values: { resourceLabel: 'Sedes', created: 1 } }))).toBe(
      'Ana importó sedes: 1 creado',
    );
    expect(event.object).toBe('sedes (sedes.xlsx): 3 creados, 1 actualizado, 2 con error');
  });

  it('marca consultas, exportaciones y fallos', () => {
    const read = describeAuditEvent(log({ action: 'GET /api/roles' }));
    expect(read).toMatchObject({ isRead: true, tone: 'read', verb: 'consultó los roles', object: null });

    const exported = describeAuditEvent(log({ action: 'GET /api/companies/users/export?format=xlsx' }));
    expect(exported).toMatchObject({ isRead: false, verb: 'exportó la lista de miembros' });

    const failed = log({
      action: 'DELETE /api/roles/:id',
      response_status: 403,
      response_data: { error: true, message: 'Permiso denegado' },
      old_values: { name: 'Owner' },
    });
    expect(describeAuditEvent(failed)).toMatchObject({ failed: true, tone: 'failed', failureReason: 'Permiso denegado' });
    expect(auditSentence(failed)).toBe('Intento fallido: Ana eliminó el rol Owner');
  });

  it('nombra a quien actuó aunque ya no exista', () => {
    expect(describeAuditEvent(log({ user_name: undefined, user_email: undefined })).actor).toBe('Usuario eliminado');
    expect(describeAuditEvent(log({ user_name: undefined, user_id: undefined })).actor).toBe('Sistema');
  });
});

describe('cambios legibles', () => {
  it('traduce campos, valores e ids, y omite lo que no cambió', () => {
    const changes = auditChanges(
      log({
        old_values: { id: 'x', name: 'Pedro', status: 'active', roleIds: ['11111111-1111-4111-8111-111111111111'], must_change_password: false },
        new_values: { name: 'Pedro', status: 'inactive', roleIds: ['22222222-2222-4222-8222-222222222222'], must_change_password: true },
      }),
      {
        names: new Map([
          ['11111111-1111-4111-8111-111111111111', 'Viewer'],
          ['22222222-2222-4222-8222-222222222222', 'Analista'],
        ]),
      },
    );
    expect(changes).toEqual([
      { kind: 'value', field: 'Estado', before: 'Activo', after: 'Inactivo' },
      { kind: 'list', field: 'Roles', added: ['Analista'], removed: ['Viewer'] },
      { kind: 'value', field: 'Debe cambiar la contraseña', before: 'No', after: 'Sí' },
    ]);
  });

  it('en creaciones muestra los datos registrados y oculta secretos', () => {
    expect(auditChanges(log({ new_values: { name: 'Norte', password: 'x', token: '[REDACTED]' } }))).toEqual([
      { kind: 'value', field: 'Nombre', before: null, after: 'Norte' },
    ]);
  });
});

describe('agrupación por día', () => {
  const now = new Date('2026-12-15T18:00:00Z');

  it('etiqueta hoy, ayer y fechas anteriores en la zona del usuario', () => {
    expect(auditDayLabel('2026-12-15T13:00:00Z', now, 'America/Bogota')).toBe('Hoy');
    expect(auditDayLabel('2026-12-14T13:00:00Z', now, 'America/Bogota')).toBe('Ayer');
    expect(auditDayLabel('2026-12-10T13:00:00Z', now, 'America/Bogota')).toBe('Jueves, 10 de diciembre');
    // 03:00 UTC del 15 todavía es el 14 en Bogotá.
    expect(auditDayLabel('2026-12-15T03:00:00Z', now, 'America/Bogota')).toBe('Ayer');
  });

  it('agrupa registros consecutivos del mismo día', () => {
    const groups = groupAuditByDay(
      [
        { created_at: '2026-12-15T17:00:00Z' },
        { created_at: '2026-12-15T14:00:00Z' },
        { created_at: '2026-12-14T14:00:00Z' },
      ],
      now,
      'America/Bogota',
    );
    expect(groups.map((g) => [g.label, g.items.length])).toEqual([
      ['Hoy', 2],
      ['Ayer', 1],
    ]);
  });
});
