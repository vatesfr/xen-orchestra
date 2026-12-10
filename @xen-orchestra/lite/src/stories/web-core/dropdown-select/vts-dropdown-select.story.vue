<template>
  <ComponentStory
    v-slot="{ properties }"
    :params="[
      prop('options').type('DropdownSelectOption[]').preset(options).required().widget(),
      prop('variant').type('DropdownButtonVariant').enum('primary', 'secondary').preset('primary').required().widget(),
      prop('size').type('DropdownButtonSize').enum('small', 'medium').preset('medium').required().widget(),
      model()
        .preset('day')
        .prop(p => p.str())
        .required()
        .help('Value of the selected option'),
    ]"
  >
    <VtsDropdownSelect v-bind="properties" />
  </ComponentStory>
</template>

<script lang="ts" setup>
import ComponentStory from '@/components/component-story/ComponentStory.vue'
import { model, prop } from '@/libs/story/story-param.ts'
import VtsDropdownSelect, { type DropdownSelectOption } from '@core/components/dropdown-select/VtsDropdownSelect.vue'

const options: DropdownSelectOption<string>[] = [
  { value: 'hour', label: 'Last hour' },
  { value: 'day', label: 'Last day' },
  { value: 'week', label: 'Last week' },
]
</script>
