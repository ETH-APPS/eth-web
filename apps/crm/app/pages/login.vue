<script setup lang="ts">
definePageMeta({ layout: 'auth' })
useHead({ title: 'Masuk | ETH Cargo CRM' })

const email = ref('')
const password = ref('')
const showPassword = ref(false)
const errors = reactive({ email: '', password: '' })
const { login, isLoggingIn, loginError } = useAuth()

function validate() {
  errors.email = ''
  errors.password = ''

  if (!email.value.trim()) {
    errors.email = 'Email wajib diisi'
  } else if (!/^\S+@\S+\.\S+$/.test(email.value)) {
    errors.email = 'Format email tidak valid'
  }

  if (!password.value) {
    errors.password = 'Password wajib diisi'
  }

  return !errors.email && !errors.password
}

async function handleSubmit() {
  if (isLoggingIn.value || !validate()) return

  try {
    await login(email.value.trim(), password.value)
    await navigateTo('/')
  } catch {
    // Pesan kegagalan disediakan oleh useAuth.
  }
}
</script>

<template>
  <div class="pt-8">
    <div class="text-center">
      <p class="mb-3 inline-flex rounded-full bg-primary-50 px-3 py-1 text-[11px] font-medium text-primary-600">
        CRM · Operasional
      </p>
      <h1 class="text-xl font-semibold text-primary-500">Masuk</h1>
      <p class="mx-auto mt-2 max-w-[290px] text-[13px] leading-[1.5] text-text-tertiary sm:max-w-none">
        Masukkan email dan kata sandi Anda untuk mengakses CRM ETH Cargo.
      </p>
    </div>

    <form class="mt-6 space-y-4" :aria-busy="isLoggingIn" novalidate @submit.prevent="handleSubmit">
      <p v-if="loginError" role="alert" class="rounded-lg border border-error-600 bg-primary-50 px-3 py-2 text-xs text-error-700">
        {{ loginError }}
      </p>
      <div>
        <label for="email" class="mb-2 block text-[13px] font-medium text-text-secondary">
          Email
        </label>
        <input
          id="email"
          name="email"
          v-model="email"
          type="email"
          autocomplete="email"
          placeholder="Masukkan email anda"
          :aria-invalid="!!errors.email"
          :aria-describedby="errors.email ? 'email-error' : undefined"
          class="h-11 w-full rounded-lg border bg-bg-0 px-3 text-[13px] text-text-secondary outline-none transition placeholder:text-text-disable focus:border-primary-500 focus:ring-2 focus:ring-primary-100"
          :class="errors.email ? 'border-error-600' : 'border-border-200'"
        >
        <p v-if="errors.email" id="email-error" class="mt-1.5 text-xs text-error-600">
          {{ errors.email }}
        </p>
      </div>

      <div>
        <label for="password" class="mb-2 block text-[13px] font-medium text-text-secondary">
          Password
        </label>
        <div class="relative">
          <input
            id="password"
            v-model="password"
            name="password"
            :type="showPassword ? 'text' : 'password'"
            autocomplete="current-password"
            placeholder="Masukkan password anda"
            :aria-invalid="!!errors.password"
            :aria-describedby="errors.password ? 'password-error' : undefined"
            class="h-11 w-full rounded-lg border bg-bg-0 py-2 pr-12 pl-3 text-[13px] text-text-secondary outline-none transition placeholder:text-text-disable focus:border-primary-500 focus:ring-2 focus:ring-primary-100"
            :class="errors.password ? 'border-error-600' : 'border-border-200'"
          >
          <button
            type="button"
            :aria-label="showPassword ? 'Sembunyikan password' : 'Tampilkan password'"
            aria-controls="password"
            :aria-pressed="showPassword"
            class="absolute inset-y-0 right-0 flex min-h-11 w-11 items-center justify-center rounded-lg text-text-tertiary hover:text-primary-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500"
            @click="showPassword = !showPassword"
          >
            <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <template v-if="showPassword">
                <path d="m3 3 18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.2A10.7 10.7 0 0 1 12 5c5.5 0 9 7 9 7a17.5 17.5 0 0 1-3 3.9M6.3 6.3A19.1 19.1 0 0 0 3 12s3.5 7 9 7a10.2 10.2 0 0 0 5.1-1.4" />
              </template>
              <template v-else>
                <path d="M3 12s3.5-7 9-7 9 7 9 7-3.5 7-9 7-9-7-9-7Z" />
                <circle cx="12" cy="12" r="2.5" />
              </template>
            </svg>
          </button>
        </div>
        <p v-if="errors.password" id="password-error" class="mt-1.5 text-xs text-error-600">
          {{ errors.password }}
        </p>
      </div>

      <button
        type="submit"
        :disabled="isLoggingIn"
        class="mt-1 flex min-h-11 w-full items-center justify-center rounded-full bg-primary-500 px-4 text-[13px] font-semibold text-white transition-colors hover:bg-primary-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-60"
      >
        <svg
          v-if="isLoggingIn"
          class="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" class="opacity-25" />
          <path d="M4 12a8 8 0 018-8" stroke="currentColor" stroke-width="4" stroke-linecap="round" class="opacity-75" />
        </svg>
        {{ isLoggingIn ? 'Memproses...' : 'Masuk ke CRM' }}
      </button>
    </form>
    <p class="mt-5 text-center text-[11px] leading-5 text-text-tertiary">
      Akses CRM diberikan oleh tim ETH Cargo.
    </p>
  </div>
</template>
