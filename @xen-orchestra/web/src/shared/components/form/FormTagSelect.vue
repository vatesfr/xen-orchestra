<template>
  <VtsInputWrapper :label>
    <VtsTagSelect
      :tags="model"
      :suggestions
      auto-save
      class="form-tag-select"
      @save="changes => applyChanges(changes)"
      @close="emit('blur')"
    >
      <template #trigger>
        <UiInputTag :accent>
          <div ref="container" class="tags">
            <UiTagsList ref="content" nowrap class="list">
              <VtsTag
                v-for="tag of visibleTags"
                :key="tag"
                :value="tag"
                :class="{ truncatable: tag === truncatableTag }"
                accent="brand"
                class="tag"
              />
            </UiTagsList>
          </div>
          <!-- A span and not a button like in `VtsTagCell`: it is inside the button of the field -->
          <span v-if="hiddenTags.length > 0" v-tooltip="hiddenTags.join(', ')" class="typo-body-regular-small more">
            {{ t('plus-n', { n: hiddenTags.length }) }}
          </span>
        </UiInputTag>
      </template>
    </VtsTagSelect>
  </VtsInputWrapper>
</template>

<script lang="ts" setup>
import VtsInputWrapper from '@core/components/input-wrapper/VtsInputWrapper.vue'
import VtsTag from '@core/components/tag/VtsTag.vue'
import VtsTagSelect, {
  type TagSelectChanges,
  type TagSelectSuggestion,
} from '@core/components/tag-select/VtsTagSelect.vue'
import UiInputTag from '@core/components/ui/input-tag/UiInputTag.vue'
import UiTagsList from '@core/components/ui/tag/UiTagsList.vue'
import { useCollapseOnOverflow } from '@core/composables/collapse-on-overflow.composable.ts'
import { vTooltip } from '@core/directives/tooltip.directive.ts'
import { sortTags } from '@core/utils/sort-tags.util.ts'
import { computed, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'

const { edited } = defineProps<{
  label: string
  suggestions?: TagSelectSuggestion[]
  edited?: boolean
}>()

// The tag select is the field: the user leaves it when it closes
const emit = defineEmits<{ blur: [] }>()

const model = defineModel<string[]>({ required: true })

const { t } = useI18n()

const sortedTags = computed(() => sortTags(model.value))

const accent = computed(() => (edited ? 'success' : 'neutral'))

const container = useTemplateRef('container')

const content = useTemplateRef('content')

const { collapsedCount, reset } = useCollapseOnOverflow(container, content, () =>
  Math.max(sortedTags.value.length - 1, 0)
)

const visibleCount = computed(() => sortedTags.value.length - collapsedCount.value)

const visibleTags = computed(() => sortedTags.value.slice(0, visibleCount.value))

const hiddenTags = computed(() => sortedTags.value.slice(visibleCount.value))

const truncatableTag = computed(() => visibleTags.value.at(-1))

watch(
  () => sortedTags.value.join(),
  () => reset()
)

function applyChanges({ added, removed }: TagSelectChanges) {
  // Sorted, so the tags compare equal to the initial ones whatever the order of the changes
  model.value = sortTags([...model.value.filter(tag => !removed.includes(tag)), ...added])
}
</script>

<style lang="postcss" scoped>
.form-tag-select {
  width: 100%;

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

  .more {
    flex-shrink: 0;
    color: var(--color-brand-txt-base);
  }
}
</style>
