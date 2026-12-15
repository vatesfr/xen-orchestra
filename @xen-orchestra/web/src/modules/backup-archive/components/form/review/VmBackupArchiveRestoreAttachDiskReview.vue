<template>
  <BackupJobReviewSection :title="t('attach-a-disk-to-a-running-vm')" @edit="emit('edit')">
    <VtsTabularKeyValueList>
      <VtsTabularKeyValueRow :label="t('disk')">
        <template #value>
          <span class="value-with-icon">
            <VtsIcon size="medium" name="object:vdi" />
            {{ selectedDiskOption?.label }}
            <span v-if="selectedDiskOption?.description !== undefined" class="suffix">
              {{ t('dot-prefix', { value: selectedDiskOption.description }) }}
            </span>
          </span>
        </template>
      </VtsTabularKeyValueRow>
      <VtsTabularKeyValueRow :label="t('target-vm')">
        <template #value>
          <span class="value-with-icon">
            <VtsIcon size="medium" name="object:vm" />
            {{ selectedVm?.name_label }}
            <span v-if="selectedVmPoolName !== undefined" class="suffix">
              {{ t('dot-prefix', { value: selectedVmPoolName }) }}
            </span>
          </span>
        </template>
      </VtsTabularKeyValueRow>
      <VtsTabularKeyValueRow :label="t('served-to')">
        <template #value>
          <span class="value-with-icon">
            <VtsIcon size="medium" name="object:host" />
            {{ vmHost?.name_label }}
          </span>
        </template>
      </VtsTabularKeyValueRow>
      <VtsTabularKeyValueRow :label="t('attached-as')">
        <template #value>
          {{ t('next-free-device-read-only') }}
          <span v-if="nextFreeDevice !== undefined" class="suffix">
            {{ t('dot-prefix', { value: nextFreeDevice }) }}
          </span>
        </template>
      </VtsTabularKeyValueRow>
    </VtsTabularKeyValueList>
    <UiAlert v-if="proxyName !== undefined" accent="warning">
      <I18nT keypath="the-disk-depends-on-proxy" scope="global">
        <template #proxy>
          <strong>{{ proxyName }}</strong>
        </template>
      </I18nT>
    </UiAlert>
  </BackupJobReviewSection>
</template>

<script lang="ts" setup>
import type { RestoreVmBackupArchiveAttachDiskForm } from '@/modules/backup-archive/form/restore/use-restore-vm-backup-archive-attach-disk-form.ts'
import BackupJobReviewSection from '@/modules/backup-job/components/form/review/BackupJobReviewSection.vue'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import VtsTabularKeyValueList from '@core/components/tabular-key-value-list/VtsTabularKeyValueList.vue'
import VtsTabularKeyValueRow from '@core/components/tabular-key-value-row/VtsTabularKeyValueRow.vue'
import UiAlert from '@core/components/ui/alert/UiAlert.vue'
import { I18nT, useI18n } from 'vue-i18n'

const { form } = defineProps<{
  form: RestoreVmBackupArchiveAttachDiskForm
}>()

const emit = defineEmits<{
  edit: []
}>()

const { t } = useI18n()

const { selectedDiskOption, selectedVm, selectedVmPoolName, vmHost, nextFreeDevice, proxyName } = form
</script>

<style lang="postcss" scoped>
.value-with-icon {
  display: flex;
  align-items: center;
  gap: 0.8rem;
}

.suffix {
  color: var(--color-neutral-txt-secondary);
}
</style>
