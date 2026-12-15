<template>
  <!-- El sidebar usa los eventos de JS para ignorar los parpadeos del DOM -->
  <!-- eslint-disable-next-line vuejs-accessibility/no-static-element-interactions -- los handlers de hover/foco solo expanden el sidebar para revelar las etiquetas; la interacción real vive en los enlaces internos -->
  <aside
    class="sidebar"
    :class="{
      'is-expanded': isSidebarPinned || isSidebarExpanded || isSectionMenuOpen,
      'mobile-open': isMobileSidebarOpen,
      'is-pinned': isSidebarPinned,
    }"
    @mouseenter="handleMouseEnter"
    @mouseleave="handleMouseLeave"
    @focusin="handleMouseEnter"
    @focusout="handleSidebarFocusOut"
  >
    <button
      class="mobile-close-btn"
      aria-label="Cerrar el menú de navegación"
      @click="closeMobileSidebar"
    >
      <IconX :size="18" stroke-width="1.8" />
    </button>
    <!-- Solo la navegación hace scroll; los desvanecidos avisan que hay más opciones. -->
    <div
      class="sidebar-scroll"
      :class="{ 'has-more-above': canScrollUp, 'has-more-below': canScrollDown }"
    >
      <nav
        ref="navRef"
        class="sidebar-nav"
        aria-label="Navegación principal"
        @scroll.passive="updateScrollHints"
      >
        <!-- Panel primero: no se desplaza al expandir el sidebar. -->
        <template v-for="section in homeSections" :key="section.key">
          <router-link
            v-for="item in section.items"
            :key="item.name"
            :to="companyPath(item.path)"
            class="nav-link"
            :class="{ active: isItemActive(item.path) }"
            :title="item.title"
            active-class="active"
          >
            <component :is="moduleIcon(item.icon)" :size="22" stroke-width="1.8" />
            <span class="nav-label">{{ item.title }}</span>
          </router-link>
        </template>

        <!-- Selector de línea de negocio: mismo patrón que el de organización (topbar). -->
        <div v-if="businessSections.length > 1" class="section-switcher">
          <UiDropdown
            v-model="isSectionMenuOpen"
            align="start"
            label="Filtrar por línea de negocio"
            :min-width="200"
          >
            <template #trigger="{ toggle, triggerAria }">
              <button
                type="button"
                class="section-trigger"
                v-bind="triggerAria"
                :title="`Línea de negocio: ${selectedSectionLabel}`"
                @click="toggle"
              >
                <IconLayoutGrid :size="16" stroke-width="1.8" />
                <span class="section-trigger-name">{{ selectedSectionLabel }}</span>
                <IconArrowsUpDown :size="14" stroke-width="1.8" class="section-arrows" />
              </button>
            </template>

            <template #default="{ close }">
              <p class="dropdown-section-label">Línea de negocio</p>
              <button
                type="button"
                class="dropdown-item"
                :class="{ active: selectedSection === 'all' }"
                role="menuitem"
                @click="selectSection('all'); close()"
              >
                <span>Todas</span>
                <IconCheck v-if="selectedSection === 'all'" class="check-icon" :size="14" />
              </button>
              <div class="dropdown-divider"></div>
              <button
                v-for="section in businessSections"
                :key="section.key"
                type="button"
                class="dropdown-item"
                :class="{ active: selectedSection === section.key }"
                role="menuitem"
                @click="selectSection(section.key); close()"
              >
                <span>{{ section.label }}</span>
                <span class="dropdown-item-count">{{ section.items.length }}</span>
                <IconCheck v-if="selectedSection === section.key" class="check-icon" :size="14" />
              </button>
            </template>
          </UiDropdown>
        </div>

        <template v-for="section in contentSections" :key="section.key">
          <div
            v-if="section.label"
            class="nav-section"
            role="presentation"
          >
            <span class="nav-section-label">{{ section.label }}</span>
          </div>
          <router-link
            v-for="item in section.items"
            :key="item.name"
            :to="companyPath(item.path)"
            class="nav-link"
            :class="{ active: isItemActive(item.path) }"
            :title="item.title"
            active-class="active"
          >
            <component :is="moduleIcon(item.icon)" :size="22" stroke-width="1.8" />
            <span class="nav-label">{{ item.title }}</span>
          </router-link>
        </template>
        <div v-if="authStore.isSuperAdmin" class="nav-section" role="presentation">
          <span class="nav-section-label">Super-admin</span>
        </div>
        <router-link
          v-if="authStore.isSuperAdmin"
          :to="companyPath('/modules')"
          class="nav-link"
          active-class="active"
        >
          <IconPuzzle :size="22" stroke-width="1.8" />
          <span class="nav-label">Plan y módulos</span>
        </router-link>
        <router-link
          v-if="authStore.isSuperAdmin"
          :to="companyPath('/plans')"
          class="nav-link"
          active-class="active"
        >
          <IconCreditCard :size="22" stroke-width="1.8" />
          <span class="nav-label">Catálogo de planes</span>
        </router-link>
      </nav>
    </div>

    <div class="sidebar-bottom">
      <!-- Enlace a la documentación — se abre en pestaña nueva -->
      <a
        href="https://kaleo-docs.pages.dev"
        target="_blank"
        rel="noopener noreferrer"
        class="nav-link docs-link"
        :title="'Documentación'"
      >
        <IconBook :size="22" stroke-width="1.8" />
        <span class="nav-label">Documentación</span>
      </a>
      <button class="nav-link" @click="toggleTheme">
        <IconSun v-if="!isDarkMode" :size="22" stroke-width="1.8" />
        <IconMoon v-else :size="22" stroke-width="1.8" />
        <span class="nav-label">{{ isDarkMode ? 'Claro' : 'Oscuro' }}</span>
      </button>
      <button
        class="nav-link"
        :aria-pressed="isSidebarPinned"
        :title="isSidebarPinned ? 'Dejar de fijar el menú' : 'Fijar el menú'"
        @click="toggleSidebarPinned"
      >
        <IconPin v-if="!isSidebarPinned" :size="22" stroke-width="1.8" />
        <IconPinFilled v-else :size="22" stroke-width="1.8" />
        <span class="nav-label">{{ isSidebarPinned ? 'Fijado' : 'Fijar' }}</span>
      </button>
    </div>
  </aside>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useTheme } from '@/composables/useTheme';
import { useCompanyPath } from '@/composables/useCompanyPath';
import { useSidebar } from '@/composables/useSidebar';
import { useModulesStore } from '@/stores/modules.store';
import { useAuthStore } from '@/stores/auth.store';
import { moduleIcon } from './module-icons';
import { buildSidebarNav, groupSidebarNav } from './sidebar-nav';
import {
  IconPin,
  IconPinFilled,
  IconSun,
  IconMoon,
  IconX,
  IconBook,
  IconPuzzle,
  IconCreditCard,
  IconLayoutGrid,
  IconArrowsUpDown,
  IconCheck,
} from '@tabler/icons-vue';
import UiDropdown from '@/components/ui/UiDropdown.vue';

const route = useRoute();
const { companyPath } = useCompanyPath();
const { isDarkMode, toggleTheme } = useTheme();

/** Marca también rutas hijas (ej. /analyses/:id) como activas. */
function isItemActive(path: string): boolean {
  const base = companyPath(path);
  return Boolean(base) && (route.path === base || route.path.startsWith(`${base}/`));
}
const modulesStore = useModulesStore();
const authStore = useAuthStore();
const selectedSection = ref<'all' | string>('all');

const navItems = computed(() =>
  buildSidebarNav(modulesStore.modules, (code) => authStore.hasPermission(code)),
);
const sections = computed(() => groupSidebarNav(navItems.value, modulesStore.modules));

/** Secciones de negocio (Energía, Construcción…): las que filtra el selector. */
const businessSections = computed(() =>
  sections.value.filter((section) => section.key !== 'home' && section.key !== 'platform'),
);

const isSectionMenuOpen = ref(false);

const selectedSectionLabel = computed(
  () =>
    businessSections.value.find((section) => section.key === selectedSection.value)?.label ??
    'Todas las líneas',
);

function selectSection(key: string) {
  selectedSection.value = key;
}

const visibleSections = computed(() =>
  selectedSection.value === 'all'
    ? sections.value
    : sections.value.filter(
        (section) =>
          section.key === selectedSection.value ||
          section.key === 'home' ||
          section.key === 'platform',
      ),
);

const homeSections = computed(() =>
  visibleSections.value.filter((section) => section.key === 'home'),
);
const contentSections = computed(() =>
  visibleSections.value.filter((section) => section.key !== 'home'),
);

// Al cerrar el menú (teleportado fuera del aside) el puntero puede haber
// quedado fuera: se agenda el colapso como un mouseleave normal.
watch(isSectionMenuOpen, (open) => {
  if (!open) handleMouseLeave();
});

watch(
  businessSections,
  (list) => {
    if (
      selectedSection.value !== 'all' &&
      !list.some((section) => section.key === selectedSection.value)
    ) {
      selectedSection.value = 'all';
    }
  },
  { immediate: true },
);
// --- Scroll de la navegación ---
const navRef = ref<HTMLElement | null>(null);
const canScrollUp = ref(false);
const canScrollDown = ref(false);
let resizeObserver: ResizeObserver | null = null;

/** Muestra el desvanecido solo hacia donde queda contenido oculto. */
function updateScrollHints() {
  const nav = navRef.value;
  if (!nav) return;
  canScrollUp.value = nav.scrollTop > 1;
  canScrollDown.value = nav.scrollTop + nav.clientHeight < nav.scrollHeight - 1;
}

/** Si la página activa quedó abajo, la trae a la vista sin mover el resto. */
function revealActiveLink() {
  navRef.value
    ?.querySelector<HTMLElement>('.nav-link.active')
    ?.scrollIntoView({ block: 'nearest' });
  updateScrollHints();
}

onMounted(() => {
  if (typeof ResizeObserver !== 'undefined' && navRef.value) {
    resizeObserver = new ResizeObserver(updateScrollHints);
    resizeObserver.observe(navRef.value);
  }
  void nextTick(revealActiveLink);
});

onBeforeUnmount(() => resizeObserver?.disconnect());

watch(visibleSections, () => void nextTick(updateScrollHints));
watch(() => route.path, () => void nextTick(revealActiveLink));

const {
  isSidebarExpanded,
  isSidebarPinned,
  isMobileSidebarOpen,
  toggleSidebarPinned,
  closeMobileSidebar,
  handleMouseEnter,
  handleMouseLeave,
  handleSidebarFocusOut,
} = useSidebar();
</script>

<style scoped>
/* SIDEBAR - fixed position */
.sidebar {
  position: fixed;
  top: var(--topbar-height);
  left: 0;
  width: var(--sidebar-collapsed);
  height: calc(100vh - var(--topbar-height));
  height: calc(100dvh - var(--topbar-height));
  background-color: var(--bg-sidebar);
  border-right: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  transition: width 0.22s cubic-bezier(0.4, 0, 0.2, 1), box-shadow 0.22s ease;
  overflow: hidden;
  z-index: 20;
}

/* Estilos de expansión ahora controlados 100% por Vue */
.sidebar.is-expanded {
  width: var(--sidebar-width);
  box-shadow: 4px 0 24px rgba(0, 0, 0, 0.12);
}

.sidebar.is-expanded .nav-label {
  opacity: 1;
  width: auto;
  margin-left: 0;
  transition: opacity 0.18s ease 0.06s;
}

.sidebar.is-expanded .nav-link {
  justify-content: flex-start;
  padding: 9px var(--space-3);
  gap: var(--space-3);
  aspect-ratio: auto;
}

.sidebar .nav-label {
  opacity: 0;
  width: 0;
  overflow: hidden;
  margin-left: 0;
  transition: opacity 0.1s ease, width 0s ease 0.15s, margin 0s ease 0.15s;
}

.sidebar.is-expanded .sidebar-bottom .nav-label {
  transition: opacity 0.18s ease 0.1s;
}

/* SIDEBAR NAV */
.sidebar-scroll {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

/* Desvanecidos superior e inferior: solo cuando hay contenido oculto. */
.sidebar-scroll::before,
.sidebar-scroll::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  height: 36px;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.2s ease;
  z-index: 1;
}

.sidebar-scroll::before {
  top: 0;
  background: linear-gradient(to bottom, var(--bg-sidebar), transparent);
}

.sidebar-scroll::after {
  bottom: 0;
  background: linear-gradient(to top, var(--bg-sidebar) 15%, transparent);
}

.sidebar-scroll.has-more-above::before,
.sidebar-scroll.has-more-below::after {
  opacity: 1;
}

.sidebar-nav {
  min-height: 0;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  /* Colapsado: sin barra visible ni espacio reservado, así el ícono queda
     centrado y el botón conserva su ancho. Se desplaza con la rueda/teclado
     y el desvanecido indica que hay más opciones. */
  scrollbar-width: none;
}

.sidebar-nav::-webkit-scrollbar {
  display: none;
}

/* Expandido: barra fina a la derecha, visible solo con puntero o foco. */
.sidebar.is-expanded .sidebar-nav,
.sidebar.mobile-open .sidebar-nav {
  scrollbar-width: thin;
  scrollbar-color: transparent transparent;
  scrollbar-gutter: stable;
}

.sidebar.is-expanded .sidebar-nav:hover,
.sidebar.is-expanded .sidebar-nav:focus-within,
.sidebar.mobile-open .sidebar-nav:hover,
.sidebar.mobile-open .sidebar-nav:focus-within {
  scrollbar-color: var(--border) transparent;
}

.sidebar.is-expanded .sidebar-nav::-webkit-scrollbar,
.sidebar.mobile-open .sidebar-nav::-webkit-scrollbar {
  display: block;
  width: 4px;
}

.sidebar.is-expanded .sidebar-nav::-webkit-scrollbar-thumb,
.sidebar.mobile-open .sidebar-nav::-webkit-scrollbar-thumb {
  background: transparent;
}

.sidebar.is-expanded .sidebar-nav:hover::-webkit-scrollbar-thumb,
.sidebar.mobile-open .sidebar-nav:hover::-webkit-scrollbar-thumb {
  background: var(--border);
}

@media (prefers-reduced-motion: reduce) {
  .sidebar-scroll::before,
  .sidebar-scroll::after {
    transition: none;
  }
}

.sidebar-nav {
  flex: 1;
  display: flex;
  flex-direction: column;
  /* 6px igual que .sidebar-bottom: íconos de arriba y abajo en el mismo eje. */
  padding: var(--space-2) 6px;
  gap: 2px;
}

.sidebar.is-expanded .sidebar-nav,
.sidebar.mobile-open .sidebar-nav {
  gap: var(--space-1);
}

.nav-link {
  display: flex;
  align-items: center;
  justify-content: center;
  /* Colapsado: alto = ancho (40×40), el resaltado activo/hover es cuadrado. */
  gap: 0;
  padding: 0;
  aspect-ratio: 1;
  border-radius: var(--radius);
  text-decoration: none;
  font-size: var(--text-sm);
  font-weight: 400;
  color: var(--text-muted);
  /* Solo color: animar tamaño hace que el cuadrado se deforme al expandir. */
  transition: color 0.15s, background-color 0.15s;
  border: none;
  background: none;
  cursor: pointer;
  width: 100%;
  text-align: left;
  white-space: nowrap;
}
.nav-link:hover {
  color: var(--text-main);
  background-color: var(--bg-hover);
}
.nav-link.active {
  color: var(--text-main);
  background-color: var(--bg-active);
  font-weight: 500;
}

.sidebar-bottom {
  padding: 6px;
  border-top: 1px solid var(--border);
}

/* El link de docs es un <a> que usa la misma clase nav-link
   pero necesita reset de text-decoration heredada del browser */
.sidebar-bottom .docs-link {
  text-decoration: none;
}
.sidebar-bottom .docs-link:hover {
  color: var(--primary);
  background-color: var(--primary-active);
}

.mobile-close-btn {
  display: none;
}

/* RESPONSIVE */
@media (max-width: 768px) {
  .sidebar .mobile-close-btn {
    display: flex;
    position: absolute;
    top: var(--space-3);
    right: var(--space-3);
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    border: none;
    background: var(--bg-hover);
    color: var(--text-muted);
    cursor: pointer;
    border-radius: var(--radius);
    z-index: 5;
  }
  .sidebar {
    width: var(--sidebar-width);
    transform: translateX(-100%);
    transition: transform 0.25s cubic-bezier(0.4, 0, 0.2, 1);
    box-shadow: none;
  }
  .sidebar.is-expanded {
    width: var(--sidebar-width);
  }
  .sidebar.is-expanded .nav-label {
    opacity: 1;
    width: auto;
    margin-left: 0;
  }
  .sidebar .nav-label {
    opacity: 0;
    width: 0;
  }
  .sidebar.mobile-open {
    transform: translateX(0);
    box-shadow: 4px 0 24px rgba(0,0,0,0.5);
  }
  .sidebar.mobile-open .nav-label {
    opacity: 1;
    width: auto;
    margin-left: 0;
  }
  .sidebar.mobile-open .nav-link {
    justify-content: flex-start;
    padding: 9px var(--space-3);
    gap: var(--space-3);
    aspect-ratio: auto;
  }
}

/* Encabezado de sección: texto al expandir, separador al colapsar. */
.nav-section {
  display: flex;
  align-items: center;
  margin: var(--space-2) var(--space-3);
  min-height: 1px;
  border-top: 1px solid var(--border);
}

.nav-section-label {
  display: none;
  font-size: var(--text-xs);
  font-weight: 500;
  color: var(--text-muted);
  text-transform: uppercase;
  letter-spacing: 0.04em;
  white-space: nowrap;
}

.sidebar.is-expanded .nav-section,
.sidebar.mobile-open .nav-section {
  border-top: none;
  margin: var(--space-4) var(--space-3) var(--space-2);
}

.sidebar.is-expanded .nav-section-label,
.sidebar.mobile-open .nav-section-label {
  display: inline;
}

/* SELECTOR DE LÍNEA DE NEGOCIO
   Mismo lenguaje visual que el switcher de organización (AppTopbar):
   disparador plano con ícono + nombre + flechas, ítems con check. */
.section-switcher {
  display: none;
  margin: var(--space-2) 0 0;
}

.sidebar.is-expanded .section-switcher,
.sidebar.mobile-open .section-switcher {
  display: block;
}

.section-trigger {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  width: 100%;
  height: 32px;
  padding: var(--space-1) var(--space-3);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: none;
  color: var(--text-main);
  font-family: inherit;
  cursor: pointer;
  transition: background-color 0.15s;
  white-space: nowrap;
}

.section-trigger:hover {
  background-color: var(--bg-hover);
}

.section-trigger-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  text-align: left;
  font-size: var(--text-sm);
  font-weight: 500;
}

.section-arrows {
  flex-shrink: 0;
  color: var(--text-light);
}

/* Ítems del menú: copia de los de AppTopbar (estilos scoped en cada uno). */
.dropdown-divider {
  height: 1px;
  background-color: var(--border);
  margin: var(--space-1) 0;
}

.dropdown-item {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  width: 100%;
  padding: var(--space-2) var(--space-3);
  border: none;
  border-radius: var(--radius);
  background: transparent;
  font-family: inherit;
  font-size: var(--text-sm);
  color: var(--text-muted);
  text-align: left;
  white-space: nowrap;
  cursor: pointer;
  transition: all 0.15s;
}

.dropdown-item:hover {
  background-color: var(--bg-hover);
  color: var(--text-main);
}

.dropdown-item.active {
  color: var(--text-main);
  background-color: var(--bg-hover);
}

.dropdown-item-count {
  margin-left: auto;
  font-size: var(--text-xs);
  color: var(--text-light);
}

.dropdown-item-count + .check-icon {
  margin-left: 0;
}

.check-icon {
  margin-left: auto;
  color: var(--primary);
}

.dropdown-section-label {
  margin: 0;
  padding: var(--space-2) var(--space-3);
  font-size: var(--text-xs);
  font-weight: 500;
  color: var(--text-light);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}
</style>
