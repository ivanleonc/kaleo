import type { ModuleVertical } from '@saas/shared';

export interface Permission {
  id: string;
  code: string;
  name: string;
  module: string;
  /** Solo en `GET /permissions` con empresa: módulo dueño del permiso. */
  module_code?: string | null;
  module_name?: string | null;
  module_vertical?: ModuleVertical;
  module_is_core?: boolean;
  /** `false` si la empresa no tiene asignado el módulo del permiso. */
  available?: boolean;
}

export interface Role {
  id: string;
  name: string;
  description?: string;
  color?: string;
  is_system?: boolean;
  company_id: string | null;
  permissions: Permission[];
  /** Personas con el rol en la empresa activa. */
  members_count?: number;
}

export interface RolePayload {
  name?: string;
  description?: string;
  color?: string;
  permissionIds?: string[];
}
