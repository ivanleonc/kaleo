<template>
  <!--
    Equipo de una sede: quién está asignado y, con permiso, editarlo.
    Explica el efecto real: un miembro con sedes asignadas (salvo Owner/Admin)
    solo ve la información de esas sedes.
  -->
  <UiModal
    v-model="isOpen"
    size="large"
    labelledby="branch-team-title"
    :confirm-on-dirty="true"
    :dirty="isDirty"
  >
    <template #header>
      <h2 id="branch-team-title" class="team-title">Equipo de {{ branch?.name }}</h2>
      <p class="team-subtitle">
        {{ selectedIds.size === 0 ? 'Nadie asignado' : selectedIds.size === 1 ? '1 persona asignada' : `${selectedIds.size} personas asignadas` }}
      </p>
    </template>

    <div class="team-body">
      <UiAlert type="info">
        Quien tenga sedes asignadas solo verá la información de esas sedes, por ejemplo sus
        proyectos. <strong>Owner y Admin</strong> siempre ven todas las sedes, y quien no tenga
        ninguna sede asignada también.
      </UiAlert>

      <UiAlert v-if="error" type="error">{{ error }}</UiAlert>

      <div v-if="loading" class="team-list" aria-hidden="true">
        <div v-for="n in 4" :key="n" class="team-row">
          <UiSkeleton variant="avatar" width="32px" height="32px" />
          <UiSkeleton variant="text" width="50%" />
        </div>
      </div>

      <template v-else-if="canEdit">
        <UiSearchInput v-model="query" placeholder="Buscar por nombre o correo..." />
        <ul class="team-list" aria-label="Miembros de la empresa">
          <li v-for="person in filteredPeople" :key="person.id">
            <label class="team-row is-selectable" :class="{ 'is-selected': selectedIds.has(person.id) }">
              <input
                type="checkbox"
                :checked="selectedIds.has(person.id)"
                @change="toggle(person.id)"
              />
              <UiAvatar :src="person.avatar_url" :name="person.name" size="sm" />
              <span class="team-person">
                <span class="team-name">{{ person.name }}</span>
                <span class="team-email">{{ person.email }}</span>
              </span>
              <span class="team-roles">
                <UiBadge v-for="role in person.roles" :key="role" size="sm" variant="neutral">{{ role }}</UiBadge>
                <span v-if="isAdmin(person.roles)" class="team-hint">Ve todas las sedes</span>
              </span>
            </label>
          </li>
          <li v-if="filteredPeople.length === 0" class="team-empty">
            No encontramos miembros con esa búsqueda.
          </li>
        </ul>
      </template>

      <template v-else>
        <ul v-if="assigned.length" class="team-list" aria-label="Equipo de la sede">
          <li v-for="person in assigned" :key="person.user_id" class="team-row">
            <UiAvatar :src="person.avatar_url" :name="person.name || person.email" size="sm" />
            <span class="team-person">
              <span class="team-name">{{ person.name || person.email }}</span>
              <span class="team-email">{{ person.email }}</span>
            </span>
            <span class="team-roles">
              <UiBadge v-for="role in person.roles" :key="role" size="sm" variant="neutral">{{ role }}</UiBadge>
            </span>
          </li>
        </ul>
        <p v-else class="team-empty">Nadie está asignado a esta sede.</p>
      </template>
    </div>

    <template v-if="canEdit" #footer>
      <span class="team-diff" role="status">{{ diffText }}</span>
      <UiButton variant="ghost" width="auto" @click="isOpen = false">Cancelar</UiButton>
      <UiButton width="auto" :loading="saving" :disabled="!isDirty" @click="save">
        Guardar equipo
      </UiButton>
    </template>
  </UiModal>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import UiModal from '@/components/ui/UiModal.vue';
import UiAlert from '@/components/ui/UiAlert.vue';
import UiAvatar from '@/components/ui/UiAvatar.vue';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiSearchInput from '@/components/ui/UiSearchInput.vue';
import UiSkeleton from '@/components/ui/UiSkeleton.vue';
import { branchService } from '@/services/branch.service';
import { memberService } from '@/services/member.service';
import type { Branch, BranchMember } from '@/types/branch';
import { apiErrorMessage } from '@/utils/error';

const props = defineProps<{
  branch: Branch | null;
  /** Puede editar el equipo (sedes y miembros). */
  canEdit?: boolean;
}>();

const emit = defineEmits<{ saved: [count: number] }>();
const isOpen = defineModel<boolean>({ default: false });

interface Person {
  id: string;
  name: string;
  email: string;
  avatar_url: string | null;
  roles: string[];
}

const loading = ref(false);
const saving = ref(false);
const error = ref<string | null>(null);
const query = ref('');
const assigned = ref<BranchMember[]>([]);
const people = ref<Person[]>([]);
const initialIds = ref<Set<string>>(new Set());
const selectedIds = ref<Set<string>>(new Set());

const isAdmin = (roles: string[]) => roles.some((r) => r === 'Owner' || r === 'Admin');

async function load(branch: Branch) {
  loading.value = true;
  error.value = null;
  query.value = '';
  try {
    const [members, all] = await Promise.all([
      branchService.getBranchMembers(branch.id),
      props.canEdit
        ? memberService.getMembers({ limit: 100, status: 'active', sortBy: 'name', sortDir: 'asc' })
        : Promise.resolve(null),
    ]);
    assigned.value = members;
    initialIds.value = new Set(members.map((m) => m.user_id));
    selectedIds.value = new Set(initialIds.value);
    if (all) {
      people.value = all.data.map((m) => ({
        id: m.id,
        name: m.name || m.email,
        email: m.email,
        avatar_url: m.avatar_url ?? null,
        roles: m.roles ?? [],
      }));
    }
  } catch (err) {
    error.value = apiErrorMessage(err, 'No pudimos cargar el equipo de la sede');
  } finally {
    loading.value = false;
  }
}

watch(
  () => [isOpen.value, props.branch?.id] as const,
  ([open]) => {
    if (open && props.branch) void load(props.branch);
  },
  { immediate: true },
);

/** Asignados primero, luego el resto; filtrados por la búsqueda. */
const filteredPeople = computed(() => {
  const q = query.value.trim().toLowerCase();
  return people.value
    .filter((p) => !q || p.name.toLowerCase().includes(q) || p.email.toLowerCase().includes(q))
    .sort((a, b) => Number(initialIds.value.has(b.id)) - Number(initialIds.value.has(a.id)));
});

function toggle(id: string) {
  const next = new Set(selectedIds.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  selectedIds.value = next;
}

const added = computed(() => [...selectedIds.value].filter((id) => !initialIds.value.has(id)));
const removed = computed(() => [...initialIds.value].filter((id) => !selectedIds.value.has(id)));
const isDirty = computed(() => added.value.length > 0 || removed.value.length > 0);

const diffText = computed(() => {
  const parts: string[] = [];
  if (added.value.length) parts.push(`${added.value.length} por agregar`);
  if (removed.value.length) parts.push(`${removed.value.length} por quitar`);
  return parts.join(' · ');
});

async function save() {
  if (!props.branch) return;
  saving.value = true;
  error.value = null;
  try {
    const result = await branchService.setBranchMembers(props.branch.id, [...selectedIds.value]);
    initialIds.value = new Set(selectedIds.value);
    emit('saved', result.count);
    isOpen.value = false;
  } catch (err) {
    error.value = apiErrorMessage(err, 'No pudimos guardar el equipo de la sede');
  } finally {
    saving.value = false;
  }
}
</script>

<style scoped>
.team-title {
  margin: 0;
  font-size: var(--text-lg);
  font-weight: 600;
  color: var(--text-main);
}

.team-subtitle {
  margin: 2px 0 0;
  font-size: var(--text-sm);
  color: var(--text-muted);
}

.team-body {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.team-list {
  display: flex;
  flex-direction: column;
  max-height: 50vh;
  margin: 0;
  padding: 0;
  overflow-y: auto;
  list-style: none;
  border: 1px solid var(--border);
  border-radius: var(--radius);
}

.team-row {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-2) var(--space-3);
  border-bottom: 1px solid var(--border);
}

.team-list > li:last-child .team-row,
.team-list > li.team-row:last-child {
  border-bottom: none;
}

.team-row.is-selectable {
  cursor: pointer;
}

.team-row.is-selectable:hover {
  background: var(--bg-app);
}

.team-row.is-selected {
  background: var(--color-primary-light);
}

.team-row input {
  width: 16px;
  height: 16px;
  accent-color: var(--primary);
}

.team-person {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
}

.team-name {
  font-size: var(--text-sm);
  font-weight: 500;
  color: var(--text-main);
  overflow-wrap: anywhere;
}

.team-email,
.team-hint {
  font-size: var(--text-xs);
  color: var(--text-muted);
  overflow-wrap: anywhere;
}

.team-roles {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  align-items: center;
  gap: var(--space-1);
}

.team-empty {
  margin: 0;
  padding: var(--space-4);
  font-size: var(--text-sm);
  color: var(--text-muted);
  text-align: center;
}

.team-diff {
  margin-right: auto;
  font-size: var(--text-sm);
  color: var(--text-muted);
}

@media (max-width: 640px) {
  .team-roles {
    display: none;
  }
}
</style>
