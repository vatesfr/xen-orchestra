<template>
  <VtsActionButton
    variant="tertiary"
    accent="brand"
    icon="action:snapshot"
    :busy="isRunning"
    :restricted="isRestricted"
    @click="snapshotJob()"
  >
    {{ t('snapshot') }}
  </VtsActionButton>
</template>

<script lang="ts" setup>
import { useXoVmSnapshotJob } from '@/modules/vm/jobs/xo-vm-snapshot.job.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'
import { IK_CLOSE_MENU } from '@core/utils/injection-keys.util.ts'
import { inject } from 'vue'
import { useI18n } from 'vue-i18n'

const { vm } = defineProps<{
  vm: FrontXoVm
}>()

const { t } = useI18n()

const { run: snapshot, isRunning, isRestricted } = useXoVmSnapshotJob(() => [vm])

const closeMenu = inject(IK_CLOSE_MENU, undefined)

function snapshotJob() {
  snapshot()
  closeMenu?.()
}
</script>
