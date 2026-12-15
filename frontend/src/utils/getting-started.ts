/**
 * Pasos de "Primeros pasos" del Panel. Cada paso se marca solo con datos
 * reales de la empresa (no hay que tildarlos a mano) y solo se muestra a
 * quien tiene permiso para completarlo.
 */
export interface GettingStartedInput {
  /** Campos clave de la empresa que faltan (NIT, logo, teléfono…). */
  missingCompanyFields: string[] | null;
  /** Miembros de la empresa (incluido quien mira). */
  membersCount: number | null;
  pendingInvitations: number | null;
  customRolesCount: number | null;
  branchesCount: number | null;
  emailVerified: boolean;
  can: {
    editCompany: boolean;
    inviteMembers: boolean;
    manageRoles: boolean;
    manageBranches: boolean;
  };
}

export interface GettingStartedStep {
  key: 'company' | 'team' | 'roles' | 'branches' | 'email';
  title: string;
  description: string;
  done: boolean;
  /** Ruta dentro de la empresa (se pasa por companyPath). */
  path: string;
  /** Query opcional, p. ej. para abrir una pestaña. */
  query?: Record<string, string>;
  action: string;
}

export function buildGettingStartedSteps(input: GettingStartedInput): GettingStartedStep[] {
  const steps: GettingStartedStep[] = [];

  if (input.can.editCompany && input.missingCompanyFields !== null) {
    const missing = input.missingCompanyFields;
    steps.push({
      key: 'company',
      title: 'Completa los datos de la empresa',
      description:
        missing.length === 0
          ? 'NIT, logo, contacto y ubicación listos para documentos y reportes.'
          : `Falta: ${missing.slice(0, 3).join(', ')}${missing.length > 3 ? '…' : ''}.`,
      done: missing.length === 0,
      path: '/settings',
      action: 'Completar',
    });
  }

  if (input.can.inviteMembers && input.membersCount !== null) {
    steps.push({
      key: 'team',
      title: 'Invita a tu equipo',
      description: 'Agrega a las personas que trabajarán contigo y asígnales un rol.',
      done: input.membersCount > 1 || (input.pendingInvitations ?? 0) > 0,
      path: '/members',
      action: 'Invitar',
    });
  }

  if (input.can.manageRoles && input.customRolesCount !== null) {
    steps.push({
      key: 'roles',
      title: 'Define roles a tu medida',
      description: 'Además de Owner, Admin y Viewer, crea roles con solo los módulos que cada cargo necesita.',
      done: input.customRolesCount > 0,
      path: '/roles',
      action: 'Crear rol',
    });
  }

  if (input.can.manageBranches && input.branchesCount !== null) {
    steps.push({
      key: 'branches',
      title: 'Registra tus sedes',
      description: 'Si operas en varios lugares, crea tus sedes para organizar al equipo por ubicación.',
      done: input.branchesCount > 0,
      path: '/branches',
      action: 'Agregar sede',
    });
  }

  steps.push({
    key: 'email',
    title: 'Verifica tu correo',
    description: 'Así podrás recuperar tu cuenta y recibir avisos importantes.',
    done: input.emailVerified,
    path: '/profile',
    action: 'Verificar correo',
  });

  return steps;
}

/** "Buenos días" / "Buenas tardes" / "Buenas noches" según la hora local. */
export function greetingFor(date: Date = new Date()): string {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return 'Buenos días';
  if (hour >= 12 && hour < 19) return 'Buenas tardes';
  return 'Buenas noches';
}
