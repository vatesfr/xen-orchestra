<template>
  <VtsActionButton
    variant="tertiary"
    accent="brand"
    :busy="isSnapshotting"
    icon="fa:camera"
    @click="snapshotVm({ detached: true })"
  >
    {{ t('snapshot') }}
  </VtsActionButton>
</template>

<script lang="ts" setup>
import { useVmSnapshotJob } from '@/jobs/vm-snapshot.job.ts'
import type { XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'
import { useI18n } from 'vue-i18n'

const { vm } = defineProps<{
  vm: XenApiVm
}>()

const { t } = useI18n()

const { run: snapshotVm, isRunning: isSnapshotting } = useVmSnapshotJob(() => [vm])
</script>
