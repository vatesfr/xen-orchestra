<template>
  <ComponentStory
    v-slot="{ properties }"
    :params="[
      prop('id').required().obj('FormSelectId').preset(id),
      prop('variant').type('DropdownButtonVariant').enum('primary', 'secondary').preset('primary').required().widget(),
      prop('size').type('DropdownButtonSize').enum('small', 'medium').preset('medium').required().widget(),
      prop('icon').type('IconName').widget(),
      slot('label').help('Content of the button, defaults to the label of the selection'),
      slot('before').help('Shown above the options'),
      slot('option').prop('option', 'FormOption').help('Replaces each option'),
    ]"
  >
    <VtsDropdownSelect v-bind="properties" />
  </ComponentStory>
</template>

<script lang="ts" setup>
import ComponentStory from '@/components/component-story/ComponentStory.vue'
import { prop, slot } from '@/libs/story/story-param.ts'
import VtsDropdownSelect from '@core/components/select/VtsDropdownSelect.vue'
import { useFormSelect } from '@core/packages/form-select'
import { ref } from 'vue'

const period = ref('day')

const { id } = useFormSelect(
  [
    { value: 'hour', label: 'Last hour' },
    { value: 'day', label: 'Last day' },
    { value: 'week', label: 'Last week' },
  ],
  { model: period, option: { id: option => option.value, value: 'value' } }
)
</script>
