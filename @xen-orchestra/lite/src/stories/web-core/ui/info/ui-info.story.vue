<template>
  <ComponentStory
    v-slot="{ properties, settings }"
    :params="[
      prop('accent')
        .enum('info', 'brand', 'success', 'warning', 'danger', 'muted', 'locked')
        .required()
        .preset('info')
        .widget(),
      prop('wrap').bool().help('Choose if the text should wrap if too long').widget(),
      prop('size')
        .enum('small', 'medium')
        .help('Text size only, the icon is always medium. Defaults to small inside a VtsSidePanel, medium elsewhere')
        .widget(),
      slot(),
      setting('defaultSlot').widget(text()).preset('message'),
    ]"
  >
    <div class="wrapper">
      <UiInfo v-bind="properties">{{ settings.defaultSlot }}</UiInfo>
    </div>
  </ComponentStory>
</template>

<script lang="ts" setup>
import ComponentStory from '@/components/component-story/ComponentStory.vue'
import { prop, setting, slot } from '@/libs/story/story-param.ts'
import { text } from '@/libs/story/story-widget.ts'
import UiInfo from '@core/components/ui/info/UiInfo.vue'
</script>

<style scoped lang="postcss">
.wrapper {
  max-width: 30rem;
}
</style>
