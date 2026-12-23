<script setup lang="ts">
definePageMeta({ layout: 'dashboard' })
useHead({ title: 'Profil | ETH Cargo CMS' })
</script>

<template>
  <div class="mx-auto w-full max-w-[1400px] space-y-6">
    <header>
      <p class="text-[11px] font-semibold tracking-[0.16em] text-primary-500">AKUN</p>
      <h1 class="mt-2 text-[28px] leading-tight font-semibold tracking-[-0.04em] text-text-secondary sm:text-[32px]">Profil</h1>
      <p class="mt-2 text-[13px] leading-6 text-text-tertiary">Perbarui profil akun CMS Anda.</p>
    </header>
    <CmsProfileForm />
  </div>
</template>
