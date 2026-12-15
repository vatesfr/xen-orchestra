<template>
  <div class="vm-backup-archive-restore-export-disk-review">
    <BackupJobReviewSection :title="t('export-a-disk')" @edit="emit('edit')">
      <VtsTabularKeyValueList>
        <VtsTabularKeyValueRow :label="t('disk')">
          <template #value>
            <span class="destination">
              <VtsIcon name="object:vdi" size="medium" />
              {{ diskName }}
              <span v-if="diskSize !== undefined" class="typo-body-regular-small suffix">
                {{ t('dot-prefix', { value: diskSize }) }}
              </span>
            </span>
          </template>
        </VtsTabularKeyValueRow>
        <VtsTabularKeyValueRow :label="t('format')">
          <template #value>
            {{ diskFormatLabel }}
            <span class="typo-body-regular-small suffix">{{ t('dot-prefix', { value: formatHint }) }}</span>
          </template>
        </VtsTabularKeyValueRow>
        <VtsTabularKeyValueRow :label="t('size')">
          <template #value>
            <template v-if="isRawFormat">
              {{ selectedDiskSize === undefined ? t('unknown') : formattedDiskSize }}
            </template>
            <template v-else>
              {{ t('up-to-size', { size: formattedDiskSize }) }}
              <span class="typo-body-regular-small suffix">
                {{ t('dot-prefix', { value: t('depends-on-the-data-and-the-format') }) }}
              </span>
            </template>
          </template>
        </VtsTabularKeyValueRow>
        <VtsTabularKeyValueRow :label="t('destination')">
          <template #value>
            <span class="destination">
              <VtsIcon :name="isDownload ? 'action:download' : 'fa:database'" size="medium" />
              {{ destinationLabel }}
              <span v-if="destinationDetails !== undefined" class="typo-body-regular-small suffix">
                {{ t('dot-prefix', { value: destinationDetails }) }}
              </span>
            </span>
          </template>
        </VtsTabularKeyValueRow>
        <VtsTabularKeyValueRow v-if="isDownload" :label="t('file-name')" :value="fileName" />
        <VtsTabularKeyValueRow v-else :label="t('path')" :value="path" />
      </VtsTabularKeyValueList>
    </BackupJobReviewSection>
  </div>
</template>

<script lang="ts" setup>
import type { RestoreVmBackupArchiveExportDiskForm } from '@/modules/backup-archive/form/restore/use-restore-vm-backup-archive-export-disk-form.ts'
import BackupJobReviewSection from '@/modules/backup-job/components/form/review/BackupJobReviewSection.vue'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import VtsTabularKeyValueList from '@core/components/tabular-key-value-list/VtsTabularKeyValueList.vue'
import VtsTabularKeyValueRow from '@core/components/tabular-key-value-row/VtsTabularKeyValueRow.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { form } = defineProps<{
  form: RestoreVmBackupArchiveExportDiskForm
}>()

const emit = defineEmits<{
  edit: []
}>()

const { t } = useI18n()

const {
  selectedDisk,
  selectedDiskSize,
  formattedDiskSize,
  isRawFormat,
  formatHint,
  formatLabel: diskFormatLabel,
  isDownload,
  destinationLabel,
  destinationDetails,
  fileName,
  path,
} = form

const diskName = computed(() => (selectedDisk.value === undefined ? undefined : form.getDiskName(selectedDisk.value)))

const diskSize = computed(() =>
  selectedDisk.value === undefined ? undefined : form.getFormattedDiskSize(selectedDisk.value)
)
</script>

<style lang="postcss" scoped>
.vm-backup-archive-restore-export-disk-review {
  .destination {
    display: inline-flex;
    align-items: center;
    gap: 0.8rem;
  }

  .suffix {
    color: var(--color-neutral-txt-secondary);
  }
}
</style>
