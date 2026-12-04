<script setup lang="ts">
import { Toaster } from 'vue-sonner'
</script>

<template>
  <NuxtRouteAnnouncer />

  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>

  <Toaster
    class="cms-toaster"
    theme="light"
    position="top-center"
    :duration="4500"
    :visible-toasts="3"
    :offset="24"
    :mobile-offset="16"
    :gap="8"
    :style="{ '--width': 'min(380px, calc(100vw - 32px))' }"
    :toast-options="{ closeButtonAriaLabel: 'Tutup notifikasi' }"
    container-aria-label="Notifikasi CMS"
    close-button
  />
</template>
