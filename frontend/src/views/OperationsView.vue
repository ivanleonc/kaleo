<template>
  <AuthenticatedLayout>
    <div class="operations-container">
      <UiPageHeader
        title="Importar y exportar"
        subtitle="Carga datos masivos con revisión previa, exporta reportes y descarga copias de tu información."
      />

      <UiAlert v-if="error" type="error">{{ error }}</UiAlert>

      <UiTabs
        v-model="activeTab"
        :tabs="tabs"
        group-label="Secciones de importación y exportación"
        panel-id-prefix="operations"
      />

      <div v-if="catalogLoading" class="operations-loading" aria-hidden="true">
        <UiSkeleton variant="title" width="30%" />
        <UiSkeleton variant="text" width="80%" />
        <UiSkeleton variant="text" width="60%" />
      </div>

      <!-- IMPORTAR -->
      <section
        v-show="!catalogLoading && activeTab === 'import'"
        id="operations-panel-import"
        role="tabpanel"
        aria-labelledby="operations-tab-import"
      >
        <ImportWizard
          v-if="hasImportable"
          :resources="catalog.resources"
          :initial-resource="initialResource"
          @started="onRequested"
          @exported="onRequested"
        />
        <UiEmptyState
          v-else
          title="No tienes recursos para importar"
          description="Pide a un administrador permisos de creación o edición (por ejemplo, en Sedes o Miembros)."
        />
      </section>

      <!-- EXPORTAR -->
      <section
        v-show="!catalogLoading && activeTab === 'export'"
        id="operations-panel-export"
        role="tabpanel"
        aria-labelledby="operations-tab-export"
      >
        <ExportPanel :resources="catalog.resources" :initial-resource="initialResource" @requested="onRequested" />
      </section>

      <!-- HISTORIAL -->
      <section
        v-show="activeTab === 'history'"
        id="operations-panel-history"
        role="tabpanel"
        aria-labelledby="operations-tab-history"
        class="history"
      >
        <div class="history-toolbar">
          <div class="history-filters" role="radiogroup" aria-label="Filtrar historial">
            <button
              v-for="option in HISTORY_FILTERS"
              :key="option.value"
              type="button"
              role="radio"
              class="history-filter"
              :class="{ 'is-active': historyFilter === option.value }"
              :aria-checked="historyFilter === option.value"
              @click="historyFilter = option.value"
            >
              {{ option.label }}
            </button>
          </div>
          <p class="history-hint">Los archivos se conservan 7 días. Solo ves tus propias operaciones.</p>
        </div>

        <div v-if="isLoading" class="history-list" aria-hidden="true">
          <UiCard v-for="n in 3" :key="n">
            <UiSkeleton variant="title" width="40%" />
            <UiSkeleton variant="text" width="70%" />
          </UiCard>
        </div>

        <UiEmptyState
          v-else-if="filteredOperations.length === 0"
          title="Sin operaciones"
          :description="historyFilter === 'all' ? 'Tus importaciones y exportaciones aparecerán aquí.' : 'No hay operaciones de este tipo.'"
        />

        <ul v-else class="history-list" aria-label="Historial de operaciones">
          <OperationHistoryItem
            v-for="operation in filteredOperations"
            :key="operation.id"
            :operation="operation"
            :downloading="downloadingId === operation.id"
            :highlighted="highlightId === operation.id"
            @download="download"
            @retry="retry"
            @remove="remove"
            @import-again="importAgain"
          />
        </ul>
      </section>
    </div>
  </AuthenticatedLayout>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { IconFileExport, IconFileImport, IconHistory } from '@tabler/icons-vue';
import AuthenticatedLayout from '@/layouts/AuthenticatedLayout.vue';
import UiPageHeader from '@/components/ui/UiPageHeader.vue';
import UiTabs from '@/components/ui/UiTabs.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiAlert from '@/components/ui/UiAlert.vue';
import UiEmptyState from '@/components/ui/UiEmptyState.vue';
import UiSkeleton from '@/components/ui/UiSkeleton.vue';
import ImportWizard from '@/components/features/operations/ImportWizard.vue';
import ExportPanel from '@/components/features/operations/ExportPanel.vue';
import OperationHistoryItem from '@/components/features/operations/OperationHistoryItem.vue';
import { operationsService } from '@/services/operations.service';
import { useToast } from '@/composables/useToast';
import { apiErrorMessage } from '@/utils/error';
import { isActive, saveFile } from '@/utils/operations';
import type { Operation, TransferCatalog } from '@/types/operation';

type Tab = 'import' | 'export' | 'history';
type HistoryFilter = 'all' | 'import' | 'export';

const HISTORY_FILTERS: Array<{ value: HistoryFilter; label: string }> = [
  { value: 'all', label: 'Todas' },
  { value: 'import', label: 'Importaciones' },
  { value: 'export', label: 'Exportaciones' },
];

const route = useRoute();
const router = useRouter();
const toast = useToast();

const queryTab = route.query.tab;
const activeTab = ref<Tab>(queryTab === 'export' || queryTab === 'history' ? queryTab : 'import');
const initialResource = typeof route.query.resource === 'string' ? route.query.resource : null;

const catalog = ref<TransferCatalog>({ resources: [], workbook: false });
const catalogLoading = ref(true);
const operations = ref<Operation[]>([]);
const isLoading = ref(true);
const error = ref<string | null>(null);
const downloadingId = ref<string | null>(null);
const highlightId = ref<string | null>(null);
const historyFilter = ref<HistoryFilter>('all');
let pollTimer: ReturnType<typeof setInterval> | undefined;

const activeCount = computed(() => operations.value.filter(isActive).length);
const hasImportable = computed(() => catalog.value.resources.some((r) => (r.data?.modes.length ?? 0) > 0));

const tabs = computed(() => [
  { value: 'import', label: 'Importar', icon: IconFileImport },
  { value: 'export', label: 'Exportar', icon: IconFileExport },
  {
    value: 'history',
    label: 'Historial',
    icon: IconHistory,
    count: activeCount.value > 0 ? `${activeCount.value} en curso` : undefined,
  },
]);

const filteredOperations = computed(() =>
  historyFilter.value === 'all'
    ? operations.value
    : operations.value.filter((op) =>
        historyFilter.value === 'import' ? op.kind === 'import' : op.kind !== 'import',
      ),
);

// La pestaña queda en la URL para poder compartir el enlace o volver.
watch(activeTab, (tab) => {
  void router.replace({ query: { ...route.query, tab } });
});

async function loadCatalog() {
  try {
    catalog.value = await operationsService.catalog();
  } catch (err) {
    error.value = apiErrorMessage(err, 'No se pudo cargar qué puedes importar o exportar');
  } finally {
    catalogLoading.value = false;
  }
}

async function load() {
  try {
    const response = await operationsService.list();
    operations.value = response.data;
  } catch (err) {
    error.value = apiErrorMessage(err, 'No se pudieron cargar las operaciones');
  } finally {
    isLoading.value = false;
  }
}

async function onRequested(operation: Operation) {
  highlightId.value = operation.id;
  activeTab.value = 'history';
  historyFilter.value = 'all';
  await load();
}

async function download(operation: Operation) {
  downloadingId.value = operation.id;
  try {
    const file = await operationsService.download(operation.id);
    saveFile(file.blob, file.filename);
  } catch (err) {
    toast.error(apiErrorMessage(err, 'No se pudo descargar el archivo'));
  } finally {
    downloadingId.value = null;
  }
}

async function retry(operation: Operation) {
  try {
    const created = await operationsService.retry(operation.id);
    toast.success('Generando el archivo de nuevo');
    await onRequested(created);
  } catch (err) {
    toast.error(apiErrorMessage(err, 'No se pudo repetir la exportación'));
  }
}

async function remove(operation: Operation) {
  try {
    await operationsService.remove(operation.id);
    operations.value = operations.value.filter((op) => op.id !== operation.id);
    toast.success('Operación eliminada del historial');
  } catch (err) {
    toast.error(apiErrorMessage(err, 'No se pudo eliminar'));
  }
}

function importAgain(operation: Operation) {
  void router.replace({ query: { tab: 'import', resource: operation.resource } });
  activeTab.value = 'import';
}

onMounted(async () => {
  await Promise.all([loadCatalog(), load()]);
  pollTimer = setInterval(() => {
    if (activeCount.value > 0) void load();
  }, 3000);
});

onBeforeUnmount(() => {
  if (pollTimer) clearInterval(pollTimer);
});
</script>

<style scoped>
.operations-container {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
}

.operations-loading {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.history {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.history-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}

.history-filters {
  display: inline-flex;
  gap: var(--space-1);
  padding: 3px;
  border-radius: var(--radius);
  background: var(--bg-app);
}

.history-filter {
  padding: var(--space-1) var(--space-3);
  border: none;
  border-radius: calc(var(--radius) - 2px);
  background: transparent;
  color: var(--text-muted);
  font: inherit;
  font-size: var(--text-sm);
  cursor: pointer;
}

.history-filter.is-active {
  background: var(--bg-card);
  color: var(--text-main);
  box-shadow: 0 1px 2px rgb(0 0 0 / 8%);
}

.history-filter:focus-visible {
  outline: 2px solid var(--primary);
  outline-offset: 1px;
}

.history-hint {
  margin: 0;
  font-size: var(--text-xs);
  color: var(--text-muted);
}

.history-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  margin: 0;
  padding: 0;
  list-style: none;
}
</style>
