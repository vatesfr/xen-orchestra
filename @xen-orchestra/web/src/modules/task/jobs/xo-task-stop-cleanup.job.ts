import { xoTaskArg } from '@/modules/task/jobs/xo-task-args.ts'
import { type FrontXoTask, taskFields } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import { isBackupRun, isCleanupSkipRequested } from '@/modules/task/utils/xo-task.util.ts'
import { useJobPrivilegeRequirement } from '@/shared/composables/job-privilege-requirement.composable.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { useI18n } from 'vue-i18n'

export const useXoTaskStopCleanupJob = defineJob('task.stop-cleanup', [xoTaskArg], () => {
  const { t } = useI18n()

  const { requirePrivilege } = useJobPrivilegeRequirement()

  return {
    async run(task: FrontXoTask) {
      await fetchPost(`tasks/${task.id}/actions/abort?sync=true`, { skipCleanup: true })
    },

    validate(isRunning, task: FrontXoTask | undefined) {
      if (isRunning) {
        throw new JobRunningError(t('job:task-stop-cleanup:in-progress'))
      }

      if (task === undefined) {
        throw new JobError(t('job:task-stop-cleanup:missing-task'))
      }

      requirePrivilege({ resource: 'task', action: 'abort', objects: task, knownFields: taskFields })

      // before `abortable`, which a task loses when it ends
      if (task.status !== 'pending') {
        throw new JobError(t('job:task-stop-cleanup:ended'))
      }

      if (!task.abortable || !isBackupRun(task)) {
        throw new JobError(t('job:task-stop-cleanup:not-abortable'))
      }

      if (task.abortionRequestedAt === undefined) {
        throw new JobError(t('job:task-stop-cleanup:abort-first'))
      }

      if (isCleanupSkipRequested(task)) {
        throw new JobError(t('job:task-stop-cleanup:requested'))
      }
    },
  }
})
