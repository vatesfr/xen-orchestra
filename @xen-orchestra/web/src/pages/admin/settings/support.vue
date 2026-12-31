<template>
  <UiHeadBar icon="fa:headset">{{ t('support') }}</UiHeadBar>
  <div class="support" :class="{ mobile: uiStore.isSmall }">
    <ApplianceSupportCard />
  </div>
</template>

<script lang="ts" setup>
import ApplianceSupportCard from '@/modules/appliance/components/support/ApplianceSupportCard.vue'
import UiHeadBar from '@core/components/ui/head-bar/UiHeadBar.vue'
import { useUiStore } from '@core/stores/ui.store.ts'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()

const uiStore = useUiStore()
</script>

<style lang="postcss" scoped>
.support {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.8rem;
  margin: 0.8rem;

  &.mobile {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
