<template>
  <UiTableCell :capped="!fixedWidth" :class="{ 'fixed-width': fixedWidth }">
    <VtsCollapsedTagsList :tags :accent :icon :expanded="isExpanded" class="vts-tag-cell">
      <template #more="{ hiddenTags }">
        <UiButton
          v-tooltip="isExpanded ? t('action:show-less') : hiddenTags.join(', ')"
          :aria-label="isExpanded ? t('action:show-less') : undefined"
          :aria-expanded="isExpanded"
          accent="brand"
          size="small"
          variant="tertiary"
          class="typo-body-regular-small more"
          @click="toggleExpand()"
        >
          <VtsIcon v-if="isExpanded" size="small" name="fa:minus" />
          <template v-else>{{ t('plus-n', { n: hiddenTags.length }) }}</template>
        </UiButton>
      </template>
    </VtsCollapsedTagsList>
  </UiTableCell>
</template>

<script setup lang="ts">
import VtsCollapsedTagsList from '@core/components/collapsed-tags-list/VtsCollapsedTagsList.vue'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import UiButton from '@core/components/ui/button/UiButton.vue'
import UiTableCell from '@core/components/ui/table-cell/UiTableCell.vue'
import type { TagAccent } from '@core/components/ui/tag/UiTag.vue'
import { vTooltip } from '@core/directives/tooltip.directive.ts'
import type { IconName } from '@core/icons'
import type { MaybeArray } from '@core/types/utility.type.ts'
import { getNonEmptyTags } from '@core/utils/non-empty-tags.util.ts'
import { toArray } from '@core/utils/to-array.utils.ts'
import { useToggle } from '@vueuse/shared'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { tag } = defineProps<{
  tag: MaybeArray<string>
  accent: TagAccent
  icon?: IconName
  fixedWidth?: boolean
}>()

const { t } = useI18n()

const tags = computed(() => getNonEmptyTags(toArray(tag)))

const [isExpanded, toggleExpand] = useToggle()
</script>

<style lang="postcss" scoped>
.fixed-width {
  width: 18rem;
  min-width: 18rem;
  max-width: 18rem;
}

.vts-tag-cell {
  .more {
    margin-inline-start: auto;
  }
}
</style>
