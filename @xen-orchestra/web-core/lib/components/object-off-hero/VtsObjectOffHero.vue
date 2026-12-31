<template>
  <VtsStateHero class="vts-object-off-hero" format="page" type="offline" size="large" horizontal>
    <div class="texts">
      <span>{{ texts.tagline }}</span>
      <span class="title typo-h1">{{ texts.title }}</span>
      <div class="description typo-body-bold">
        <span>{{ texts.description }}</span>
        <span>{{ texts.action }}</span>
      </div>
    </div>
  </VtsStateHero>
</template>

<script lang="ts" setup>
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

export type ObjectOffHeroType = 'host' | 'vm' | 'paused-vm'

const { type } = defineProps<{
  type: ObjectOffHeroType
}>()

const { t } = useI18n()

const texts = computed(() => {
  switch (type) {
    case 'host':
      return {
        tagline: t('engines-off'),
        title: t('host-off'),
        description: t('host-currently-shutdown'),
        action: t('start-host'),
      }
    case 'paused-vm':
      return {
        tagline: t('all-quiet-launchpad'),
        title: t('vm-currently-paused'),
        description: t('vm-paused'),
        action: t('resume-vm'),
      }
    default:
      return {
        tagline: t('all-quiet-launchpad'),
        title: t('vm-shutdown'),
        description: t('vm-off'),
        action: t('start-vm'),
      }
  }
})
</script>

<style lang="postcss" scoped>
.vts-object-off-hero {
  .texts {
    display: flex;
    flex-direction: column;
    gap: 1.6rem;
  }

  &.horizontal .texts {
    width: 44rem;
  }

  .title {
    color: var(--color-neutral-txt-primary);
  }

  .description {
    display: flex;
    flex-direction: column;
    gap: 1.4rem;
    color: var(--color-neutral-txt-secondary);
  }
}
</style>
