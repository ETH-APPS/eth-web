<script setup lang="ts">
defineProps<{ message: string }>()
</script>

<template>
  <div role="status" class="mb-5 rounded-lg border border-[#b9e4cc] bg-[#effaf4] px-4 py-3 text-[12px] text-[#187548]">
    <p class="font-semibold">{{ message }}</p>
    <slot />
  </div>
</template>