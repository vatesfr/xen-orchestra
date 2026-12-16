<template>
  <UiCard class="appliance-health-check-card">
    <UiCardTitle>{{ t('appliance:health-check') }}</UiCardTitle>

    <div :class="{ mobile: uiStore.isSmall }" class="under-construction">
      <VtsStateHeroIllustration class="illustration" type="under-construction" />
      <div class="content">
        <div class="title">
          <span class="typo-h3">{{ t('appliance:health-check-not-in-xo-6-yet') }}</span>
          <span class="description typo-body-regular">{{ t('appliance:health-check-building-use-xo-5') }}</span>
        </div>
        <UiLink :href="healthCheckUrl" size="medium">
          {{ t('appliance:open-health-check-in-xo-5') }}
        </UiLink>
      </div>
    </div>
  </UiCard>
</template>

<script lang="ts" setup>
import { useXoRoutes } from '@/shared/remote-resources/use-xo-routes.ts'
import VtsStateHeroIllustration from '@core/components/state-hero/VtsStateHeroIllustration.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiCardTitle from '@core/components/ui/card-title/UiCardTitle.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import { useUiStore } from '@core/stores/ui.store.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()

const uiStore = useUiStore()

const { buildXo5Route } = useXoRoutes()

const healthCheckUrl = computed(() => buildXo5Route('/xoa/support'))
</script>

<style lang="postcss" scoped>
.appliance-health-check-card {
  .under-construction {
    display: flex;
    align-items: center;
    gap: 2.4rem;

    &.mobile {
      flex-direction: column;
    }
  }

  .illustration {
    flex: none;
    width: 14rem;
    height: 14rem;
  }

  .content {
    display: flex;
    flex-direction: column;
    gap: 1.6rem;
    min-width: 0;
  }

  .title {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }

  .description {
    color: var(--color-neutral-txt-secondary);
  }
}
</style>
