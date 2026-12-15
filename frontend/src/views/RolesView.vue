<template>
  <AuthenticatedLayout>
    <div class="roles-container">
      <UiPageHeader
        title="Roles y permisos"
        subtitle="Define qué puede ver y hacer cada persona en los módulos de tu empresa."
      >
        <template #actions>
          <UiButton v-permission="Permissions.ROLES.CREATE" width="auto" @click="openCreate()">
            <IconPlus :size="16" /> Crear rol
          </UiButton>
        </template>
      </UiPageHeader>

      <div v-if="isLoading" class="skeleton-grid" role="status" aria-busy="true">
        <span class="sr-only">Cargando roles…</span>
        <div v-for="n in 3" :key="n" class="skeleton-card" aria-hidden="true">
          <div class="skeleton skeleton-card-title"></div>
          <div class="skeleton skeleton-card-line"></div>
          <div class="skeleton skeleton-card-line short"></div>
        </div>
      </div>

      <UiErrorState
        v-else-if="loadError"
        title="No pudimos cargar los roles"
        :description="loadError"
        @retry="fetchData"
      />

      <template v-else>
        <div class="roles-toolbar">
          <UiSearchInput
            v-model="roleSearch"
            class="roles-search"
            placeholder="Buscar rol…"
            aria-label="Buscar rol"
          />
          <p class="roles-count">
            {{ systemRoles.length }} del sistema · {{ customRoles.length }} personalizados
          </p>
        </div>

        <section v-if="filteredSystemRoles.length > 0" class="roles-section">
          <header class="roles-section-header">
            <h2 class="roles-section-title">Roles del sistema</h2>
            <p class="roles-section-description">
              Comunes a todas las empresas. Duplícalos para crear una versión propia.
            </p>
          </header>
          <div class="roles-grid">
            <RoleCard
              v-for="role in filteredSystemRoles"
              :key="role.id"
              :role="role"
              :rows="matrixRows"
              :can-edit-system="authStore.isSuperAdmin"
              @view="openView"
              @edit="openEdit"
              @duplicate="openDuplicate"
            />
          </div>
        </section>

        <section class="roles-section">
          <header class="roles-section-header">
            <h2 class="roles-section-title">Roles de la empresa</h2>
            <p class="roles-section-description">
              Creados para tu equipo. Puedes editarlos o eliminarlos cuando no tengan miembros.
            </p>
          </header>

          <UiEmptyState
            v-if="filteredCustomRoles.length === 0"
            :title="roleSearch ? 'Sin resultados' : 'Aún no hay roles personalizados'"
            :description="
              roleSearch
                ? 'Ningún rol coincide con la búsqueda.'
                : 'Crea un rol a partir de uno del sistema y ajusta su acceso por módulo.'
            "
          >
            <template #icon>
              <IconShield :size="48" stroke-width="1.5" />
            </template>
            <template v-if="!roleSearch" #action>
              <UiButton v-permission="Permissions.ROLES.CREATE" width="auto" @click="openCreate()">
                <IconPlus :size="16" /> Crear rol
              </UiButton>
            </template>
          </UiEmptyState>

          <div v-else class="roles-grid">
            <RoleCard
              v-for="role in filteredCustomRoles"
              :key="role.id"
              :role="role"
              :rows="matrixRows"
              @view="openView"
              @edit="openEdit"
              @duplicate="openDuplicate"
              @delete="openDeleteModal"
            />
          </div>
        </section>
      </template>
    </div>

    <!-- Editor único: crear, editar y ver (solo lectura) -->
    <UiFormModal
      v-model="isEditorOpen"
      :title="editorTitle"
      :description="editorDescription"
      size="large"
      :confirm-on-dirty="editorMode !== 'view'"
      :dirty="isDirty"
      :submit-label="editorMode === 'create' ? 'Crear rol' : 'Guardar cambios'"
      :loading="isSaving"
      :hide-footer="editorMode === 'view'"
      :footer-hint="footerHint"
      @submit="handleSubmit"
    >
      <UiAlert v-if="errorMsg" type="error">{{ errorMsg }}</UiAlert>
      <UiAlert v-if="editorMode === 'edit' && editingRole?.is_system" type="warning">
        Estás editando un rol del sistema: el cambio aplica a <strong>todas las empresas</strong>.
      </UiAlert>

      <UiTabs
        v-if="editorMode !== 'view'"
        v-model="editorTab"
        :tabs="editorTabs"
        group-label="Secciones del rol"
        variant="pills"
        panel-id-prefix="role-editor"
      />

      <div
        v-show="editorMode !== 'view' && editorTab === 'info'"
        id="role-editor-panel-info"
        role="tabpanel"
        aria-labelledby="role-editor-tab-info"
        class="editor-panel"
      >
        <div v-if="editorMode === 'create'" class="start-from">
          <UiSelect
            v-model="startFrom"
            label="Partir de"
            :options="startFromOptions"
            :clearable="false"
            hint="Precarga los permisos; luego puedes ajustarlos en la pestaña Permisos."
          />
        </div>

        <div class="form-grid">
          <div class="span-2">
            <UiInput
              v-model="form.name"
              label="Nombre del rol"
              placeholder="Ej: Analista de energía"
              required
            />
          </div>
          <div class="span-2">
            <UiTextarea
              v-model="form.description"
              label="Descripción (opcional)"
              placeholder="¿Qué hace este rol?"
              :rows="3"
            />
          </div>
          <div class="color-row">
            <UiInput
              v-model="form.color"
              label="Color (opcional)"
              placeholder="#8b5cf6"
              :error="colorError"
            />
            <label class="color-preview" :style="colorPreviewStyle(form.color)" title="Elegir color">
              <input
                type="color"
                class="color-input"
                :value="form.color || '#8b5cf6'"
                aria-label="Elegir color del rol"
                @input="form.color = ($event.target as HTMLInputElement).value"
              />
            </label>
          </div>
        </div>
      </div>

      <div
        v-show="editorMode === 'view' || editorTab === 'permissions'"
        id="role-editor-panel-permissions"
        role="tabpanel"
        :aria-labelledby="editorMode === 'view' ? undefined : 'role-editor-tab-permissions'"
        class="editor-panel"
      >
        <p v-if="editorMode !== 'view'" class="editor-hint">
          Elige el nivel de acceso por módulo o ajusta acciones puntuales. Crear, editar o
          eliminar incluye siempre ver el módulo.
        </p>
        <PermissionMatrix
          v-model="form.permissionIds"
          :permissions="allPermissions"
          :readonly="editorMode === 'view'"
        />
      </div>
    </UiFormModal>

    <!-- Eliminar -->
    <UiConfirmDialog
      v-model="isDeleteModalOpen"
      title="Eliminar rol"
      :loading="isSaving"
      :error="errorMsg"
      confirm-label="Eliminar"
      :require-typed-confirmation="deleteBlocked ? null : (deleteTarget?.name ?? null)"
      @confirm="handleDeleteSubmit"
    >
      <template v-if="deleteBlocked">
        El rol <strong>{{ deleteTarget?.name }}</strong> está asignado a
        {{ deleteTarget?.members_count }}
        {{ deleteTarget?.members_count === 1 ? 'miembro' : 'miembros' }}. Reasígnalos desde
        <router-link :to="{ path: companyPath('/members'), query: { roleId: deleteTarget?.id } }">
          Miembros
        </router-link>
        antes de eliminarlo.
      </template>
      <template v-else>
        ¿Eliminar el rol <strong>{{ deleteTarget?.name }}</strong>? Esta acción no se puede
        deshacer.
      </template>
    </UiConfirmDialog>
  </AuthenticatedLayout>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { roleService } from '@/services/role.service';
import type { Permission, Role } from '@/types/role';
import type { UiTabItem } from '@/types/ui';
import { useCompanyPath } from '@/composables/useCompanyPath';
import { useDirtyForm } from '@/composables/useDirtyForm';
import { useCreateAction } from '@/composables/useCreateAction';
import { useModal } from '@/composables/useModal';
import { useToast } from '@/composables/useToast';
import { useAuthStore } from '@/stores/auth.store';
import { Permissions } from '@/constants/permissions';
import { apiErrorMessage } from '@/utils/error';
import { buildMatrixRows } from '@/utils/permission-matrix';

import AuthenticatedLayout from '@/layouts/AuthenticatedLayout.vue';
import UiPageHeader from '@/components/ui/UiPageHeader.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiFormModal from '@/components/ui/UiFormModal.vue';
import UiConfirmDialog from '@/components/ui/UiConfirmDialog.vue';
import UiInput from '@/components/ui/UiInput.vue';
import UiTextarea from '@/components/ui/UiTextarea.vue';
import UiSelect from '@/components/ui/UiSelect.vue';
import UiTabs from '@/components/ui/UiTabs.vue';
import UiSearchInput from '@/components/ui/UiSearchInput.vue';
import UiAlert from '@/components/ui/UiAlert.vue';
import UiEmptyState from '@/components/ui/UiEmptyState.vue';
import UiErrorState from '@/components/ui/UiErrorState.vue';
import RoleCard from '@/components/features/roles/RoleCard.vue';
import PermissionMatrix from '@/components/features/roles/PermissionMatrix.vue';
import { IconShield, IconPlus } from '@tabler/icons-vue';

type EditorMode = 'create' | 'edit' | 'view';

const toast = useToast();
const authStore = useAuthStore();
const { companyId, companyPath } = useCompanyPath();

const roles = ref<Role[]>([]);
const allPermissions = ref<Permission[]>([]);
const isLoading = ref(true);
const loadError = ref<string | null>(null);
const isSaving = ref(false);
const errorMsg = ref('');

const matrixRows = computed(() => buildMatrixRows(allPermissions.value));

// --- Listado ---
const roleSearch = ref('');
const byName = (a: Role, b: Role) => a.name.localeCompare(b.name, 'es');
const SYSTEM_ORDER = ['Owner', 'Admin', 'Viewer'];
const systemRoles = computed(() =>
  roles.value
    .filter((role) => role.is_system)
    .sort((a, b) => SYSTEM_ORDER.indexOf(a.name) - SYSTEM_ORDER.indexOf(b.name)),
);
const customRoles = computed(() => roles.value.filter((role) => !role.is_system).sort(byName));

function matchesSearch(role: Role): boolean {
  const term = roleSearch.value.trim().toLocaleLowerCase('es');
  return !term || role.name.toLocaleLowerCase('es').includes(term);
}
const filteredSystemRoles = computed(() => systemRoles.value.filter(matchesSearch));
const filteredCustomRoles = computed(() => customRoles.value.filter(matchesSearch));

// --- Editor ---
const isEditorOpen = ref(false);
const editorMode = ref<EditorMode>('create');
const editorTab = ref<'info' | 'permissions'>('info');
const editingRole = ref<Role | null>(null);
const form = reactive({ name: '', description: '', color: '', permissionIds: [] as string[] });

const editorTabs = computed<UiTabItem[]>(() => [
  { value: 'info', label: 'Información' },
  { value: 'permissions', label: 'Permisos', count: form.permissionIds.length },
]);

const editorTitle = computed(() => {
  if (editorMode.value === 'create') return 'Crear rol';
  if (editorMode.value === 'view') return editingRole.value?.name ?? 'Rol';
  return `Editar ${editingRole.value?.name ?? 'rol'}`;
});
const editorDescription = computed(() => {
  if (editorMode.value === 'view') {
    return editingRole.value?.is_system
      ? 'Rol del sistema, común a todas las empresas. Duplícalo para personalizarlo.'
      : 'Acceso del rol por módulo.';
  }
  return 'Ponle un nombre claro y decide a qué módulos tendrá acceso.';
});
const footerHint = computed(() =>
  editorMode.value === 'create' ? 'Podrás ajustar el rol más adelante.' : '',
);

const { isDirty, capture: snapshotForm } = useDirtyForm(() => ({
  name: form.name,
  description: form.description,
  color: form.color,
  permissionIds: [...form.permissionIds].sort(),
}));

// El color es opcional, pero si se escribe debe ser un hex válido.
const hexColorRegex = /^#[0-9a-fA-F]{6}$/;
const colorError = computed(() =>
  form.color.trim() && !hexColorRegex.test(form.color.trim())
    ? 'Formato inválido. Usa 6 dígitos hexadecimales, ej. #8b5cf6.'
    : null,
);
const colorPreviewStyle = (value: string) =>
  hexColorRegex.test(value.trim()) ? { backgroundColor: value.trim() } : undefined;

/** "Partir de": en blanco, un rol del sistema o un rol de la empresa. */
const startFrom = ref('blank');
const startFromOptions = computed(() => [
  { label: 'En blanco (sin permisos)', value: 'blank' },
  ...systemRoles.value.map((role) => ({
    label:
      role.name === 'Viewer'
        ? 'Solo lectura (como Viewer)'
        : role.name === 'Owner'
          ? 'Acceso total (como Owner)'
          : `Como ${role.name}`,
    value: role.id,
  })),
  ...customRoles.value.map((role) => ({ label: `Copiar "${role.name}"`, value: role.id })),
]);

watch(startFrom, (value) => {
  if (editorMode.value !== 'create') return;
  const source = roles.value.find((role) => role.id === value);
  form.permissionIds = source ? source.permissions.map((p) => p.id) : [];
});

function fillForm(role: Role | null, overrides: Partial<typeof form> = {}) {
  form.name = role?.name ?? '';
  form.description = role?.description ?? '';
  form.color = role?.color ?? '';
  form.permissionIds = role?.permissions.map((p) => p.id) ?? [];
  Object.assign(form, overrides);
}

function openEditor(mode: EditorMode, role: Role | null, tab: 'info' | 'permissions' = 'info') {
  editorMode.value = mode;
  editingRole.value = role;
  editorTab.value = tab;
  errorMsg.value = '';
  isEditorOpen.value = true;
}

function openCreate() {
  startFrom.value = 'blank';
  fillForm(null);
  snapshotForm();
  openEditor('create', null);
}

function openDuplicate(role: Role) {
  fillForm(role, { name: `${role.name} (copia)` });
  startFrom.value = role.id;
  snapshotForm();
  openEditor('create', null);
}

function openEdit(role: Role) {
  fillForm(role);
  snapshotForm();
  openEditor('edit', role);
}

function openView(role: Role) {
  fillForm(role);
  snapshotForm();
  openEditor('view', role, 'permissions');
}

async function handleSubmit() {
  if (editorMode.value === 'view') return;
  if (!form.name.trim()) {
    editorTab.value = 'info';
    errorMsg.value = 'El nombre del rol es obligatorio.';
    return;
  }
  if (colorError.value) {
    editorTab.value = 'info';
    errorMsg.value = colorError.value;
    return;
  }

  isSaving.value = true;
  errorMsg.value = '';
  const payload = {
    name: form.name.trim(),
    description: form.description.trim() || undefined,
    color: form.color.trim() || undefined,
    permissionIds: form.permissionIds,
  };
  try {
    if (editorMode.value === 'create') {
      await roleService.createRole(payload);
      toast.success('Rol creado correctamente');
    } else if (editingRole.value) {
      await roleService.updateRole(editingRole.value.id, payload);
      toast.success('Rol actualizado correctamente');
    }
    isEditorOpen.value = false;
    await fetchData();
  } catch (error) {
    errorMsg.value = apiErrorMessage(
      error,
      editorMode.value === 'create' ? 'Error al crear el rol' : 'Error al actualizar el rol',
    );
  } finally {
    isSaving.value = false;
  }
}

// --- Eliminar ---
const deleteModal = useModal<Role>();
const isDeleteModalOpen = deleteModal.isOpen;
const deleteTarget = deleteModal.target;
const deleteBlocked = computed(() => (deleteTarget.value?.members_count ?? 0) > 0);

function openDeleteModal(role: Role) {
  errorMsg.value = '';
  deleteModal.open(role);
}

async function handleDeleteSubmit() {
  if (!deleteTarget.value) return;
  if (deleteBlocked.value) {
    deleteModal.reset();
    return;
  }
  isSaving.value = true;
  errorMsg.value = '';
  try {
    await roleService.deleteRole(deleteTarget.value.id);
    deleteModal.reset();
    toast.success('Rol eliminado correctamente');
    await fetchData();
  } catch (error) {
    errorMsg.value = apiErrorMessage(error, 'Error al eliminar el rol');
  } finally {
    isSaving.value = false;
  }
}

// --- Carga ---
async function fetchData() {
  if (!companyId.value) return;
  isLoading.value = true;
  loadError.value = null;
  try {
    const [rolesData, permsData] = await Promise.all([
      roleService.getRoles(),
      roleService.getAllPermissions(),
    ]);
    roles.value = rolesData;
    allPermissions.value = permsData;
  } catch (error) {
    loadError.value = apiErrorMessage(error, 'No pudimos cargar los roles');
  } finally {
    isLoading.value = false;
  }
}

onMounted(fetchData);
useCreateAction(() => openCreate());
</script>

<style scoped>
/* Estilos propios de RolesView.
   Lo visual de cada tarjeta vive en RoleCard.vue y la matriz en
   PermissionMatrix.vue. Aquí: contenedor, secciones y formulario. */

.roles-container {
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
}

.roles-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}

.roles-search {
  flex: 1 1 240px;
  max-width: 360px;
}

.roles-count {
  margin: 0;
  font-size: var(--text-sm);
  color: var(--text-muted);
}

.roles-section {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.roles-section-header {
  padding-bottom: var(--space-2);
  border-bottom: 1px solid var(--border);
}

.roles-section-title {
  margin: 0;
  font-size: var(--text-lg);
  font-weight: 600;
  color: var(--text-main);
}

.roles-section-description {
  margin: var(--space-1) 0 0;
  font-size: var(--text-sm);
  color: var(--text-muted);
}

.editor-panel {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  margin-top: var(--space-4);
}

.editor-hint {
  margin: 0;
  font-size: var(--text-sm);
  color: var(--text-muted);
}

.roles-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(340px, 1fr));
  gap: var(--space-6);
}

/* Input de color + muestra en vivo del tono elegido. */
.color-row {
  display: flex;
  align-items: flex-end;
  gap: var(--space-3);
}

.color-row > :first-child {
  flex: 1;
  min-width: 0;
}

.color-preview {
  position: relative;
  width: 2.5rem;
  height: 2.5rem;
  flex-shrink: 0;
  overflow: hidden;
  border-radius: var(--radius);
  border: 1px solid var(--border);
  background-color: var(--bg-app);
  cursor: pointer;
  transition: border-color 0.15s, box-shadow 0.15s;
}

.color-preview:hover {
  border-color: var(--text-muted);
}

.color-preview:focus-within {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}

.color-input {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  padding: 0;
  border: 0;
  opacity: 0;
  cursor: pointer;
}

.skeleton-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(340px, 1fr));
  gap: var(--space-6);
}

.skeleton-card {
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: var(--space-5);
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.skeleton {
  border-radius: var(--radius-sm);
  background: linear-gradient(90deg, var(--bg-hover) 25%, var(--border) 50%, var(--bg-hover) 75%);
  background-size: 200% 100%;
  animation: skeleton-pulse 1.2s ease-in-out infinite;
}
.skeleton-card-title { height: 22px; width: 45%; }
.skeleton-card-line { height: 14px; width: 100%; }
.skeleton-card-line.short { width: 65%; }

@keyframes skeleton-pulse {
  from { background-position: 200% 0; }
  to { background-position: -200% 0; }
}

@media (max-width: 768px) {
  .roles-grid,
  .skeleton-grid {
    grid-template-columns: 1fr;
  }
}
</style>
