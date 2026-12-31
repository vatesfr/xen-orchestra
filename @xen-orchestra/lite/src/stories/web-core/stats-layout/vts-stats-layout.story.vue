<template>
  <ComponentStory
    v-slot="{ properties, settings }"
    :params="[
      model('granularity')
        .preset('seconds')
        .prop(p => p.type('XapiStatsGranularity').enum('seconds', 'minutes', 'hours', 'days'))
        .required()
        .help('Period covered by the stats'),
      setting('showHero').widget(boolean()).help('Fill the hero slot, as when the object is off'),
      slot().help('Meant to receive a <VtsStatsCharts>'),
      slot('hero').help('Replaces the period selector and the default slot, e.g. with a <VtsObjectOffHero>'),
    ]"
  >
    <VtsStatsLayout v-bind="properties">
      <template v-if="settings.showHero" #hero>
        <VtsObjectOffHero type="vm" />
      </template>
      <div>Charts</div>
    </VtsStatsLayout>
  </ComponentStory>
</template>

<script lang="ts" setup>
import ComponentStory from '@/components/component-story/ComponentStory.vue'
import { model, setting, slot } from '@/libs/story/story-param.ts'
import { boolean } from '@/libs/story/story-widget.ts'
import VtsObjectOffHero from '@core/components/object-off-hero/VtsObjectOffHero.vue'
import VtsStatsLayout from '@core/components/stats-layout/VtsStatsLayout.vue'
</script>
