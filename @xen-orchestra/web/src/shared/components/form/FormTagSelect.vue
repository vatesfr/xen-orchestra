<template>
  <VtsInputWrapper :label :message="messages" wrap-message :disabled-reason>
    <VtsTagSelect
      :tags="model"
      :suggestions
      :tag-lock
      :restricted
      class="form-tag-select"
      @save="changes => applyChanges(changes)"
      @close="emit('blur')"
    >
      <template #trigger="{ bindings }">
        <UiInputTag v-bind="bindings" :accent>
          <VtsCollapsedTagsList :tags="sortedTags" accent="brand">
            <template #more="{ hiddenTags }">
              <span v-tooltip="hiddenTags.join(', ')" class="typo-body-regular-small more">
                {{ t('plus-n', { n: hiddenTags.length }) }}
              </span>
            </template>
          </VtsCollapsedTagsList>
        </UiInputTag>
      </template>
    </VtsTagSelect>
  </VtsInputWrapper>
</template>

<script lang="ts" setup>
import { getFormFieldAccent } from '@/shared/utils/form-field-accent.util.ts'
import type { InputWrapperMessage } from '@core/components/input-wrapper/VtsInputWrapper.vue'
import VtsCollapsedTagsList from '@core/components/collapsed-tags-list/VtsCollapsedTagsList.vue'
import VtsInputWrapper from '@core/components/input-wrapper/VtsInputWrapper.vue'
import VtsTagSelect, {
  type TagLock,
  type TagSelectChanges,
  type TagSelectSuggestion,
} from '@core/components/tag-select/VtsTagSelect.vue'
import UiInputTag from '@core/components/ui/input-tag/UiInputTag.vue'
import { vTooltip } from '@core/directives/tooltip.directive.ts'
import { mergeInputWrapperMessages } from '@core/utils/input-wrapper-message.util.ts'
import { sortTags } from '@core/utils/sort-tags.util.ts'
import { applyTagChanges } from '@core/utils/tag-changes.util.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { info, error, edited } = defineProps<{
  label: string
  info?: string
  error?: InputWrapperMessage
  suggestions?: TagSelectSuggestion[]
  tagLock?: TagLock
  edited?: boolean
  restricted?: boolean
  disabledReason?: string
}>()

const emit = defineEmits<{ blur: [] }>()

const model = defineModel<string[]>({ required: true })

const { t } = useI18n()

const sortedTags = computed(() => sortTags(model.value))

const messages = computed(() => mergeInputWrapperMessages(info, error))

const accent = computed(() => getFormFieldAccent(edited))

function applyChanges(changes: TagSelectChanges) {
  model.value = sortTags(applyTagChanges(model.value, changes))
}
</script>

<style lang="postcss" scoped>
.form-tag-select {
  width: 100%;

  .more {
    flex-shrink: 0;
    color: var(--color-brand-txt-base);
  }
}
</style>
