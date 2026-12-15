<script setup lang="ts">
defineProps<{ open: boolean }>()
</script>

<template>
  <Transition name="height-reveal" @before-leave="element => element.setAttribute('inert', '')">
    <div v-if="open" class="height-reveal">
      <div class="flow-root min-h-0">
        <slot />
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.height-reveal {
  display: grid;
  grid-template-rows: 1fr;
}

@media (prefers-reduced-motion: no-preference) {
  .height-reveal-enter-active,
  .height-reveal-leave-active {
    transition-property: grid-template-rows;
    transition-timing-function: ease-in-out;
  }

  .height-reveal-enter-active > div,
  .height-reveal-leave-active > div {
    overflow: hidden;
  }

  .height-reveal-enter-active {
    transition-duration: 500ms;
  }

  .height-reveal-leave-active {
    transition-duration: 440ms;
  }

  .height-reveal-enter-from,
  .height-reveal-leave-to {
    grid-template-rows: 0fr;
  }
}
</style>