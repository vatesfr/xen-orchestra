<template>
  <ComponentStory
    v-slot="{ properties }"
    :params="[
      model('granularity')
        .preset('seconds')
        .prop(p => p.type('XapiStatsGranularity').enum('seconds', 'minutes', 'hours', 'days'))
        .required()
        .help('Period covered by the stats'),
      model('showTotals')
        .preset(false)
        .prop(p => p.bool())
        .required()
        .help('Whether the charts add a total line'),
    ]"
  >
    <VtsStatsToolbar v-bind="properties" />
  </ComponentStory>
</template>

<script lang="ts" setup>
import ComponentStory from '@/components/component-story/ComponentStory.vue'
import { model } from '@/libs/story/story-param.ts'
import VtsStatsToolbar from '@core/components/stats-toolbar/VtsStatsToolbar.vue'
</script>
