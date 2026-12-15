<template>
  <div class="perm-matrix-wrapper">
    <div class="perm-toolbar">
      <UiSearchInput
        v-model="search"
        class="perm-search"
        placeholder="Buscar módulo…"
        aria-label="Buscar módulo"
      />
      <p class="perm-summary" aria-live="polite">
        <strong>{{ selectedVisibleCount }}</strong> permisos ·
        <strong>{{ modulesWithAccess }}</strong>
        {{ modulesWithAccess === 1 ? 'módulo' : 'módulos' }} con acceso
      </p>
    </div>

    <p v-if="hiddenCount > 0" class="perm-hidden-note">
      {{ hiddenCount }} {{ hiddenCount === 1 ? 'permiso' : 'permisos' }} de módulos no
      asignados a la empresa se conservan sin cambios.
    </p>

    <UiEmptyState
      v-if="filteredGroups.length === 0"
      title="Sin módulos"
      :description="search ? 'Ningún módulo coincide con la búsqueda.' : 'No hay permisos disponibles.'"
    />

    <section
      v-for="group in filteredGroups"
      :key="group.key"
      class="perm-group"
      :aria-labelledby="`perm-group-${uid}-${group.key}`"
    >
      <h4 :id="`perm-group-${uid}-${group.key}`" class="perm-group-title">{{ group.label }}</h4>

      <div class="perm-table-scroll">
        <table class="perm-table">
          <thead>
            <tr>
              <th scope="col" class="col-module">Módulo</th>
              <th scope="col" class="col-level">Acceso</th>
              <th v-for="column in CRUD_ACTIONS" :key="column.action" scope="col" class="col-action">
                {{ column.label }}
              </th>
            </tr>
          </thead>
          <tbody>
            <template v-for="row in group.modules" :key="row.key">
              <tr :class="{ 'has-access': levelOf(row) !== 'none' }">
                <th scope="row" class="col-module">
                  <span class="module-name">{{ row.name }}</span>
                </th>
                <td class="col-level">
                  <div
                    class="level-segmented"
                    role="radiogroup"
                    :aria-label="`Nivel de acceso a ${row.name}`"
                  >
                    <button
                      v-for="level in levelsFor(row)"
                      :key="level"
                      type="button"
                      role="radio"
                      class="level-option"
                      :class="[`level-${level}`, { active: levelOf(row) === level }]"
                      :aria-checked="levelOf(row) === level"
                      :disabled="readonly"
                      @click="setLevel(row, level)"
                    >
                      {{ levelLabel(row, level) }}
                    </button>
                  </div>
                  <span v-if="levelOf(row) === 'custom'" class="level-custom">
                    Personalizado
                  </span>
                </td>
                <td v-for="column in CRUD_ACTIONS" :key="column.action" class="col-action">
                  <input
                    v-if="row.crud[column.action]"
                    type="checkbox"
                    class="perm-checkbox"
                    :checked="isSelected(row.crud[column.action]!.id)"
                    :disabled="readonly"
                    :aria-label="`${column.label} en ${row.name}`"
                    :title="row.crud[column.action]!.name"
                    @change="toggle(row, row.crud[column.action]!, ($event.target as HTMLInputElement).checked)"
                  />
                  <span v-else class="perm-na" aria-hidden="true">—</span>
                </td>
              </tr>
              <tr v-if="row.extras.length > 0" class="extras-row">
                <td :colspan="2 + CRUD_ACTIONS.length">
                  <div class="extras">
                    <span class="extras-label">Otras acciones:</span>
                    <label
                      v-for="extra in row.extras"
                      :key="extra.id"
                      class="extra-chip"
                      :class="{ checked: isSelected(extra.id), disabled: readonly }"
                      :title="extra.code"
                    >
                      <input
                        type="checkbox"
                        :checked="isSelected(extra.id)"
                        :disabled="readonly"
                        @change="toggle(row, extra, ($event.target as HTMLInputElement).checked)"
                      />
                      {{ extra.name || extra.code }}
                    </label>
                  </div>
                </td>
              </tr>
            </template>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, useId } from 'vue';
import type { Permission } from '@/types/role';
import UiSearchInput from '@/components/ui/UiSearchInput.vue';
import UiEmptyState from '@/components/ui/UiEmptyState.vue';
import { groupModules } from '@/utils/module-catalog';
import {
  ACCESS_LEVEL_LABELS,
  CRUD_ACTIONS,
  applyRowLevel,
  buildMatrixRows,
  rowHasWrite,
  rowLevel,
  togglePermission,
  type AccessLevel,
  type MatrixRow,
} from '@/utils/permission-matrix';

const props = withDefaults(
  defineProps<{
    /** Catálogo anotado (`GET /permissions` con empresa). */
    permissions: Permission[];
    readonly?: boolean;
  }>(),
  { readonly: false },
);

const model = defineModel<string[]>({ default: () => [] });

const uid = useId();
const search = ref('');

const rows = computed(() => buildMatrixRows(props.permissions));
const selected = computed(() => new Set(model.value));
const visibleIds = computed(() => new Set(rows.value.flatMap((row) => row.all.map((p) => p.id))));

const selectedVisibleCount = computed(
  () => model.value.filter((id) => visibleIds.value.has(id)).length,
);
const hiddenCount = computed(() => model.value.length - selectedVisibleCount.value);
const modulesWithAccess = computed(
  () => rows.value.filter((row) => rowLevel(row, selected.value) !== 'none').length,
);

const filteredGroups = computed(() => {
  const term = search.value.trim().toLocaleLowerCase('es');
  const list = term
    ? rows.value.filter((row) => row.name.toLocaleLowerCase('es').includes(term))
    : rows.value;
  return groupModules(list);
});

function isSelected(id: string): boolean {
  return selected.value.has(id);
}

function levelOf(row: MatrixRow): AccessLevel {
  return rowLevel(row, selected.value);
}

/** Módulos de solo lectura (ej. Auditoría) solo ofrecen "Sin acceso" y "Ver". */
function levelsFor(row: MatrixRow): Exclude<AccessLevel, 'custom'>[] {
  return rowHasWrite(row) ? ['none', 'read', 'full'] : ['none', 'full'];
}

function levelLabel(row: MatrixRow, level: AccessLevel): string {
  if (level === 'full' && !rowHasWrite(row)) return 'Ver';
  return ACCESS_LEVEL_LABELS[level];
}

function commit(next: Set<string>) {
  // Conserva el orden original y agrega lo nuevo al final.
  const kept = model.value.filter((id) => next.has(id));
  const added = [...next].filter((id) => !model.value.includes(id));
  model.value = [...kept, ...added];
}

function setLevel(row: MatrixRow, level: Exclude<AccessLevel, 'custom'>) {
  if (props.readonly) return;
  commit(applyRowLevel(row, level, selected.value));
}

function toggle(row: MatrixRow, permission: Permission, checked: boolean) {
  if (props.readonly) return;
  commit(togglePermission(row, permission, checked, selected.value));
}
</script>

<style scoped>
.perm-matrix-wrapper {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.perm-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}

.perm-search {
  flex: 1 1 220px;
  max-width: 320px;
}

.perm-summary {
  margin: 0;
  font-size: var(--text-sm);
  color: var(--text-muted);
}

.perm-summary strong {
  color: var(--text-main);
}

.perm-hidden-note {
  margin: 0;
  padding: var(--space-2) var(--space-3);
  border: 1px dashed var(--border);
  border-radius: var(--radius);
  font-size: var(--text-xs);
  color: var(--text-muted);
}

.perm-group {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.perm-group-title {
  margin: 0;
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--text-muted);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.perm-table-scroll {
  overflow-x: auto;
  border: 1px solid var(--border);
  border-radius: var(--radius);
}

.perm-table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--text-sm);
}

.perm-table th,
.perm-table td {
  padding: var(--space-2) var(--space-3);
  border-bottom: 1px solid var(--border);
  text-align: left;
  vertical-align: middle;
}

.perm-table thead th {
  font-size: var(--text-xs);
  font-weight: 500;
  color: var(--text-muted);
  background: var(--bg-hover);
  white-space: nowrap;
}

.perm-table tbody tr:last-child th,
.perm-table tbody tr:last-child td {
  border-bottom: none;
}

/* La fila de extras se pega visualmente a la de su módulo. */
.perm-table tbody tr:has(+ .extras-row) th,
.perm-table tbody tr:has(+ .extras-row) td {
  border-bottom: none;
}

.col-module {
  min-width: 140px;
  font-weight: 500;
  color: var(--text-main);
}

tr:not(.has-access) .module-name {
  color: var(--text-muted);
  font-weight: 400;
}

.col-level {
  white-space: nowrap;
}

.col-action {
  width: 72px;
  text-align: center !important;
}

.perm-checkbox {
  width: 16px;
  height: 16px;
  accent-color: var(--primary);
  cursor: pointer;
}

.perm-checkbox:disabled {
  cursor: default;
}

.perm-na {
  color: var(--text-light);
}

/* Selector de nivel: control segmentado compacto. */
.level-segmented {
  display: inline-flex;
  padding: 2px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg-app);
}

.level-option {
  padding: 3px var(--space-2);
  border: none;
  border-radius: calc(var(--radius) - 2px);
  background: transparent;
  font-family: inherit;
  font-size: var(--text-xs);
  color: var(--text-muted);
  cursor: pointer;
  transition: background-color 0.15s, color 0.15s;
}

.level-option:hover:not(:disabled) {
  color: var(--text-main);
  background: var(--bg-hover);
}

.level-option:disabled {
  cursor: default;
}

.level-option.active {
  color: var(--text-main);
  font-weight: 500;
  background: var(--bg-active);
}

.level-option.level-full.active {
  color: var(--primary);
  background: var(--primary-active);
}

.level-custom {
  margin-left: var(--space-2);
  font-size: var(--text-xs);
  color: var(--color-warning, var(--text-muted));
}

.extras-row td {
  padding-top: 0;
}

.extras {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}

.extras-label {
  font-size: var(--text-xs);
  color: var(--text-muted);
}

.extra-chip {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  padding: 2px var(--space-2);
  border: 1px solid var(--border);
  border-radius: 999px;
  font-size: var(--text-xs);
  color: var(--text-muted);
  cursor: pointer;
}

.extra-chip.checked {
  color: var(--primary);
  border-color: var(--primary);
  background: var(--primary-active);
}

.extra-chip.disabled {
  cursor: default;
}

.extra-chip input {
  accent-color: var(--primary);
  margin: 0;
}
</style>
