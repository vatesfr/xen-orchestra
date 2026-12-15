<template>
  <div class="vm-backup-archive-restore-review-step">
    <BackupJobReviewSection :title="t('restore-type')" @edit="emit('edit')">
      <VtsTabularKeyValueList>
        <VtsTabularKeyValueRow :label="t('type')">
          <template #value>
            <span class="value-with-icon">
              <VtsIcon v-if="restoreTypeIcon !== undefined" size="medium" :name="restoreTypeIcon" />
              {{ restoreTypeLabel }}
            </span>
          </template>
        </VtsTabularKeyValueRow>
      </VtsTabularKeyValueList>
    </BackupJobReviewSection>
    <slot />
  </div>
</template>

<script lang="ts" setup>
import BackupJobReviewSection from '@/modules/backup-job/components/form/review/BackupJobReviewSection.vue'
import type { IconName } from '@core/icons'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import VtsTabularKeyValueList from '@core/components/tabular-key-value-list/VtsTabularKeyValueList.vue'
import VtsTabularKeyValueRow from '@core/components/tabular-key-value-row/VtsTabularKeyValueRow.vue'
import { useI18n } from 'vue-i18n'

defineProps<{
  restoreTypeLabel: string
  restoreTypeIcon?: IconName
}>()

const emit = defineEmits<{
  edit: []
}>()

defineSlots<{
  default(): any
}>()

const { t } = useI18n()
</script>

<style lang="postcss" scoped>
.vm-backup-archive-restore-review-step {
  display: flex;
  flex-direction: column;
  gap: 2.4rem;

  :deep(.backup-job-review-section .vts-tabular-key-value-list) {
    row-gap: 1.6rem;
  }

  .value-with-icon {
    display: flex;
    align-items: center;
    gap: 0.8rem;
  }
}
</style>
