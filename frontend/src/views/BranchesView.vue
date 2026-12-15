<template>
  <AuthenticatedLayout>
    <div class="branches-container">
      <UiPageHeader
        title="Sedes"
        subtitle="Ubicaciones de tu empresa y quién trabaja en cada una."
      >
        <template #actions>
          <UiTableColumnMenu :table="branchTable" />
          <UiExportMenu :fetcher="exportBranches" />
          <ImportShortcut v-permission="Permissions.BRANCHES.CREATE" resource="branches" label="Sedes" />
          <UiButton v-permission="Permissions.BRANCHES.CREATE" @click="openCreateModal" width="auto">
            <IconPlus :size="16" /> Nueva sede
          </UiButton>
        </template>
      </UiPageHeader>

      <UiTableFilters v-model="branchFilterValues" :filters="branchFilterDefs" />

      <div class="table-section">
        <BranchTable
          :table="branchTable"
          :loading="isInitialLoading"
          :error="branchStore.error"
          error-title="No pudimos cargar las sedes"
          :empty-title="emptyTitle"
          :empty-description="emptyDescription"
          @retry="branchStore.fetchBranches()"
          @edit="openEditModal"
          @delete="openDeleteModal"
          @toggle-active="handleToggleActive"
          @view-team="openTeamModal"
          @make-main="makeMain"
        >
          <template #empty-action>
            <UiButton
              v-if="hasActiveFilters"
              variant="outline"
              width="auto"
              @click="clearFilters"
            >
              Limpiar filtros
            </UiButton>
            <UiButton
              v-else
              v-permission="Permissions.BRANCHES.CREATE"
              width="auto"
              @click="openCreateModal"
            >
              <IconPlus :size="16" /> Nueva sede
            </UiButton>
          </template>
        </BranchTable>
      </div>

      <!-- Pagination -->
      <UiPagination
        :page="branchStore.page"
        :total="branchStore.total"
        :limit="branchStore.limit"
        show-page-size
        @update:page="branchStore.goToPage"
        @update:limit="branchStore.setLimit"
      />

      <!-- Create/Edit Modal — footer generado automáticamente por UiFormModal -->
      <UiFormModal
        v-model="isFormModalOpen"
        :title="editingBranch ? 'Editar sede' : 'Nueva sede'"
        :description="editingBranch ? `Modificando: ${editingBranch.name}` : 'Agrega una nueva ubicación a tu empresa.'"
        :confirm-on-dirty="true"
        :dirty="isFormDirty"
        :submit-label="editingBranch ? 'Guardar cambios' : 'Crear sede'"
        :loading="branchStore.isLoading"
        footer-hint="La sede principal se usa como ubicación predeterminada de la empresa."
        @submit="handleSubmit"
      >
        <UiAlert v-if="formError" type="error">{{ formError }}</UiAlert>

        <UiFormSection
          title="Identificación"
          description="Nombre interno y código operativo de la sede."
        >
          <div class="form-grid">
            <UiInput v-model="form.name" label="Nombre de la Sede" required />
            <UiInput v-model="form.code" label="Código (Opcional)" placeholder="BOG-01" />
          </div>
        </UiFormSection>

        <UiFormSection title="Ubicación" description="Dirección física para reportes y logística.">
          <div class="form-grid">
            <div class="span-2">
              <UiInput v-model="form.address" label="Dirección" />
            </div>
            <UiInput v-model="form.city" label="Ciudad" />
            <UiInput v-model="form.state" label="Estado / Provincia" />
            <UiInput v-model="form.country" label="País" />
            <UiInput v-model="form.postal_code" label="Código postal" />
          </div>
        </UiFormSection>

        <UiFormSection title="Contacto" description="Canales de comunicación de la sede.">
          <div class="form-grid">
            <UiInput v-model="form.phone" label="Teléfono" type="tel" />
            <UiInput
              v-model="form.email"
              label="Email"
              type="email"
              :error="branchEmailError"
              @blur="emailTouched = true"
            />
          </div>
        </UiFormSection>

        <UiFormSection
          title="Administración"
          description="Responsable, zona horaria y jerarquía de la sede."
        >
          <div class="form-grid">
            <UiSelect
              v-model="form.manager_user_id"
              label="Responsable"
              placeholder="Seleccionar responsable..."
              :options="managerOptions"
              searchable
              :clearable="false"
            />
            <UiTimezoneSelect v-model="form.timezone" />
          </div>
          <div class="section-switch">
            <UiSwitch
              v-model="isMainBranch"
              label="Sede principal"
              :disabled="mainLocked"
              :description="mainSwitchHint"
            />
          </div>
        </UiFormSection>
      </UiFormModal>
    </div>

    <!-- Delete Confirmation Modal -->
    <UiConfirmDialog
      v-model="isDeleteModalOpen"
      title="Eliminar sede"
      :loading="branchStore.isLoading"
      :error="branchStore.error"
      confirm-label="Eliminar"
      @confirm="confirmDelete"
    >
      ¿Estás seguro de que deseas eliminar la sede <strong>{{ deletingBranch?.name }}</strong>?
      Esta acción no se puede deshacer.
    </UiConfirmDialog>

    <!-- Sede que no se puede eliminar todavía: explica por qué y ofrece el arreglo -->
    <UiConfirmDialog
      v-model="isBlockedDeleteOpen"
      title="Todavía no puedes eliminar esta sede"
      variant="primary"
      :confirm-label="blockedDelete?.reason === 'team' ? 'Gestionar equipo' : 'Entendido'"
      @confirm="resolveBlockedDelete"
    >
      <template v-if="blockedDelete?.reason === 'main'">
        <strong>{{ blockedDelete.branch.name }}</strong> es la sede principal. Marca otra sede como
        principal y luego podrás eliminarla.
      </template>
      <template v-else-if="blockedDelete">
        <strong>{{ blockedDelete.branch.name }}</strong> tiene
        {{ blockedDelete.branch.members_count === 1 ? '1 persona asignada' : `${blockedDelete.branch.members_count} personas asignadas` }}.
        Quítalas del equipo de la sede o asígnalas a otra antes de eliminarla.
      </template>
    </UiConfirmDialog>

    <BranchTeamModal
      v-model="isTeamModalOpen"
      :branch="teamBranch"
      :can-edit="canEditTeam"
      @saved="onTeamSaved"
    />
  </AuthenticatedLayout>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted, computed, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useBranchStore } from '@/stores/branch.store';
import { useMemberStore } from '@/stores/member.store';
import { useAuthStore } from '@/stores/auth.store';
import { Permissions } from '@/constants/permissions';
import type { Branch } from '@/types/branch';
import type { UiSelectOption } from '@/types/ui';
import { useModal } from '@/composables/useModal';
import { useBranchColumns } from '@/composables/useBranchColumns';

import AuthenticatedLayout from '@/layouts/AuthenticatedLayout.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiInput from '@/components/ui/UiInput.vue';
import UiAlert from '@/components/ui/UiAlert.vue';
import UiSelect from '@/components/ui/UiSelect.vue';
import UiPageHeader from '@/components/ui/UiPageHeader.vue';
import UiTableFilters, { type TableFilterDef } from '@/components/ui/UiTableFilters.vue';
import UiPagination from '@/components/ui/UiPagination.vue';
import UiFormModal from '@/components/ui/UiFormModal.vue';
import UiConfirmDialog from '@/components/ui/UiConfirmDialog.vue';
import UiFormSection from '@/components/ui/UiFormSection.vue';
import UiSwitch from '@/components/ui/UiSwitch.vue';
import UiTimezoneSelect from '@/components/ui/UiTimezoneSelect.vue';
import UiTableColumnMenu from '@/components/ui/UiTableColumnMenu.vue';
import UiExportMenu from '@/components/ui/UiExportMenu.vue';
import BranchTable from '@/components/features/branches/BranchTable.vue';
import BranchTeamModal from '@/components/features/branches/BranchTeamModal.vue';
import ImportShortcut from '@/components/features/operations/ImportShortcut.vue';
import { branchService } from '@/services/branch.service';
import type { ExportFormat } from '@/api/export';
import { useToast } from '@/composables/useToast';
import { useCreateAction } from '@/composables/useCreateAction';
import { useDirtyForm } from '@/composables/useDirtyForm';
import { useFilterSync } from '@/composables/useFilterSync';
import { buildListQuery, isSameListQuery, parseListQuery } from '@/composables/useListQueryState';
import type { ListQueryConfig, ListQueryState } from '@/composables/useListQueryState';
import { useCompanyPath } from '@/composables/useCompanyPath';
import { useTableView } from '@/composables/useTableView';
import type { ServerSort } from '@/composables/useAppTable';
import { emptyToUndefined } from '@/utils/text';
import { apiErrorMessage } from '@/utils/error';
import { IconPlus } from '@tabler/icons-vue';

const PAGE_SIZES = [10, 20, 50, 100];
const LIST_QUERY: ListQueryConfig = {
  filterKeys: ['search', 'status'],
  allowedFilters: {
    status: ['', 'active', 'inactive'],
  },
  defaultLimit: 20,
  allowedLimits: PAGE_SIZES,
  sortable: ['name', 'location', 'contact', 'members', 'status'],
};

const route = useRoute();
const router = useRouter();
const branchStore = useBranchStore();
const memberStore = useMemberStore();
const authStore = useAuthStore();
const toast = useToast();
const { companyId } = useCompanyPath();

const initialQuery = parseListQuery(route.query, LIST_QUERY);
const initialSort: ServerSort = initialQuery.sortBy
  ? { sortBy: initialQuery.sortBy, sortDir: initialQuery.sortDir }
  : {};

const branchFilterValues = ref<Record<string, string>>({ ...initialQuery.filters });

const hasActiveFilters = computed(() =>
  Object.values(branchFilterValues.value).some((value) => value.trim() !== ''),
);

const emptyTitle = computed(() =>
  hasActiveFilters.value ? 'Sin resultados' : 'No hay sedes todavía',
);

const emptyDescription = computed(() =>
  hasActiveFilters.value
    ? 'Prueba con otra búsqueda o limpia los filtros para ver todas las sedes.'
    : 'Agrega tu primera ubicación para empezar.',
);

watch(companyId, (newId, oldId) => {
  if (newId !== oldId && newId) {
    branchFilterValues.value = { search: '', status: '' };
    // El dropdown de "Responsable" se alimenta de memberStore.members: al
    // cambiar de empresa hay que recargarlo (el store resetea solo, pero
    // onMounted no vuelve a correr porque la vista ya está montada).
    memberStore.fetchMembers().catch(() => {});
  }
});

const branchFilterDefs: TableFilterDef[] = [
  {
    key: 'search',
    type: 'search',
    label: 'Buscar sedes',
    placeholder: 'Buscar por nombre o ciudad...',
    grow: true,
  },
  {
    key: 'status',
    type: 'select',
    label: 'Filtrar por estado',
    options: [
      { label: 'Todos los estados', value: '' },
      { label: 'Activa', value: 'active', tone: 'success' },
      { label: 'Inactiva', value: 'inactive', tone: 'danger' },
    ],
  },
];

useFilterSync(branchFilterValues, (v) =>
  branchStore.applyFilters({
    search: emptyToUndefined(v.search),
    status: v.status || undefined,
  }),
);

const {
  table: branchTable,
  isInitialLoading,
  visibleColumnIds,
} = useTableView(
  useBranchColumns(),
  branchStore,
  { initialSort, columnVisibilityKey: 'branches' },
);

const exportBranches = (format: ExportFormat) =>
  branchService.exportBranches({
    search: emptyToUndefined(branchFilterValues.value.search),
    status: branchFilterValues.value.status || undefined,
    sortBy: branchStore.sortBy ?? undefined,
    sortDir: branchStore.sortDir,
    format,
    columns: visibleColumnIds.value,
  });

const queryState = computed<ListQueryState>(() => ({
  filters: branchFilterValues.value,
  page: branchStore.page,
  limit: branchStore.limit,
  sortBy: branchStore.sortBy ?? '',
  sortDir: branchStore.sortDir,
}));

function syncQuery() {
  const query = buildListQuery(queryState.value, route.query, LIST_QUERY);
  if (isSameListQuery(route.query, query)) return;
  Promise.resolve(router.replace({ query })).catch(() => {});
}

watch(
  [
    branchFilterValues,
    () => branchStore.page,
    () => branchStore.limit,
    () => branchStore.sortBy,
    () => branchStore.sortDir,
  ],
  syncQuery,
  { deep: true },
);

function clearFilters() {
  branchFilterValues.value = { search: '', status: '' };
}

const handleToggleActive = async (branch: Branch) => {
  const wasActive = branch.is_active;
  try {
    await branchStore.updateBranch(branch.id, { is_active: !wasActive });
    // El toggle es reversible, así que el aviso ofrece deshacerlo sin abrir la fila.
    toast.withAction(
      'success',
      wasActive ? 'Sede desactivada' : 'Sede activada',
      { label: 'Deshacer', onClick: () => handleToggleActive({ ...branch, is_active: wasActive }) },
    );
  } catch (err: any) {
    toast.error(apiErrorMessage(err, 'Error al cambiar el estado'));
  }
};

// --- CREATE / EDIT ---
const formModal = useModal<Branch>();
const isFormModalOpen = formModal.isOpen;
const editingBranch = ref<Branch | null>(null);
const formError = ref('');

const form = reactive({
  name: '',
  address: '',
  city: '',
  state: '',
  country: '',
  postal_code: '',
  phone: '',
  email: '',
  code: '',
  manager_user_id: '',
  timezone: '',
  is_main_flag: 'no',
});

const isMainBranch = computed({
  get: () => form.is_main_flag === 'yes',
  set: (value: boolean) => {
    form.is_main_flag = value ? 'yes' : 'no';
  },
});

const emailTouched = ref(false);
const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const branchEmailError = computed(() =>
  emailTouched.value && form.email && !emailRegex.test(form.email)
    ? 'Correo electrónico inválido.'
    : null
);

const managerOptions = computed<UiSelectOption[]>(() => [
  { label: 'Sin responsable', value: '' },
  ...memberStore.members.map((member: any) => ({
    label: member.name,
    value: member.id,
    description: member.email,
    keywords: [member.email],
  })),
]);

const { isDirty: isFormDirty, capture: snapshotForm } = useDirtyForm(() => ({ ...form }));

const resetForm = () => {
  form.name = ''; form.address = ''; form.city = ''; form.state = '';
  form.country = ''; form.postal_code = ''; form.phone = ''; form.email = '';
  form.code = ''; form.manager_user_id = ''; form.timezone = '';
  // La primera sede de la empresa queda como principal (el backend lo aplica igual).
  form.is_main_flag = isFirstBranch.value ? 'yes' : 'no';
};

/** No hay ninguna sede todavía (sin filtros activos que lo oculten). */
const isFirstBranch = computed(() => branchStore.total === 0 && !hasActiveFilters.value);

/** La principal no se desmarca: se cambia marcando otra. */
const mainLocked = computed(() =>
  editingBranch.value ? Boolean(editingBranch.value.is_main) : isFirstBranch.value,
);

const mainSwitchHint = computed(() => {
  if (editingBranch.value?.is_main) {
    return 'Es la sede principal. Para cambiarla, marca otra sede como principal.';
  }
  if (!editingBranch.value && isFirstBranch.value) {
    return 'Es tu primera sede, así que será la principal.';
  }
  return 'Ubicación predeterminada de la empresa. Solo puede haber una.';
});

const openCreateModal = () => {
  editingBranch.value = null;
  resetForm();
  emailTouched.value = false;
  formError.value = '';
  snapshotForm();
  isFormModalOpen.value = true;
};

const openEditModal = (branch: Branch) => {
  editingBranch.value = branch;
  form.name = branch.name;
  form.address = branch.address || '';
  form.city = branch.city || '';
  form.state = branch.state || '';
  form.country = branch.country || '';
  form.postal_code = branch.postal_code || '';
  form.phone = branch.phone || '';
  form.email = branch.email || '';
  form.code = branch.code || '';
  form.manager_user_id = branch.manager_user_id || '';
  form.timezone = branch.timezone || '';
  form.is_main_flag = branch.is_main ? 'yes' : 'no';
  emailTouched.value = false;
  formError.value = '';
  snapshotForm();
  isFormModalOpen.value = true;
};

const handleSubmit = async () => {
  formError.value = '';
  try {
    if (editingBranch.value) {
      await branchStore.updateBranch(editingBranch.value.id, {
        name: form.name,
        address: form.address,
        city: form.city,
        state: form.state,
        country: form.country,
        postal_code: form.postal_code,
        phone: form.phone,
        email: form.email,
        code: emptyToUndefined(form.code),
        manager_user_id: emptyToUndefined(form.manager_user_id),
        timezone: emptyToUndefined(form.timezone),
        is_main: form.is_main_flag === 'yes',
      });
      if (form.is_main_flag === 'yes' && !editingBranch.value.is_main) await branchStore.fetchBranches();
      toast.success('Sede actualizada correctamente');
    } else {
      await branchStore.createBranch({
        name: form.name,
        address: form.address || undefined,
        city: form.city || undefined,
        state: form.state || undefined,
        country: form.country || undefined,
        postal_code: form.postal_code || undefined,
        phone: form.phone || undefined,
        email: form.email || undefined,
        code: emptyToUndefined(form.code),
        manager_user_id: emptyToUndefined(form.manager_user_id),
        timezone: emptyToUndefined(form.timezone),
        is_main: form.is_main_flag === 'yes',
      });
      // Marcar una nueva principal cambia otra fila: recarga la lista.
      if (form.is_main_flag === 'yes') await branchStore.fetchBranches();
      toast.success('Sede creada correctamente');
    }
    isFormModalOpen.value = false;
  } catch (err: any) {
    formError.value = apiErrorMessage(err, 'Error al guardar la sede');
  }
};

// --- DELETE ---
const deleteModal = useModal<Branch>();
const isDeleteModalOpen = deleteModal.isOpen;
const deletingBranch = deleteModal.target;

const blockedDelete = ref<{ branch: Branch; reason: 'main' | 'team' } | null>(null);
const isBlockedDeleteOpen = ref(false);

const openDeleteModal = (branch: Branch) => {
  // Se explica antes de intentar: el backend lo rechazaría igual.
  if (branch.is_main || (branch.members_count ?? 0) > 0) {
    blockedDelete.value = { branch, reason: branch.is_main ? 'main' : 'team' };
    isBlockedDeleteOpen.value = true;
    return;
  }
  branchStore.error = null;
  deleteModal.open(branch);
};

function resolveBlockedDelete() {
  const target = blockedDelete.value;
  isBlockedDeleteOpen.value = false;
  if (target?.reason === 'team') openTeamModal(target.branch);
}

// --- EQUIPO DE LA SEDE ---
const isTeamModalOpen = ref(false);
const teamBranch = ref<Branch | null>(null);
const canEditTeam = computed(
  () =>
    authStore.hasPermission(Permissions.BRANCHES.UPDATE) &&
    authStore.hasPermission(Permissions.USERS.UPDATE),
);

function openTeamModal(branch: Branch) {
  teamBranch.value = branch;
  isTeamModalOpen.value = true;
}

async function onTeamSaved(count: number) {
  toast.success(
    count === 0
      ? `${teamBranch.value?.name} quedó sin personas asignadas`
      : `Equipo de ${teamBranch.value?.name}: ${count === 1 ? '1 persona' : `${count} personas`}`,
  );
  await branchStore.fetchBranches().catch(() => {});
}

// --- SEDE PRINCIPAL ---
async function makeMain(branch: Branch) {
  try {
    await branchStore.updateBranch(branch.id, { is_main: true });
    await branchStore.fetchBranches();
    toast.success(`${branch.name} ahora es la sede principal`);
  } catch (err) {
    toast.error(apiErrorMessage(err, 'No se pudo cambiar la sede principal'));
  }
}

const confirmDelete = async () => {
  if (!deletingBranch.value) return;
  try {
    await branchStore.deleteBranch(deletingBranch.value.id);
    deleteModal.reset();
    toast.success('Sede eliminada correctamente');
  } catch {
    // El error queda en branchStore.error y lo muestra el UiConfirmDialog.
  }
};

onMounted(() => {
  branchStore
    .initialize({
      filters: {
        search: emptyToUndefined(initialQuery.filters.search),
        status: emptyToUndefined(initialQuery.filters.status),
      },
      page: initialQuery.page,
      limit: initialQuery.limit,
      sort: initialSort,
    })
    .catch(() => {});

  if (authStore.activeTenantId && memberStore.members.length === 0) {
    memberStore.fetchMembers().catch(() => {});
  }
});

// Acción rápida de la paleta (Ctrl+K → "Nueva sede").
useCreateAction(() => openCreateModal());
</script>

<style scoped>
.branches-container {
  display: flex;
  flex-direction: column;
  gap: var(--space-8);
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

.section-switch {
  padding-top: var(--space-4);
  border-top: 1px solid var(--border-light);
}
</style>
