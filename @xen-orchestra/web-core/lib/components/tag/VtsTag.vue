<template>
  <UiLabelValueTag
    v-if="parsedTag"
    ref="labelValueTag"
    v-tooltip="isLabelValueTagTruncated && value"
    :accent
    :removable
    :truncate="!wrap"
    :wrap
    @remove="emit('remove')"
  >
    <template #term>{{ parsedTag.term }}</template>
    {{ parsedTag.label }}
  </UiLabelValueTag>
  <UiTag
    v-else
    v-tooltip="{ selector: '.value' }"
    :accent
    :icon
    :removable
    :variant
    :class="{ truncate: !wrap }"
    class="vts-tag"
    @remove="emit('remove')"
  >
    <span v-if="isEmpty" class="value empty">{{ t('empty-tag') }}</span>
    <span v-else class="value">{{ value }}</span>
  </UiTag>
</template>

<script lang="ts" setup>
import UiLabelValueTag from '@core/components/ui/tag/UiLabelValueTag.vue'
import UiTag, { type TagAccent } from '@core/components/ui/tag/UiTag.vue'
import { vTooltip } from '@core/directives/tooltip.directive.ts'
import type { IconName } from '@core/icons'
import { hasEllipsis } from '@core/utils/has-ellipsis.util.ts'
import { parseTag } from '@core/utils/parse-tag.util.ts'
import { useResizeObserver } from '@vueuse/core'
import { computed, ref, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'

type TagVariant = 'primary' | 'secondary'

const {
  value,
  accent = 'info',
  variant = 'secondary',
} = defineProps<{
  value: string
  accent?: TagAccent
  variant?: TagVariant
  icon?: IconName
  wrap?: boolean
  removable?: boolean
}>()

const emit = defineEmits<{
  remove: []
}>()

const { t } = useI18n()

const parsedTag = computed(() => parseTag(value))

const isEmpty = computed(() => value.trim() === '')

const labelValueTag = useTemplateRef('labelValueTag')

const labelValueTagElement = computed(() => labelValueTag.value?.$el as HTMLElement | undefined)

const isLabelValueTagTruncated = ref(false)

function updateLabelValueTagTruncation() {
  const element = labelValueTagElement.value

  isLabelValueTagTruncated.value = element !== undefined && [...element.children].some(part => hasEllipsis(part))
}

useResizeObserver(labelValueTagElement, () => updateLabelValueTagTruncation())

watch(
  () => value,
  () => updateLabelValueTagTruncation(),
  { flush: 'post' }
)
</script>

<style lang="postcss" scoped>
.vts-tag {
  &.truncate {
    min-width: 0;

    .value {
      min-width: 0;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }

  .empty {
    font-style: italic;
  }
}
</style>
