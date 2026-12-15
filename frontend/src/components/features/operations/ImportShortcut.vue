<template>
  <!-- Atajo a la importación guiada de un recurso (Operaciones → Importar). -->
  <UiButton variant="outline" width="auto" :title="`Importar ${label.toLowerCase()} desde Excel o CSV`" @click="go">
    <IconFileImport :size="16" aria-hidden="true" /> Importar
  </UiButton>
</template>

<script setup lang="ts">
import { useRouter } from 'vue-router';
import { IconFileImport } from '@tabler/icons-vue';
import UiButton from '@/components/ui/UiButton.vue';
import { useCompanyPath } from '@/composables/useCompanyPath';

const props = defineProps<{
  /** Clave del recurso en el catálogo de Operaciones (ej: "branches"). */
  resource: string;
  label: string;
}>();

const router = useRouter();
const { companyPath } = useCompanyPath();

function go() {
  void router.push({ path: companyPath('/operations'), query: { tab: 'import', resource: props.resource } });
}
</script>
