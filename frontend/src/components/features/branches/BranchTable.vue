<template>
  <!--
    BranchTable — Tabla de sedes de la empresa.

    Encapsula las celdas de dominio (nombre+código, ubicación, contacto, estado, acciones).
    La view solo gestiona el estado (store, modales).

    Slots:
      - #empty-action: acción en el estado vacío (ej: botón "Nueva Sede")
  -->
  <UiDataTable
    :table="table"
    :loading="loading"
    :error="error"
    :error-title="errorTitle"
    :empty-title="emptyTitle"
    :empty-description="emptyDescription"
    caption="Listado de sedes"
    @retry="emit('retry')"
  >
    <!-- Celda: nombre + código + tag "Principal" -->
    <template #cell-name="{ row }">
      <div class="user-cell">
        <div class="branch-avatar">
          <IconBuildingCommunity :size="16" stroke-width="1.8" />
        </div>
        <div class="user-cell-text">
          <span class="font-medium truncate" :title="row.name">
            {{ row.name }}
            <span v-if="row.code" class="text-muted">· {{ row.code }}</span>
          </span>
          <span v-if="row.is_main" class="branch-main-tag">Principal</span>
        </div>
      </div>
    </template>

    <!-- Celda: ubicación (ciudad, estado, país) -->
    <template #cell-location="{ row }">
      <span v-if="row.city || row.state || row.country">
        {{ [row.city, row.state, row.country].filter(Boolean).join(', ') }}
      </span>
      <span v-else class="text-muted">Sin ubicación</span>
    </template>

    <!-- Celda: contacto (teléfono o email) + responsable -->
    <template #cell-contact="{ row }">
      <div class="user-cell-text">
        <span v-if="row.phone || row.email">{{ row.phone || row.email }}</span>
        <span v-else class="text-muted">Sin contacto</span>
        <span v-if="row.manager_name" class="user-cell-sub truncate" :title="row.manager_name">
          Responsable: {{ row.manager_name }}
        </span>
        <span v-else class="user-cell-sub text-muted">Sin responsable</span>
      </div>
    </template>

    <!-- Celda: equipo asignado -->
    <template #cell-members="{ row }">
      <button
        type="button"
        class="team-link"
        :aria-label="`Ver el equipo de ${row.name}`"
        @click="emit('view-team', row)"
      >
        <IconUsers :size="14" aria-hidden="true" />
        {{ teamLabel(row.members_count ?? 0) }}
      </button>
    </template>

    <!-- Celda: estado activa/inactiva -->
    <template #cell-status="{ row }">
      <UiBadge size="sm" :variant="row.is_active ? 'success' : 'danger'">
        {{ row.is_active ? 'Activa' : 'Inactiva' }}
      </UiBadge>
    </template>

    <!-- Celda: menú de acciones -->
    <template #cell-actions="{ row }">
      <div class="row-actions" v-permission="Permissions.BRANCHES.UPDATE">
        <UiActionMenu
          label="Acciones de la sede"
          :trigger-label="`Acciones para ${row.name}`"
        >
          <UiDropdownItem @click="emit('edit', row)">
            <IconPencil :size="14" stroke-width="1.8" />
            <span>Editar</span>
          </UiDropdownItem>
          <UiDropdownItem @click="emit('view-team', row)">
            <IconUsers :size="14" stroke-width="1.8" />
            <span>Equipo de la sede</span>
          </UiDropdownItem>
          <UiDropdownItem v-if="!row.is_main && row.is_active" @click="emit('make-main', row)">
            <IconStar :size="14" stroke-width="1.8" />
            <span>Marcar como principal</span>
          </UiDropdownItem>
          <!-- La principal no se desactiva: primero hay que elegir otra. -->
          <UiDropdownItem v-if="!row.is_main" @click="emit('toggle-active', row)">
            <IconSwitchHorizontal :size="14" stroke-width="1.8" />
            <span>{{ row.is_active ? 'Desactivar' : 'Activar' }}</span>
          </UiDropdownItem>
          <div class="ui-dropdown-divider" role="separator"></div>
          <UiDropdownItem
            danger
            @click="emit('delete', row)"
            v-permission="Permissions.BRANCHES.DELETE"
          >
            <IconTrash :size="14" stroke-width="1.8" />
            <span>Eliminar</span>
          </UiDropdownItem>
        </UiActionMenu>
      </div>
    </template>

    <!-- Estado vacío: ícono de dominio -->
    <template #empty-icon>
      <IconBuildingCommunity :size="48" stroke-width="1.5" />
    </template>

    <!-- Estado vacío: acción primaria (pass-through) -->
    <template #empty-action>
      <slot name="empty-action" />
    </template>
  </UiDataTable>
</template>

<script setup lang="ts">
import type { AppVueTable } from '@tanstack/vue-table';
import UiDataTable from '@/components/ui/UiDataTable.vue';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiActionMenu from '@/components/ui/UiActionMenu.vue';
import UiDropdownItem from '@/components/ui/UiDropdownItem.vue';
import { Permissions } from '@/constants/permissions';
import type { Branch } from '@/types/branch';
import type { AppFeatures } from '@/composables/useAppTable';
import {
  IconBuildingCommunity,
  IconPencil,
  IconTrash,
  IconSwitchHorizontal,
  IconUsers,
  IconStar,
} from '@tabler/icons-vue';

defineProps<{
  table: AppVueTable<AppFeatures, Branch, {}, {}, {}>;
  loading?: boolean;
  error?: string | null;
  errorTitle?: string;
  emptyTitle?: string;
  emptyDescription?: string;
}>();

const emit = defineEmits<{
  retry: [];
  edit: [branch: Branch];
  delete: [branch: Branch];
  'toggle-active': [branch: Branch];
  'view-team': [branch: Branch];
  'make-main': [branch: Branch];
}>();

const teamLabel = (count: number) =>
  count === 0 ? 'Sin asignar' : count === 1 ? '1 persona' : `${count} personas`;
</script>

<style scoped>
.team-link {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  padding: 2px var(--space-2);
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  background: none;
  color: var(--text-main);
  font: inherit;
  font-size: var(--text-sm);
  cursor: pointer;
}

.team-link:hover {
  border-color: var(--border);
  background: var(--bg-app);
}

.team-link:focus-visible {
  outline: 2px solid var(--primary);
  outline-offset: 1px;
}

.branch-avatar {
  width: 32px;
  height: 32px;
  border-radius: var(--radius-full);
  background-color: var(--accent-blue-bg);
  color: var(--accent-blue);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.branch-main-tag {
  font-size: 10px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--accent-amber);
}
</style>
