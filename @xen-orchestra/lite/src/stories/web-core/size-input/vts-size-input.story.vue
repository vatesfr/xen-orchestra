<template>
  <ComponentStory
    v-slot="{ properties }"
    :params="[
      model().type('number | undefined').preset(1610612736).help('Size in bytes'),
      prop('label').str().required().preset('Disk size').widget(),
      prop('units')
        .type('SizeUnit[]')
        .default(`['MiB', 'GiB', 'TiB']`)
        .help('A single unit shows as a suffix instead of a select')
        .widget(object()),
      prop('info').str().widget(),
      prop('warning').type('InputWrapperMessage').widget(object()),
      prop('error').type('InputWrapperMessage').widget(object()),
      prop('required').bool().widget(),
      prop('disabled').bool().widget(),
      prop('disabledReason').str().widget(),
    ]"
  >
    <VtsSizeInput v-bind="properties" />
  </ComponentStory>
</template>

<script lang="ts" setup>
import ComponentStory from '@/components/component-story/ComponentStory.vue'
import { model, prop } from '@/libs/story/story-param.ts'
import { object } from '@/libs/story/story-widget.ts'
import VtsSizeInput from '@core/components/size-input/VtsSizeInput.vue'
</script>
