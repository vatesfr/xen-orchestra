import { xoaVmArg } from '@/modules/appliance/jobs/xoa-args.ts'
import { XOA_UPGRADE_SNAPSHOT_NAME } from '@/modules/appliance/utils/xoa-upgrade-snapshot.util.ts'
import type { FrontXoTask } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { isVmOperationPending } from '@/modules/vm/utils/xo-vm.util.ts'
import { useXoTaskUtils } from '@/shared/composables/xo-task-utils.composable.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { VM_OPERATIONS } from '@vates/types'
import { useI18n } from 'vue-i18n'

export const useXoaSnapshotJob = defineJob('xoa.snapshot', [xoaVmArg], () => {
  const { t } = useI18n()
  const { monitorTask } = useXoTaskUtils()

  return {
    // TEMP: until the back end snapshots the XOA VM itself, the generic VM snapshot is used. It does not rotate
    // the upgrade snapshots: restore the rotation wording of `appliance:snapshot-before-install-description` and
    // `appliance:n-upgrade-snapshots-way-back` along with the dedicated route
    async run(xoaVm: FrontXoVm | undefined) {
      if (xoaVm === undefined) {
        throw new JobError(t('job:xoa-snapshot:missing-vm'))
      }

      const { taskId } = await fetchPost<{ taskId: FrontXoTask['id'] }>(`vms/${xoaVm.id}/actions/snapshot`, {
        name_label: XOA_UPGRADE_SNAPSHOT_NAME,
      })

      await monitorTask(taskId)
    },

    validate(isRunning, xoaVm?: FrontXoVm) {
      if (isRunning) {
        throw new JobRunningError(t('job:xoa-snapshot:in-progress'))
      }

      if (xoaVm === undefined) {
        throw new JobError(t('job:xoa-snapshot:missing-vm'))
      }

      if (isVmOperationPending(xoaVm, VM_OPERATIONS.SNAPSHOT)) {
        throw new JobRunningError(t('job:xoa-snapshot:in-progress'))
      }
    },
  }
})
