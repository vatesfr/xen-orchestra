<template>
  <div class="vm-backup-archive-restore-copy-step">
    <div class="section">
      <UiTitle>{{ t('destination') }}</UiTitle>
      <VmBackupArchiveRestoreFormRow>
        <FormSelect v-bind="form.bindings.poolId">
          <template #option="{ option }">
            <VtsDetailedOption :option :details="form.getPoolDetails(option.source)" />
          </template>
        </FormSelect>
        <FormSelect v-bind="form.bindings.defaultSrId" />
      </VmBackupArchiveRestoreFormRow>

      <div class="disks">
        <div class="disks-header">
          <UiSubtitle>{{ t('disks') }}</UiSubtitle>
          <span v-if="form.diskRows.value.length > 0" class="summary typo-body-regular-small">
            <VtsInlineParts separator="bullet">
              <span v-for="part of form.disksSummary.value" :key="part">{{ part }}</span>
            </VtsInlineParts>
          </span>
        </div>
        <UiAlert v-if="form.snapshotGroups.value.length > 0" accent="info">
          <span class="typo-body-bold">{{ t('snapshots-of-vm-found', { vm: form.vmName.value }) }}</span>
          <template #description>
            <span v-for="group of form.snapshotGroups.value" :key="`${group.sr}:${group.date}`" class="group">
              {{ t('snapshots-found-disks', group) }}
            </span>
            <span class="group">{{ t('snapshots-found-differential-restore') }}</span>
          </template>
        </UiAlert>
        <UiAlert v-if="form.diskRows.value.length === 0" accent="info">
          {{ t('full-backup-every-disk-copied-to-default-storage') }}
        </UiAlert>
        <VmBackupArchiveRestoreDisksTable
          v-else
          :rows="form.diskRows.value"
          :action-options="form.diskActionOptions.value"
          :srs="form.poolStorageRepositories.value"
          :default-sr-label="form.defaultSrLabel.value"
          :read-only-label
          :error="form.bindings.disks.error"
          @select-action="form.setDiskAction"
          @select-sr="form.setDiskSr"
        />
        <UiAlert v-if="form.readOnlyDiskNames.value.length > 0 && form.proxy.value !== undefined" accent="info">
          {{ t('read-only-disks-stay-in-the-backup', { vm: form.vmName.value, proxy: form.proxy.value.name }) }}
        </UiAlert>
      </div>
    </div>

    <div class="section">
      <UiTitle>{{ t('options') }}</UiTitle>
      <VmBackupArchiveRestoreFormCheckbox v-bind="form.bindings.differentialRestore" />
      <VmBackupArchiveRestoreFormCheckbox v-bind="form.bindings.startVm" />
      <VmBackupArchiveRestoreFormCheckbox v-bind="form.bindings.newMacAddresses" />
    </div>
  </div>
</template>

<script lang="ts" setup>
import VmBackupArchiveRestoreDisksTable from '@/modules/backup-archive/components/form/disks/VmBackupArchiveRestoreDisksTable.vue'
import VmBackupArchiveRestoreFormCheckbox from '@/modules/backup-archive/components/form/inputs/VmBackupArchiveRestoreFormCheckbox.vue'
import VmBackupArchiveRestoreFormRow from '@/modules/backup-archive/components/form/VmBackupArchiveRestoreFormRow.vue'
import type { RestoreVmBackupArchiveCopyForm } from '@/modules/backup-archive/form/restore/use-restore-vm-backup-archive-copy-form.ts'
import FormSelect from '@/shared/components/form/FormSelect.vue'
import VtsInlineParts from '@core/components/inline-parts/VtsInlineParts.vue'
import VtsDetailedOption from '@core/components/select/VtsDetailedOption.vue'
import UiAlert from '@core/components/ui/alert/UiAlert.vue'
import UiSubtitle from '@core/components/ui/subtitle/UiSubtitle.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { form } = defineProps<{
  form: RestoreVmBackupArchiveCopyForm
}>()

const { t } = useI18n()

const readOnlyLabel = computed(() =>
  form.proxy.value === undefined
    ? t('from-the-backup')
    : t('from-the-backup-via-proxy', { proxy: form.proxy.value.name })
)
</script>

<style lang="postcss" scoped>
.vm-backup-archive-restore-copy-step {
  display: flex;
  flex-direction: column;
  gap: 4.8rem;
  text-align: left;

  .section {
    display: flex;
    flex-direction: column;
    gap: 2.4rem;
  }

  .disks {
    display: flex;
    flex-direction: column;
    gap: 1.6rem;
  }

  .disks-header {
    display: flex;
    align-items: center;
    gap: 2.4rem;

    .summary {
      margin-inline-start: auto;
      color: var(--color-neutral-txt-secondary);
    }
  }

  .group {
    display: block;
  }
}
</style>
