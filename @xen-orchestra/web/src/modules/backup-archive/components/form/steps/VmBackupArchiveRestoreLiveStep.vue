<template>
  <div class="vm-backup-archive-restore-live-step">
    <div class="section">
      <UiTitle>{{ t('where-to-run') }}</UiTitle>
      <VmBackupArchiveRestoreFormRow>
        <FormSelect v-bind="form.bindings.poolId">
          <template #option="{ option }">
            <VtsDetailedOption :option :details="form.getPoolDetails(option.source)" />
          </template>
        </FormSelect>
        <FormSelect v-bind="form.bindings.hostId" />
      </VmBackupArchiveRestoreFormRow>
      <VmBackupArchiveRestoreFormRow>
        <FormSelect v-bind="form.bindings.cacheSrId" />
      </VmBackupArchiveRestoreFormRow>
    </div>

    <div class="section">
      <UiTitle>
        {{ t('disks') }}
        <template #action>
          <span class="summary typo-body-regular-small">
            <VtsInlineParts separator="bullet">
              <span v-for="part of form.disksSummary.value" :key="part">{{ part }}</span>
            </VtsInlineParts>
          </span>
        </template>
      </UiTitle>
      <VmBackupArchiveRestoreDisksTable
        :rows="form.diskRows.value"
        :action-options="form.diskActionOptions.value"
        :srs="form.cacheStorageRepositories.value"
        :default-sr-label="form.defaultSrLabel.value"
        :read-only-label
        :error="form.bindings.disks.error"
        @select-action="form.setDiskAction"
        @select-sr="form.setDiskSr"
      />
      <UiAlert v-if="form.proxy.value !== undefined" accent="warning">
        {{ t('vm-depends-on-proxy', { vm: form.vmName.value, proxy: form.proxy.value.name }) }}
      </UiAlert>
    </div>

    <div class="section">
      <UiTitle>{{ t('options') }}</UiTitle>
      <VmBackupArchiveRestoreFormCheckbox v-bind="form.bindings.newMacAddresses" />
    </div>
  </div>
</template>

<script lang="ts" setup>
import VmBackupArchiveRestoreDisksTable from '@/modules/backup-archive/components/form/disks/VmBackupArchiveRestoreDisksTable.vue'
import VmBackupArchiveRestoreFormCheckbox from '@/modules/backup-archive/components/form/inputs/VmBackupArchiveRestoreFormCheckbox.vue'
import VmBackupArchiveRestoreFormRow from '@/modules/backup-archive/components/form/VmBackupArchiveRestoreFormRow.vue'
import type { RestoreVmBackupArchiveLiveForm } from '@/modules/backup-archive/form/restore/use-restore-vm-backup-archive-live-form.ts'
import FormSelect from '@/shared/components/form/FormSelect.vue'
import VtsInlineParts from '@core/components/inline-parts/VtsInlineParts.vue'
import VtsDetailedOption from '@core/components/select/VtsDetailedOption.vue'
import UiAlert from '@core/components/ui/alert/UiAlert.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { form } = defineProps<{
  form: RestoreVmBackupArchiveLiveForm
}>()

const { t } = useI18n()

const readOnlyLabel = computed(() =>
  form.proxy.value === undefined
    ? t('from-the-backup')
    : t('from-the-backup-via-proxy', { proxy: form.proxy.value.name })
)
</script>

<style lang="postcss" scoped>
.vm-backup-archive-restore-live-step {
  display: flex;
  flex-direction: column;
  gap: 4.8rem;
  text-align: left;

  .section {
    display: flex;
    flex-direction: column;
    gap: 2.4rem;
  }

  .summary {
    color: var(--color-neutral-txt-secondary);
  }
}
</style>
