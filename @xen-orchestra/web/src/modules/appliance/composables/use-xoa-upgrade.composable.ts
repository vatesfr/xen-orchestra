import { useXoaVm } from '@/modules/appliance/composables/use-xoa-vm.composable.ts'
import type { InstallUpdatePayload } from '@/modules/appliance/form/install-update/use-install-update-form.ts'
import { useXoaSnapshotJob } from '@/modules/appliance/jobs/xoa-snapshot.job.ts'
import { useXoaUpgradeJob } from '@/modules/appliance/jobs/xoa-upgrade.job.ts'
import { useXoaPackages } from '@/modules/appliance/remote-resources/use-xoa-packages.ts'
import type { ApplianceUpgrade } from '@/modules/appliance/types/appliance-upgrade.type.ts'
import { useXoTaskCollection } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const UPGRADE_TASK_NAME = 'REST API: upgrade XO appliance'

export function useXoaUpgrade() {
  const { t } = useI18n()

  const { sortedTasks } = useXoTaskCollection()

  const { xoaVm } = useXoaVm()

  const { checkUpdates } = useXoaPackages()

  const { run: runSnapshot, isRunning: isTakingSnapshot, errorMessage: snapshotErrorMessage } = useXoaSnapshotJob(xoaVm)

  const { run: runUpgrade, isRunning: isRunningUpgrade } = useXoaUpgradeJob()

  const upgradeTask = computed(() => {
    return sortedTasks.value.find(task => task.status === 'pending' && task.properties.name === UPGRADE_TASK_NAME)
  })

  const upgrade = computed<ApplianceUpgrade | undefined>(() => {
    if (upgradeTask.value !== undefined) {
      return { phase: 'upgrade', start: upgradeTask.value.start }
    }

    if (isTakingSnapshot.value) {
      return { phase: 'snapshot' }
    }

    if (isRunningUpgrade.value) {
      return { phase: 'upgrade' }
    }

    return undefined
  })

  const isUpgrading = computed(() => upgrade.value !== undefined)

  const upgradeInProgressMessage = computed(() => {
    if (upgrade.value === undefined) {
      return undefined
    }

    return t('job:xoa-upgrade:in-progress')
  })

  function runUpgradeJob() {
    runUpgrade({ detached: true, onSuccess: () => checkUpdates() })
  }

  function startUpgrade(payload: InstallUpdatePayload) {
    if (!payload.snapshot) {
      runUpgradeJob()

      return
    }

    runSnapshot({ detached: true, onSuccess: () => runUpgradeJob() })
  }

  return {
    upgrade,
    isUpgrading,
    upgradeInProgressMessage,
    startUpgrade,
    snapshotErrorMessage,
  }
}
