<template>
  <div class="backup-job-form-dynamic-selection">
    <BackupJobFormQueryInput
      v-model="filter"
      :label="t('dynamic-selection-query')"
      :schema
      :error
      required
      @blur="emit('blur')"
    />
    <VtsQueryBuilderPreview v-if="filter !== ''" :filter :schema :items :count-label>
      <template #items>
        <BackupJobFormScopePreviewList :items />
      </template>
    </VtsQueryBuilderPreview>
  </div>
</template>

<script lang="ts" setup>
import BackupJobFormScopePreviewList, {
  type ScopePreviewItem,
} from '@/modules/backup-job/components/form/BackupJobFormScopePreviewList.vue'
import BackupJobFormQueryInput from '@/modules/backup-job/components/form/inputs/BackupJobFormQueryInput.vue'
import type { InputWrapperMessage } from '@core/components/input-wrapper/VtsInputWrapper.vue'
import type { QueryBuilderSchema } from '@core/packages/query-builder/types.ts'
import VtsQueryBuilderPreview from '@core/components/query-builder/VtsQueryBuilderPreview.vue'
import { useI18n } from 'vue-i18n'

defineProps<{
  schema: QueryBuilderSchema
  items: ScopePreviewItem[]
  countLabel: string
  error?: InputWrapperMessage
}>()

const emit = defineEmits<{ blur: [] }>()

const filter = defineModel<string>({ required: true })

const { t } = useI18n()
</script>

<style lang="postcss" scoped>
.backup-job-form-dynamic-selection {
  display: flex;
  flex-direction: column;
  gap: 1.6rem;
}
</style>
