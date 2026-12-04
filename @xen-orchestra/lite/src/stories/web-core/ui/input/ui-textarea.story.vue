<template>
  <ComponentStory
    v-slot="{ properties, settings }"
    :params="[
      model().type('string').preset(''),
      prop('accent').enum('neutral', 'warning', 'danger').required().preset('neutral').widget(),
      prop('disabled').bool().widget(),
      prop('href').str().widget(),
      prop('max-characters').num().help('When used, it will display the character count under the input').widget(),
      prop('placeholder').str().widget(),
      prop('required').bool().widget(),
      prop('disabledReason').str().widget().help('Displayed with a lock icon under the messages when filled'),
      slot(),
      slot('hint'),
      slot('info'),
      slot('message'),
      slot('disabledReason'),
      setting('defaultSlot').widget(text()).preset('Some label'),
      setting('hint').widget(text()).preset('Lorem ipsum dolor sit amet, consectetur adipiscing elit.'),
      setting('info').widget(text()).preset('Lorem ipsum dolor sit amet, consectetur adipiscing elit.'),
      setting('message').widget(text()).preset('Lorem ipsum dolor sit amet, consectetur adipiscing elit.'),
    ]"
  >
    <UiTextarea v-bind="properties">
      {{ settings.defaultSlot }}
      <template v-if="settings.characterLimit" #character-limit>
        <UiCharacterLimit :count="properties.modelValue.length" :max="200" />
      </template>
      <template v-if="settings.hint" #hint>{{ settings.hint }}</template>
      <template v-if="settings.info" #info>{{ settings.info }}</template>
      <template v-if="settings.message" #message>{{ settings.message }}</template>
    </UiTextarea>
  </ComponentStory>
</template>

<script lang="ts" setup>
import ComponentStory from '@/components/component-story/ComponentStory.vue'
import { model, prop, setting, slot } from '@/libs/story/story-param.ts'
import { text } from '@/libs/story/story-widget.ts'
import UiCharacterLimit from '@core/components/ui/character-limit/UiCharacterLimit.vue'
import UiTextarea from '@core/components/ui/text-area/UiTextarea.vue'
</script>
