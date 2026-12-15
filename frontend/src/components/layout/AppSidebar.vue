<template>
  <!-- El sidebar usa los eventos de JS para ignorar los parpadeos del DOM -->
  <!-- eslint-disable-next-line vuejs-accessibility/no-static-element-interactions -- los handlers de hover/foco solo expanden el sidebar para revelar las etiquetas; la interacción real vive en los enlaces internos -->
  <aside
    class="sidebar"
    :class="{
      'is-expanded': isSidebarPinned || isSidebarExpanded,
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
    <nav class="sidebar-nav" aria-label="Navegación principal">
      <div v-if="businessSections.length > 1" class="module-switcher">
        <label class="module-switcher-label" for="sidebar-module">Línea de negocio</label>
        <select id="sidebar-module" v-model="selectedSection" class="module-switcher-select">
          <option value="all">Todas</option>
          <option v-for="section in businessSections" :key="section.key" :value="section.key">
            {{ section.label }}
          </option>
        </select>
      </div>
      <template v-for="section in visibleSections" :key="section.key">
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
        <span class="nav-label">Módulos</span>
      </router-link>
      <router-link
        v-if="authStore.isSuperAdmin"
        :to="companyPath('/plans')"
        class="nav-link"
        active-class="active"
      >
        <IconCreditCard :size="22" stroke-width="1.8" />
        <span class="nav-label">Planes</span>
      </router-link>
    </nav>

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
import { computed, ref, watch } from 'vue';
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
} from '@tabler/icons-vue';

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
  padding: var(--space-2) var(--space-3);
  gap: var(--space-3);
}

.sidebar .nav-label {
  opacity: 0;
  width: 0;
  overflow: hidden;
  margin-left: -8px;
  transition: opacity 0.1s ease, width 0s ease 0.15s, margin 0s ease 0.15s;
}

.sidebar.is-expanded .sidebar-bottom .nav-label {
  transition: opacity 0.18s ease 0.1s;
}

/* SIDEBAR NAV */
.sidebar-nav {
  flex: 1;
  display: flex;
  flex-direction: column;
  padding: var(--space-2) 6px;
  gap: 2px;
}

.nav-link {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-3);
  padding: 10px 0;
  border-radius: var(--radius);
  text-decoration: none;
  font-size: var(--text-sm);
  font-weight: 400;
  color: var(--text-muted);
  transition: all 0.15s;
  border: none;
  background: none;
  cursor: pointer;
  width: 100%;
  text-align: left;
  white-space: nowrap;
  min-height: 30px;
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
    padding: var(--space-2) var(--space-3);
    gap: var(--space-3);
  }
}

/* Encabezado de sección: texto al expandir, separador al colapsar. */
.nav-section {
  display: flex;
  align-items: center;
  margin: var(--space-2) var(--space-2) 2px;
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
  margin: var(--space-3) var(--space-3) var(--space-1);
}

.sidebar.is-expanded .nav-section-label,
.sidebar.mobile-open .nav-section-label {
  display: inline;
}

.module-switcher {
  display: none;
  flex-direction: column;
  gap: var(--space-1);
  margin: var(--space-2) var(--space-3) var(--space-3);
  padding-bottom: var(--space-3);
  border-bottom: 1px solid var(--border);
}

.sidebar.is-expanded .module-switcher,
.sidebar.mobile-open .module-switcher {
  display: flex;
}

.module-switcher-label {
  font-size: var(--text-xs);
  color: var(--text-muted);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.module-switcher-select {
  width: 100%;
  padding: var(--space-2);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--bg-app);
  color: var(--text-main);
  font-size: var(--text-sm);
}
</style>
