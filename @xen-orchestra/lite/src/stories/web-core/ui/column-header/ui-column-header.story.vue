<template>
  <ComponentStory
    v-slot="{ properties, settings }"
    :params="[
      prop('interactive').required().bool().widget(),
      prop('selected').bool().widget().help('Only for an interactive header'),
      prop('disabled').bool().widget().ctx().help('Only for an interactive header'),
      iconProp().help('Only for an interactive header'),
      prop('buttonAttrs').obj().help('Attributes of the button of an interactive header, `onClick` included'),
      slot(),
      setting('defaultSlotContent').preset('VM description').widget(text()).help('Content for default slot'),
    ]"
  >
    <table>
      <thead>
        <tr>
          <UiColumnHeader v-bind="properties">
            {{ settings.defaultSlotContent }}
          </UiColumnHeader>
        </tr>
      </thead>
    </table>
  </ComponentStory>
</template>

<script lang="ts" setup>
import ComponentStory from '@/components/component-story/ComponentStory.vue'
import { iconProp, prop, setting, slot } from '@/libs/story/story-param.ts'
import { text } from '@/libs/story/story-widget.ts'
import UiColumnHeader from '@core/components/ui/column-header/UiColumnHeader.vue'
</script>
