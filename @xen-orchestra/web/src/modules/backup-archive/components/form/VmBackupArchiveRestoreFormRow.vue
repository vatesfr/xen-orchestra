<template>
  <div class="vm-backup-archive-restore-form-row">
    <slot />
  </div>
</template>

<script lang="ts" setup>
defineSlots<{
  default(): any
}>()
</script>

<style lang="postcss" scoped>
.vm-backup-archive-restore-form-row {
  display: grid;
  grid-template-columns: 1fr;
  gap: 2.4rem;

  & > * {
    width: auto;
  }

  @media (--medium-or-large) {
    grid-template-columns: repeat(2, 1fr);
  }
}
</style>
