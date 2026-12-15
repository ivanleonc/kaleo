<template>
  <!--
    RoleCard — resumen de un rol: qué nivel de acceso tiene en cada módulo y
    cuántos miembros lo usan. El detalle (matriz completa) lo abre la view.
  -->
  <UiCard class="role-card">
    <div class="role-card-header">
      <div class="role-title-row">
        <div
          class="role-icon"
          :class="role.is_system ? 'system' : 'custom'"
          :style="role.color ? { background: `${role.color}1A`, color: role.color } : undefined"
        >
          <IconShield v-if="role.is_system" :size="20" />
          <IconUserCog v-else :size="20" />
        </div>
        <div class="role-title-text">
          <h3 class="role-name">{{ role.name }}</h3>
          <UiBadge
            size="sm"
            :variant="role.is_system ? 'info' : 'neutral'"
            :title="role.is_system ? 'Rol del sistema: compartido por todas las empresas. Duplícalo para personalizarlo.' : undefined"
          >
            <IconLock v-if="role.is_system" :size="11" class="badge-lock" />
            {{ role.is_system ? 'Sistema' : 'Personalizado' }}
          </UiBadge>
        </div>
      </div>

      <div class="role-actions">
        <UiActionMenu label="Acciones del rol" :trigger-label="`Acciones para ${role.name}`">
          <UiDropdownItem @click="emit('view', role)">
            <IconEye :size="14" />
            <span>Ver permisos</span>
          </UiDropdownItem>
          <UiDropdownItem
            v-if="!isImmutable"
            v-permission="Permissions.ROLES.UPDATE"
            @click="emit('edit', role)"
          >
            <IconPencil :size="14" />
            <span>Editar rol</span>
          </UiDropdownItem>
          <UiDropdownItem v-permission="Permissions.ROLES.CREATE" @click="emit('duplicate', role)">
            <IconCopy :size="14" />
            <span>Duplicar</span>
          </UiDropdownItem>
          <template v-if="!role.is_system">
            <div class="ui-dropdown-divider" role="separator"></div>
            <UiDropdownItem
              v-permission="Permissions.ROLES.DELETE"
              danger
              @click="emit('delete', role)"
            >
              <IconTrash :size="14" />
              <span>Eliminar rol</span>
            </UiDropdownItem>
          </template>
        </UiActionMenu>
      </div>
    </div>

    <p class="role-description">{{ role.description || getRoleDescription(role.name) }}</p>

    <!-- Acceso por módulo: una línea por módulo con su nivel. -->
    <div class="role-card-body">
      <div v-if="summary.length === 0" class="role-empty">
        <IconLock :size="24" />
        <span>Sin acceso a módulos</span>
      </div>

      <ul v-else class="access-list" :aria-label="`Acceso de ${role.name} por módulo`">
        <li v-for="item in summary" :key="item.key" class="access-item">
          <span class="access-module">{{ item.name }}</span>
          <span class="access-level" :class="`level-${item.level}`">
            {{ levelText(item) }}
          </span>
        </li>
      </ul>
    </div>

    <div class="role-card-footer">
      <router-link
        v-if="membersCount > 0"
        :to="{ path: companyPath('/members'), query: { roleId: role.id } }"
        class="footer-stat footer-link"
      >
        <IconUsers :size="14" />
        {{ membersCount }} {{ membersCount === 1 ? 'miembro' : 'miembros' }}
      </router-link>
      <span v-else class="footer-stat">
        <IconUsers :size="14" />
        Sin miembros
      </span>
      <button type="button" class="footer-stat footer-link" @click="emit('view', role)">
        <IconKey :size="14" />
        {{ visibleCount }} permisos
      </button>
    </div>
  </UiCard>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiActionMenu from '@/components/ui/UiActionMenu.vue';
import UiDropdownItem from '@/components/ui/UiDropdownItem.vue';
import { Permissions } from '@/constants/permissions';
import { useCompanyPath } from '@/composables/useCompanyPath';
import { ACCESS_LEVEL_LABELS, summarizeRole } from '@/utils/permission-matrix';
import type { MatrixRow, RoleModuleSummary } from '@/utils/permission-matrix';
import type { Role } from '@/types/role';
import {
  IconShield,
  IconUserCog,
  IconLock,
  IconKey,
  IconPencil,
  IconTrash,
  IconCopy,
  IconEye,
  IconUsers,
} from '@tabler/icons-vue';

const props = defineProps<{
  role: Role;
  /** Filas de la matriz (módulos disponibles para la empresa). */
  rows: MatrixRow[];
  /** Super-admin: puede editar roles del sistema (afecta a todas las empresas). */
  canEditSystem?: boolean;
}>();

const emit = defineEmits<{
  view: [role: Role];
  edit: [role: Role];
  duplicate: [role: Role];
  delete: [role: Role];
}>();

const { companyPath } = useCompanyPath();

/**
 * Los roles del sistema son globales (compartidos por todas las empresas):
 * solo el super-admin los edita (el backend lo exige). Owner nunca.
 */
const isImmutable = computed(
  () =>
    Boolean(props.role.is_system) && (!props.canEditSystem || props.role.name === 'Owner'),
);

const selected = computed(() => new Set(props.role.permissions.map((p) => p.id)));
const summary = computed(() => summarizeRole(props.rows, selected.value));
const visibleCount = computed(() => {
  const visible = new Set(props.rows.flatMap((row) => row.all.map((p) => p.id)));
  return props.role.permissions.filter((p) => visible.has(p.id)).length;
});
const membersCount = computed(() => props.role.members_count ?? 0);

function levelText(item: RoleModuleSummary): string {
  if (item.level === 'custom') return `${ACCESS_LEVEL_LABELS.custom} (${item.selected}/${item.total})`;
  return ACCESS_LEVEL_LABELS[item.level];
}

const ROLE_DESCRIPTIONS: Record<string, string> = {
  Owner: 'Control total de la empresa. Gestiona usuarios, roles, facturación y configuración.',
  Admin: 'Acceso amplio para operar la empresa, con límites en la gestión de roles.',
  Viewer: 'Solo lectura. Puede consultar pero no modificar datos.',
};

function getRoleDescription(name: string): string {
  return ROLE_DESCRIPTIONS[name] ?? 'Rol personalizado de la organización.';
}
</script>

<style scoped>
.role-card {
  padding: 0 !important;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.role-card-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  padding: var(--space-5) var(--space-5) var(--space-3);
}

.role-title-row {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}

.role-icon {
  width: 40px;
  height: 40px;
  border-radius: var(--radius);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.role-icon.system {
  background: var(--accent-blue-bg);
  color: var(--accent-blue);
}
.role-icon.custom {
  background: var(--bg-hover);
  color: var(--text-muted);
}

.role-name {
  font-size: var(--text-lg);
  font-weight: 600;
  color: var(--text-main);
  margin: 0;
}

.role-title-text {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
}

.badge-lock {
  margin-right: 2px;
  vertical-align: -1px;
}

.role-actions {
  flex-shrink: 0;
}

.role-description {
  font-size: var(--text-sm);
  color: var(--text-muted);
  margin: 0;
  padding: 0 var(--space-5) var(--space-4);
  line-height: 1.5;
  border-bottom: 1px solid var(--border);
}

.role-card-body {
  flex: 1;
  padding: var(--space-2) 0;
  max-height: 280px;
  overflow-y: auto;
  scrollbar-width: thin;
}

.role-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-6);
  color: var(--text-muted);
  font-size: var(--text-sm);
}

.access-list {
  list-style: none;
  margin: 0;
  padding: 0;
}

.access-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-2) var(--space-5);
}

.access-item + .access-item {
  border-top: 1px solid var(--border);
}

.access-module {
  font-size: var(--text-sm);
  color: var(--text-main);
}

.access-level {
  flex-shrink: 0;
  padding: 1px var(--space-2);
  border-radius: 999px;
  font-size: var(--text-xs);
  font-weight: 500;
  border: 1px solid var(--border);
  color: var(--text-muted);
  background: var(--bg-app);
}

.access-level.level-full {
  color: var(--primary);
  border-color: transparent;
  background: var(--primary-active);
}

.access-level.level-custom {
  color: var(--color-warning);
}

.role-card-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-5);
  border-top: 1px solid var(--border);
  background: var(--bg-app);
}

.footer-stat {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  font-size: var(--text-sm);
  color: var(--text-muted);
}

.footer-link {
  padding: 0;
  border: none;
  background: none;
  font-family: inherit;
  text-decoration: none;
  cursor: pointer;
}

.footer-link:hover {
  color: var(--primary);
}
</style>
