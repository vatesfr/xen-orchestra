<template>
  <UiModal accent="warning" icon="status:warning-picto" @confirm="emit('confirm')" @dismiss="emit('cancel')">
    <template #title>{{ t('os-updates:upgrade-confirm-title', packageCount) }}</template>

    <template #content>
      <div class="content">
        <VtsCardRowList>
          <VtsCardRowKeyValue>
            <template #key>{{ t('os-updates:packages-to-upgrade') }}</template>
            <template #value>{{ packageCount }}</template>
          </VtsCardRowKeyValue>
          <VtsCardRowKeyValue align-top>
            <template #key>{{ t('os-updates:added-as-dependencies') }}</template>
            <template #value>
              {{ dependencyPackages.length > 0 ? dependencyPackages.join(', ') : t('none') }}
            </template>
          </VtsCardRowKeyValue>
          <VtsCardRowKeyValue>
            <template #key>{{ t('os-updates:download-size') }}</template>
            <template #value>{{ formatSize(downloadSize, 1) }}</template>
          </VtsCardRowKeyValue>
          <VtsCardRowKeyValue>
            <template #key>{{ t('disk-space') }}</template>
            <template #value>{{ diskSpace }}</template>
          </VtsCardRowKeyValue>
        </VtsCardRowList>
        <p v-if="reboot">{{ t('os-updates:upgrade-confirm-reboot') }}</p>
      </div>
    </template>

    <template #buttons>
      <VtsOverlayCancelButton @click="emit('cancel')">{{ t('action:go-back') }}</VtsOverlayCancelButton>
      <VtsOverlayConfirmButton>{{ t('action:upgrade') }}</VtsOverlayConfirmButton>
    </template>
  </UiModal>
</template>

<script lang="ts" setup>
import VtsCardRowKeyValue from '@core/components/card/VtsCardRowKeyValue.vue'
import VtsCardRowList from '@core/components/card/VtsCardRowList.vue'
import VtsOverlayCancelButton from '@core/components/overlay/VtsOverlayCancelButton.vue'
import VtsOverlayConfirmButton from '@core/components/overlay/VtsOverlayConfirmButton.vue'
import UiModal from '@core/components/ui/modal/UiModal.vue'
import { formatSize } from '@core/utils/size.util.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { additionalDiskSpace } = defineProps<{
  /** how many of the packages the user chose (all, the security updates or the selection) get upgraded */
  packageCount: number
  /** the packages the upgrade adds on its own: dependencies, upgraded or newly installed */
  dependencyPackages: string[]
  /** bytes to download */
  downloadSize: number
  /** bytes used on the disk once upgraded, negative when the upgrade frees space */
  additionalDiskSpace: number
  reboot: boolean
}>()

const emit = defineEmits<{
  confirm: []
  cancel: []
}>()

const { t } = useI18n()

const diskSpace = computed(() =>
  additionalDiskSpace < 0
    ? t('os-updates:disk-space-freed', { size: formatSize(-additionalDiskSpace, 1) })
    : t('os-updates:disk-space-used', { size: formatSize(additionalDiskSpace, 1) })
)
</script>

<style lang="postcss" scoped>
.content {
  display: flex;
  flex-direction: column;
  gap: 1.6rem;
  overflow-wrap: anywhere;
}
</style>
