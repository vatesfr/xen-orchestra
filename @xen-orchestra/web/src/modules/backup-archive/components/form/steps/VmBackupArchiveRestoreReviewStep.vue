<template>
  <div class="vm-backup-archive-restore-review-step">
    <VmBackupArchiveRestoreReviewSection :title="t('restore-type')" @edit="emit('edit')">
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
    </VmBackupArchiveRestoreReviewSection>
    <slot />
  </div>
</template>

<script lang="ts" setup>
import VmBackupArchiveRestoreReviewSection from '@/modules/backup-archive/components/form/review/VmBackupArchiveRestoreReviewSection.vue'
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

  .value-with-icon {
    display: flex;
    align-items: center;
    gap: 0.8rem;
  }
}
</style>
