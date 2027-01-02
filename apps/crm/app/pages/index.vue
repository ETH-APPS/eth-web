<script setup lang="ts">
definePageMeta({
  layout: 'auth',
})
useHead({ title: 'Beranda | ETH Cargo CRM' })
const { user, logout, isLoggingOut } = useAuth()
const logoutError = ref('')

async function handleLogout() {
  logoutError.value = ''
  try { await logout() }
  catch { logoutError.value = 'Belum dapat keluar. Silakan coba kembali.' }
}
</script>

<template>
  <section class="pt-8 text-center" aria-labelledby="crm-title">
    <h1 id="crm-title" class="text-xl font-semibold text-primary-500">
      ETH Cargo CRM
    </h1>
    <p class="mt-4 text-[13px] leading-relaxed text-text-secondary break-words">
      Selamat datang, {{ user?.firstName }}.
      Anda telah masuk ke CRM.
    </p>
    <p class="mx-auto mt-4 max-w-[290px] text-[13px] leading-[1.5] text-text-tertiary sm:max-w-none">
      Dashboard CRM sedang dalam pengembangan.
    </p>
    <p v-if="logoutError" role="alert" class="mt-4 text-xs text-error-600">{{ logoutError }}</p>
    <button
      type="button"
      :disabled="isLoggingOut"
      class="mt-6 min-h-11 w-full rounded-full bg-primary-500 px-4 text-[13px] font-semibold text-white hover:bg-primary-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:opacity-60"
      @click="handleLogout"
    >
      {{ isLoggingOut ? 'Memproses...' : 'Keluar' }}
    </button>
  </section>
</template>
