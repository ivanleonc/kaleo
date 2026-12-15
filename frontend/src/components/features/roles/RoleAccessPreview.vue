<template>
  <!--
    Vista previa del acceso que dan los roles elegidos: unión de sus permisos
    resumida por módulo. Con `previousRoleIds` marca qué cambia al guardar.
  -->
  <div class="access-preview" aria-live="polite">
    <p class="preview-title">
      <IconEye :size="14" aria-hidden="true" />
      {{ title }}
    </p>

    <p v-if="hasOwner" class="preview-owner">
      <IconCrown :size="14" aria-hidden="true" />
      Acceso total a la empresa (rol Owner).
    </p>

    <p v-else-if="roleIds.length === 0" class="preview-empty">
      Sin roles: no tendrá acceso a ningún módulo.
    </p>

    <p v-else-if="rows.length === 0" class="preview-empty">
      Los roles elegidos no dan acceso a módulos de esta empresa.
    </p>

    <ul v-else class="preview-list">
      <li v-for="row in rows" :key="row.key" class="preview-item" :class="`change-${row.change}`">
        <span class="preview-module">{{ row.name }}</span>
        <span class="preview-levels">
          <template v-if="row.change === 'changed' || row.change === 'removed'">
            <span class="level level-old" :class="`level-${row.before}`">{{ label(row.before) }}</span>
            <IconArrowRight :size="12" class="level-arrow" aria-label="pasa a" />
          </template>
          <span class="level" :class="`level-${row.after}`">{{ label(row.after) }}</span>
          <span v-if="row.change === 'added'" class="change-tag">Nuevo</span>
        </span>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { Permission, Role } from '@/types/role';
import {
  ACCESS_LEVEL_LABELS,
  buildMatrixRows,
  rowHasWrite,
  rowLevel,
  type AccessLevel,
} from '@/utils/permission-matrix';
import { IconArrowRight, IconCrown, IconEye } from '@tabler/icons-vue';

const props = defineProps<{
  roleIds: string[];
  roles: Role[];
  /** Catálogo anotado (`GET /permissions` con empresa). */
  permissions: Permission[];
  /** Roles actuales del miembro (al editar), para mostrar qué cambia. */
  previousRoleIds?: string[];
}>();

type Change = 'same' | 'added' | 'removed' | 'changed';

interface PreviewRow {
  key: string;
  name: string;
  before: AccessLevel;
  after: AccessLevel;
  change: Change;
}

const matrixRows = computed(() => buildMatrixRows(props.permissions));

function permissionIdsOf(roleIds: string[]): Set<string> {
  const ids = new Set<string>();
  for (const role of props.roles) {
    if (!roleIds.includes(role.id)) continue;
    for (const permission of role.permissions) ids.add(permission.id);
  }
  return ids;
}

const hasOwner = computed(() =>
  props.roles.some((role) => role.name === 'Owner' && props.roleIds.includes(role.id)),
);

const isEditing = computed(() => props.previousRoleIds !== undefined);
const title = computed(() =>
  isEditing.value ? 'Acceso con los roles elegidos' : 'Con estos roles podrá',
);

/** En módulos de solo lectura, "completo" se muestra como "Solo ver". */
function normalize(level: AccessLevel, hasWrite: boolean): AccessLevel {
  return level === 'full' && !hasWrite ? 'read' : level;
}

const rows = computed<PreviewRow[]>(() => {
  const after = permissionIdsOf(props.roleIds);
  const before = permissionIdsOf(props.previousRoleIds ?? props.roleIds);

  return matrixRows.value.flatMap((row) => {
    const hasWrite = rowHasWrite(row);
    const levelBefore = normalize(rowLevel(row, before), hasWrite);
    const levelAfter = normalize(rowLevel(row, after), hasWrite);
    if (levelBefore === 'none' && levelAfter === 'none') return [];

    let change: Change = 'same';
    if (isEditing.value && levelBefore !== levelAfter) {
      if (levelBefore === 'none') change = 'added';
      else if (levelAfter === 'none') change = 'removed';
      else change = 'changed';
    }
    return [{ key: row.key, name: row.name, before: levelBefore, after: levelAfter, change }];
  });
});

function label(level: AccessLevel): string {
  return ACCESS_LEVEL_LABELS[level];
}
</script>

<style scoped>
.access-preview {
  margin-top: var(--space-3);
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg-app);
}

.preview-title {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  margin: 0 0 var(--space-2);
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--text-muted);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.preview-owner,
.preview-empty {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  margin: 0;
  font-size: var(--text-sm);
  color: var(--text-muted);
}

.preview-owner {
  color: var(--text-main);
}

.preview-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  column-gap: var(--space-5);
}

.preview-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  padding: var(--space-1) 0;
  border-bottom: 1px solid var(--border);
  font-size: var(--text-sm);
}

.preview-module {
  color: var(--text-main);
}

.change-removed .preview-module {
  color: var(--text-muted);
  text-decoration: line-through;
}

.preview-levels {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  flex-shrink: 0;
}

.level {
  padding: 0 var(--space-2);
  border-radius: 999px;
  border: 1px solid var(--border);
  font-size: var(--text-xs);
  line-height: 1.6;
  color: var(--text-muted);
  background: var(--bg-card, transparent);
}

.level.level-full {
  color: var(--primary);
  border-color: transparent;
  background: var(--primary-active);
}

.level.level-custom {
  color: var(--color-warning);
}

.level.level-none {
  color: var(--color-danger);
}

.level-old {
  opacity: 0.6;
  text-decoration: line-through;
}

.level-arrow {
  color: var(--text-light);
}

.change-tag {
  font-size: var(--text-xs);
  font-weight: 500;
  color: var(--color-success, var(--primary));
}
</style>
