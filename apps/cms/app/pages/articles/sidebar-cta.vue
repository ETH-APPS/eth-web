<script setup lang="ts">
definePageMeta({ layout: 'dashboard' })
useHead({ title: 'CTA Sidebar Artikel | ETH Cargo CMS' })
</script>

<template>
  <div class="mx-auto w-full max-w-[1400px] space-y-6">
    <header>
      <p class="text-[11px] font-semibold tracking-[0.16em] text-primary-500">KONTEN · PENGATURAN GLOBAL</p>
      <h1 class="mt-2 text-[28px] leading-tight font-semibold tracking-[-0.04em] text-text-secondary sm:text-[32px]">CTA Sidebar Artikel</h1>
    </header>
    <CmsArticleSidebarCtaForm />
  </div>
</template>