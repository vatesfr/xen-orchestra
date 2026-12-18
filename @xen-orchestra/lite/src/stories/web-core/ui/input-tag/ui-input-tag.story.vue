<template>
  <ComponentStory
    v-slot="{ properties }"
    :params="[
      prop('accent').enum('neutral', 'success', 'warning', 'danger').required().preset('neutral').widget(),
      prop('disabled').bool().widget(),
      slot().help('Meant to receive the list of tags to display in the field'),
    ]"
  >
    <UiInputTag v-bind="properties">
      <UiTagsList nowrap>
        <UiTag accent="brand" variant="secondary">backup</UiTag>
        <UiTag accent="brand" variant="secondary">production</UiTag>
      </UiTagsList>
    </UiInputTag>
  </ComponentStory>
</template>

<script lang="ts" setup>
import ComponentStory from '@/components/component-story/ComponentStory.vue'
import { prop, slot } from '@/libs/story/story-param.ts'
import UiInputTag from '@core/components/ui/input-tag/UiInputTag.vue'
import UiTag from '@core/components/ui/tag/UiTag.vue'
import UiTagsList from '@core/components/ui/tag/UiTagsList.vue'
</script>
