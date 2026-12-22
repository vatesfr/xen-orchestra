<template>
  <VmBackupArchiveRestoreReviewSection :title="t('start-now')" @edit="emit('edit')">
    <UiSubtitle>{{ t('where-to-run') }}</UiSubtitle>
    <VtsTabularKeyValueList>
      <VtsTabularKeyValueRow :label="t('pool')">
        <template #value>
          <span class="value-with-icon">
            <VtsIcon size="medium" name="object:pool" />
            {{ form.selectedPool.value?.name_label }}
          </span>
        </template>
      </VtsTabularKeyValueRow>
      <VtsTabularKeyValueRow :label="t('host')">
        <template #value>
          <span class="value-with-icon">
            <VtsIcon size="medium" name="object:host" />
            {{ form.selectedHost.value?.name_label }}
          </span>
        </template>
      </VtsTabularKeyValueRow>
      <VtsTabularKeyValueRow :label="t('cache-storage')">
        <template #value>
          <span class="value-with-icon">
            <VtsIcon size="medium" name="object:sr" />
            {{ form.selectedCacheSr.value?.name_label }}
          </span>
        </template>
      </VtsTabularKeyValueRow>
    </VtsTabularKeyValueList>

    <UiSubtitle>{{ t('disks') }}</UiSubtitle>
    <VtsTabularKeyValueList>
      <VtsTabularKeyValueRow v-for="disk of form.diskSummaries.value" :key="disk.id" :label="disk.name">
        <template #value>
          <VtsInlineParts separator="bullet">
            <span>{{ disk.label }}</span>
            <span v-if="disk.size !== undefined" class="secondary">{{ disk.size }}</span>
          </VtsInlineParts>
        </template>
      </VtsTabularKeyValueRow>
    </VtsTabularKeyValueList>
    <UiAlert v-if="form.proxy.value !== undefined" accent="warning">
      {{ t('vm-depends-on-proxy', { vm: form.vmName.value, proxy: form.proxy.value.name }) }}
    </UiAlert>

    <UiSubtitle>{{ t('options') }}</UiSubtitle>
    <VtsTabularKeyValueList>
      <VtsTabularKeyValueRow :label="t('generate-new-mac-addresses')">
        <template #value>
          <VtsStatus :status="form.formData.newMacAddresses" />
        </template>
      </VtsTabularKeyValueRow>
    </VtsTabularKeyValueList>
  </VmBackupArchiveRestoreReviewSection>
</template>

<script lang="ts" setup>
import VmBackupArchiveRestoreReviewSection from '@/modules/backup-archive/components/form/review/VmBackupArchiveRestoreReviewSection.vue'
import type { RestoreVmBackupArchiveLiveForm } from '@/modules/backup-archive/form/restore/use-restore-vm-backup-archive-live-form.ts'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import VtsInlineParts from '@core/components/inline-parts/VtsInlineParts.vue'
import VtsStatus from '@core/components/status/VtsStatus.vue'
import VtsTabularKeyValueList from '@core/components/tabular-key-value-list/VtsTabularKeyValueList.vue'
import VtsTabularKeyValueRow from '@core/components/tabular-key-value-row/VtsTabularKeyValueRow.vue'
import UiAlert from '@core/components/ui/alert/UiAlert.vue'
import UiSubtitle from '@core/components/ui/subtitle/UiSubtitle.vue'
import { useI18n } from 'vue-i18n'

defineProps<{
  form: RestoreVmBackupArchiveLiveForm
}>()

const emit = defineEmits<{
  edit: []
}>()

const { t } = useI18n()
</script>

<style lang="postcss" scoped>
.value-with-icon {
  display: flex;
  align-items: center;
  gap: 0.8rem;
}

.secondary {
  color: var(--color-neutral-txt-secondary);
}
</style>
