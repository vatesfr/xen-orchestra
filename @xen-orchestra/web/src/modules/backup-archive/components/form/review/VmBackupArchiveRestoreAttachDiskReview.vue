<template>
  <VmBackupArchiveRestoreReviewSection :title="t('attach-a-disk-to-a-running-vm')" @edit="emit('edit')">
    <VtsTabularKeyValueList>
      <VtsTabularKeyValueRow :label="t('disk')">
        <template #value>
          <span class="value-with-icon">
            <VtsIcon size="medium" name="object:vdi" />
            <VtsInlineParts separator="bullet">
              <span>{{ selectedDiskOption?.label }}</span>
              <span v-if="selectedDiskOption?.description !== undefined" class="secondary">
                {{ selectedDiskOption.description }}
              </span>
            </VtsInlineParts>
          </span>
        </template>
      </VtsTabularKeyValueRow>
      <VtsTabularKeyValueRow :label="t('target-vm')">
        <template #value>
          <span class="value-with-icon">
            <VtsIcon size="medium" name="object:vm" />
            <VtsInlineParts separator="bullet">
              <span>{{ selectedVm?.name_label }}</span>
              <span v-if="selectedVmPoolName !== undefined" class="secondary">{{ selectedVmPoolName }}</span>
            </VtsInlineParts>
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
          <VtsInlineParts separator="bullet">
            <span>{{ t('next-free-device-read-only') }}</span>
            <span v-if="nextFreeDevice !== undefined" class="secondary">{{ nextFreeDevice }}</span>
          </VtsInlineParts>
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
  </VmBackupArchiveRestoreReviewSection>
</template>

<script lang="ts" setup>
import VmBackupArchiveRestoreReviewSection from '@/modules/backup-archive/components/form/review/VmBackupArchiveRestoreReviewSection.vue'
import type { RestoreVmBackupArchiveAttachDiskForm } from '@/modules/backup-archive/form/restore/use-restore-vm-backup-archive-attach-disk-form.ts'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import VtsInlineParts from '@core/components/inline-parts/VtsInlineParts.vue'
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

.secondary {
  color: var(--color-neutral-txt-secondary);
}
</style>
