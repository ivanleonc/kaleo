<template>
  <!--
    Aviso para cuentas con el correo sin verificar. No bloquea nada: solo
    recuerda confirmar el correo y permite reenviar el enlace. Se puede
    ocultar durante la sesión del navegador.
  -->
  <div v-if="visible" class="email-banner" role="status">
    <IconMailExclamation :size="18" class="email-banner-icon" aria-hidden="true" />
    <p class="email-banner-text">
      <strong>Confirma tu correo.</strong>
      Te enviamos un enlace a <strong>{{ email }}</strong>. Verificarlo te permite recuperar tu
      cuenta si olvidas la contraseña.
    </p>
    <div class="email-banner-actions">
      <UiButton
        variant="outline"
        size="sm"
        width="auto"
        :loading="isSending"
        :disabled="cooldown > 0"
        @click="resend"
      >
        {{ cooldown > 0 ? `Reenviar en ${cooldown}s` : 'Reenviar correo' }}
      </UiButton>
      <button
        type="button"
        class="email-banner-close"
        aria-label="Ocultar aviso de verificación"
        @click="dismiss"
      >
        <IconX :size="16" aria-hidden="true" />
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue';
import { IconMailExclamation, IconX } from '@tabler/icons-vue';
import UiButton from '@/components/ui/UiButton.vue';
import { useAuthStore } from '@/stores/auth.store';
import { authService } from '@/services/auth.service';
import { useToast } from '@/composables/useToast';
import { apiErrorMessage } from '@/utils/error';
import { STORAGE_KEYS } from '@/utils/storage-keys';

const COOLDOWN_SECONDS = 60;

const authStore = useAuthStore();
const toast = useToast();

const isSending = ref(false);
const cooldown = ref(0);
let timer: ReturnType<typeof setInterval> | null = null;

const dismissedKey = computed(() =>
  authStore.user ? STORAGE_KEYS.emailBannerDismissed(authStore.user.id) : '',
);
const dismissed = ref(readDismissed());

function readDismissed(): boolean {
  try {
    return !!dismissedKey.value && sessionStorage.getItem(dismissedKey.value) === '1';
  } catch {
    return false;
  }
}

const email = computed(() => authStore.user?.email ?? '');

// Con un cambio de correo pendiente el aviso lo da Mi Cuenta, no este banner.
const visible = computed(
  () =>
    !!authStore.user &&
    authStore.user.email_verified === false &&
    !authStore.user.pending_email &&
    !dismissed.value,
);

function startCooldown() {
  cooldown.value = COOLDOWN_SECONDS;
  timer = setInterval(() => {
    cooldown.value -= 1;
    if (cooldown.value <= 0 && timer) {
      clearInterval(timer);
      timer = null;
    }
  }, 1000);
}

async function resend() {
  isSending.value = true;
  try {
    const result = await authService.resendEmailVerification();
    toast.success(`Enviamos un nuevo enlace a ${result.email || email.value}`);
    startCooldown();
  } catch (error) {
    toast.error(apiErrorMessage(error, 'No se pudo reenviar el correo'));
    // Si ya estaba verificado (p. ej. desde otro dispositivo), refresca el perfil.
    void authStore.fetchProfile();
  } finally {
    isSending.value = false;
  }
}

function dismiss() {
  dismissed.value = true;
  try {
    if (dismissedKey.value) sessionStorage.setItem(dismissedKey.value, '1');
  } catch {
    // Sin sessionStorage solo se oculta en esta vista.
  }
}

onUnmounted(() => {
  if (timer) clearInterval(timer);
});
</script>

<style scoped>
.email-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3);
  margin-bottom: var(--space-4);
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--border);
  border-left: 4px solid var(--primary);
  border-radius: var(--radius);
  background: var(--color-primary-light);
  color: var(--text-main);
  font-size: var(--text-sm);
}

.email-banner-icon {
  flex-shrink: 0;
  color: var(--primary);
}

.email-banner-text {
  flex: 1 1 280px;
  margin: 0;
  overflow-wrap: anywhere;
}

.email-banner-actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.email-banner-close {
  display: inline-grid;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: none;
  border-radius: var(--radius);
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
}

.email-banner-close:hover {
  color: var(--text-main);
  background: var(--bg-card);
}

.email-banner-close:focus-visible {
  outline: 2px solid var(--primary);
  outline-offset: 2px;
}
</style>
