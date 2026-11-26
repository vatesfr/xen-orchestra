<template>
  <ComponentStory
    v-slot="{ properties }"
    :params="[
      model('granularity')
        .preset('seconds')
        .prop(p => p.type('XapiStatsGranularity').enum('seconds', 'minutes', 'hours', 'days'))
        .required()
        .help('Period covered by the stats'),
    ]"
  >
    <VtsStatsPeriodDropdown v-bind="properties" />
  </ComponentStory>
</template>

<script lang="ts" setup>
import ComponentStory from '@/components/component-story/ComponentStory.vue'
import { model } from '@/libs/story/story-param.ts'
import VtsStatsPeriodDropdown from '@core/components/stats-period-dropdown/VtsStatsPeriodDropdown.vue'
</script>
