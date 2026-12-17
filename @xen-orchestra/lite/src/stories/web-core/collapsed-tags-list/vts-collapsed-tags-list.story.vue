<template>
  <ComponentStory
    v-slot="{ properties }"
    :params="[
      prop('tags').arr('string').required().preset(tags).widget(),
      prop('accent')
        .type('TagAccent')
        .enum('brand', 'info', 'neutral', 'success', 'warning', 'danger', 'muted')
        .required()
        .preset('brand')
        .widget(),
      prop('expanded').bool().widget().help('Lists all the tags on several lines'),
      slot('more').help('Displayed when some tags do not fit or once expanded, with the hidden tags as `hiddenTags`'),
    ]"
  >
    <div class="container">
      <VtsCollapsedTagsList v-bind="properties">
        <template #more="{ hiddenTags }">+{{ hiddenTags.length }}</template>
      </VtsCollapsedTagsList>
    </div>
  </ComponentStory>
</template>

<script lang="ts" setup>
import ComponentStory from '@/components/component-story/ComponentStory.vue'
import { prop, slot } from '@/libs/story/story-param.ts'
import VtsCollapsedTagsList from '@core/components/collapsed-tags-list/VtsCollapsedTagsList.vue'

const tags = ['production', 'env=prod', 'backup', 'web', 'database']
</script>

<style lang="postcss" scoped>
.container {
  width: 30rem;
}
</style>
