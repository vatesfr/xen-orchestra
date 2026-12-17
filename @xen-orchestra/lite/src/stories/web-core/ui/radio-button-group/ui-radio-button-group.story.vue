<template>
  <ComponentStory
    v-slot="{ properties, settings }"
    :params="[
      prop('accent').required().enum('brand', 'warning', 'danger').preset('brand').widget(),
      prop('label').str().widget().preset('Label'),
      prop('info').str().widget().preset('message'),
      prop('vertical').bool().widget(),
      prop('disabled').bool().widget().help('Disables every option of the group'),
      prop('disabledReason').str().widget().help('Displayed with a lock icon under the messages when filled'),
      prop('gap').required().enum('narrow', 'wide').preset('wide').widget(),
      slot().help('Meant to receive a list of radio button components'),
      slot('label').help('Meant to receive a label UiLabel component or another component'),
      slot('info').help('Meant to receive a message info or UiInfo component or another component'),
      slot('disabledReason').help('Meant to receive a UiInfo component or another component'),
      setting('imageRadioButton').widget(boolean()),
    ]"
  >
    <UiRadioButtonGroup v-bind="properties">
      <component
        :is="settings.imageRadioButton === true ? UiImageRadioButton : UiRadioButton"
        v-for="(label, index) in labels"
        :key="index"
        v-model="selectedRadio"
        v-bind="
          imageButtonProps({ ...properties, disabled: undefined, disabledReason: undefined }, settings.imageRadioButton)
        "
        :value="`radio-${index}`"
      >
        {{ label }}
      </component>
    </UiRadioButtonGroup>
  </ComponentStory>
</template>

<script lang="ts" setup>
import ComponentStory from '@/components/component-story/ComponentStory.vue'
import { prop, setting, slot } from '@/libs/story/story-param.ts'
import { boolean } from '@/libs/story/story-widget.ts'
import UiImageRadioButton from '@core/components/ui/image-radio-button/UiImageRadioButton.vue'
import UiRadioButton from '@core/components/ui/radio-button/UiRadioButton.vue'
import UiRadioButtonGroup from '@core/components/ui/radio-button-group/UiRadioButtonGroup.vue'
import { ref } from 'vue'
import imageUrl from '../../../../assets/color-mode-dark.svg'

const selectedRadio = ref('')

const labels = ref(['Label 1', 'Label 2', 'Label 3'])

const imageButtonProps = (properties: any, imageRadioButton: boolean) => {
  if (imageRadioButton) {
    return {
      ...properties,
      src: imageUrl,
      alt: 'image description',
      size: 'medium',
    }
  }
  return properties
}
</script>
