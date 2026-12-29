<template>
  <ComponentStory
    v-slot="{ properties, settings }"
    :params="[
      prop('accent').type('ButtonAccent').enum('brand', 'warning', 'danger').preset('brand').required().widget(),
      prop('variant')
        .type('ButtonVariant')
        .enum('primary', 'secondary', 'tertiary')
        .preset('primary')
        .required()
        .widget(),
      prop('size').type('ButtonSize').enum('small', 'medium').preset('medium').required().widget(),
      prop('busy').bool().widget(),
      prop('disabled').bool().widget().ctx(),
      prop('restricted').bool().widget(),
      prop('lockIcon').bool().widget(),
      iconProp('leftIcon'),
      iconProp('rightIcon'),
      setting('label').preset('Click me').widget(),
    ]"
    :presets="{
      'Save Button': {
        props: {
          accent: 'brand',
          leftIcon: 'fa:floppy-disk',
        },
        settings: {
          label: 'Save',
        },
      },
      'Delete Button': {
        props: {
          leftIcon: 'fa:trash',
          accent: 'danger',
        },
        settings: {
          label: 'Delete',
        },
      },
    }"
  >
    <UiButton v-bind="properties">{{ settings.label }}</UiButton>
  </ComponentStory>
</template>

<script lang="ts" setup>
import ComponentStory from '@/components/component-story/ComponentStory.vue'
import { iconProp, prop, setting } from '@/libs/story/story-param.ts'
import UiButton from '@core/components/ui/button/UiButton.vue'
</script>
