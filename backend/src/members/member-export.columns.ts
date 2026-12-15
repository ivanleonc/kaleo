import type { ExportColumn } from '../common/export/export.types.js';

export interface MemberExportRow {
  id: string;
  name: string;
  email: string;
  roles: string[] | null;
  status: string;
  last_login_at?: string | Date | null;
}

export const MEMBER_EXPORT_COLUMNS: ExportColumn<MemberExportRow>[] = [
  {
    id: 'name',
    header: 'Nombre',
    width: 30,
    value: (row) => row.name,
  },
  {
    id: 'email',
    header: 'Email',
    width: 34,
    value: (row) => row.email,
  },
  {
    id: 'roles',
    header: 'Rol',
    width: 28,
    value: (row) => (row.roles ?? []).join(', '),
  },
  {
    id: 'status',
    header: 'Estado',
    width: 14,
    value: (row) => (row.status === 'active' ? 'Activo' : 'Inactivo'),
  },
  {
    id: 'last_login_at',
    header: 'Último acceso',
    width: 20,
    value: (row) =>
      row.last_login_at ? new Date(row.last_login_at).toISOString().slice(0, 16).replace('T', ' ') : 'Nunca',
  },
];
