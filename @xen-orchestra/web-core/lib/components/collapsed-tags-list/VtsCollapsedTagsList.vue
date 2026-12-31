<template>
  <div :class="{ expanded }" class="vts-collapsed-tags-list">
    <UiTagsList v-if="expanded" class="tags">
      <VtsTag v-for="tag of tags" :key="tag" :value="tag" :accent :icon />
    </UiTagsList>
    <div v-else ref="container" class="tags">
      <UiTagsList ref="content" nowrap class="list">
        <VtsTag
          v-for="tag of visibleTags"
          :key="tag"
          :value="tag"
          :accent
          :icon
          :class="{ truncatable: tag === truncatableTag }"
          class="tag"
        />
      </UiTagsList>
    </div>
    <slot v-if="expanded || hiddenTags.length > 0" name="more" :hidden-tags />
  </div>
</template>

<script lang="ts" setup>
import VtsTag from '@core/components/tag/VtsTag.vue'
import type { TagAccent } from '@core/components/ui/tag/UiTag.vue'
import UiTagsList from '@core/components/ui/tag/UiTagsList.vue'
import { useCollapseOnOverflow } from '@core/composables/collapse-on-overflow.composable.ts'
import type { IconName } from '@core/icons'
import { computed, useTemplateRef, watch } from 'vue'

const { tags } = defineProps<{
  tags: string[]
  accent: TagAccent
  icon?: IconName
  expanded?: boolean
}>()

defineSlots<{
  more?(props: { hiddenTags: string[] }): any
}>()

const container = useTemplateRef('container')

const content = useTemplateRef('content')

const { collapsedCount, reset } = useCollapseOnOverflow(container, content, () => Math.max(tags.length - 1, 0))

const visibleCount = computed(() => tags.length - collapsedCount.value)

const visibleTags = computed(() => tags.slice(0, visibleCount.value))

const hiddenTags = computed(() => tags.slice(visibleCount.value))

const truncatableTag = computed(() => visibleTags.value.at(-1))

watch(
  () => tags.join(),
  () => reset()
)
</script>

<style lang="postcss" scoped>
.vts-collapsed-tags-list {
  display: flex;
  align-items: center;
  gap: 0.4rem;

  &.expanded {
    align-items: flex-start;
  }

  .tags {
    overflow: hidden;
  }

  .list {
    align-items: center;
    width: max-content;
    max-width: 100%;
  }

  .tag {
    flex-shrink: 0;

    &.truncatable {
      flex: 1 0 8rem;
      max-width: max-content;
    }
  }
}
</style>
