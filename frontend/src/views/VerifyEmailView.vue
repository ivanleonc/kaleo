<template>
  <AuthLayout>
    <UiCard>
      <template #header>
        <h1 class="auth-title">Verificar correo</h1>
        <p class="auth-description">Estamos confirmando que este correo es tuyo.</p>
      </template>

      <div class="form-body">
        <UiAlert v-if="errorMsg" type="error">{{ errorMsg }}</UiAlert>
        <UiAlert v-if="successMsg" type="success">{{ successMsg }}</UiAlert>
        <div v-if="isLoading" class="verify-loading" aria-label="Verificando">
          <span class="spinner"></span>
          <span>Verificando enlace...</span>
        </div>
      </div>

      <template #footer>
        <UiButton v-if="done" type="button" @click="continueToApp">
          {{ authStore.isAuthenticated ? 'Ir a Kaleo' : 'Ir al inicio de sesión' }}
        </UiButton>

        <p v-if="errorMsg && authStore.isAuthenticated" class="verify-hint">
          Puedes pedir un enlace nuevo desde el aviso en la parte superior de Kaleo o en Mi Cuenta.
        </p>
        <p v-else-if="errorMsg" class="verify-hint">
          Inicia sesión para pedir un enlace nuevo.
        </p>

        <div v-if="!authStore.isAuthenticated" class="auth-footer-links">
          <p><router-link to="/login">Volver al inicio de sesión</router-link></p>
        </div>
      </template>
    </UiCard>
  </AuthLayout>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { authService } from '@/services/auth.service';
import AuthLayout from '@/layouts/AuthLayout.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiAlert from '@/components/ui/UiAlert.vue';
import { apiErrorMessage } from '@/utils/error';
import { useAuthStore } from '@/stores/auth.store';
import { companyPathFor } from '@/utils/tenant';

const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();

const isLoading = ref(true);
const errorMsg = ref('');
const successMsg = ref('');
const done = ref(false);

onMounted(async () => {
  const token = route.query.token as string;
  if (!token) {
    errorMsg.value = 'Enlace de verificación inválido o incompleto.';
    isLoading.value = false;
    done.value = true;
    return;
  }

  try {
    const result = await authService.verifyEmail(token);
    successMsg.value = result.data?.changed
      ? `Listo. Tu correo ahora es ${result.data.email}.`
      : 'Listo. Tu correo quedó verificado.';
    // Con la sesión abierta, actualiza el perfil para quitar el aviso.
    if (authStore.isAuthenticated) await authStore.fetchProfile();
  } catch (error: any) {
    errorMsg.value = apiErrorMessage(error, 'El enlace caducó o es inválido.');
  } finally {
    isLoading.value = false;
    done.value = true;
  }
});

const continueToApp = () => {
  if (!authStore.isAuthenticated) {
    router.push('/login');
    return;
  }
  const tenant = authStore.user?.tenants?.find((t) => t.id === authStore.activeTenantId)
    ?? authStore.user?.tenants?.[0];
  // Sin empresa, el guard de /login lleva al onboarding o al panel según corresponda.
  router.push(companyPathFor(tenant, '/dashboard') || '/login');
};
</script>

<style scoped>
.verify-hint {
  margin: var(--space-2) 0 0;
  font-size: var(--text-sm);
  color: var(--text-muted);
}

.verify-loading {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  color: var(--text-muted);
  font-size: var(--text-sm);
  padding: var(--space-2) 0;
}

.spinner {
  width: 1rem;
  height: 1rem;
  border: 2px solid var(--border);
  border-radius: 50%;
  border-top-color: var(--text-main);
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}
</style>
