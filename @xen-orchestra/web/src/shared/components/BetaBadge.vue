<template>
  <span class="beta-badge typo-body-bold-small">{{ t('beta') }}</span>
</template>

<script lang="ts" setup>
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
</script>

<style lang="postcss" scoped>
.beta-badge {
  position: relative;
  inset-block-start: -0.6em;
  padding: 0 0.4rem;
  border-radius: 0.4rem;
  color: var(--color-info-txt-base);
  background-color: var(--color-info-background-selected);
}
</style>
