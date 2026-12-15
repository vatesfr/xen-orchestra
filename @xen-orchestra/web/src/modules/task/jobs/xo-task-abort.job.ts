import { xoTaskArg } from '@/modules/task/jobs/xo-task-args.ts'
import type { FrontXoTask } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import { isAbortableBackupRun } from '@/modules/task/utils/xo-task.util.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { useI18n } from 'vue-i18n'

export const useXoTaskAbortJob = defineJob('task.abort', [xoTaskArg], () => {
  const { t } = useI18n()

  return {
    async run(task: FrontXoTask) {
      // `sync` makes a refusal the response, instead of the result of another task
      await fetchPost(`tasks/${task.id}/actions/abort?sync=true`)
    },

    validate(isRunning, task: FrontXoTask | undefined) {
      if (task === undefined) {
        throw new JobError(t('job:task-abort:missing-task'))
      }

      if (isRunning) {
        throw new JobRunningError(t('job:task-abort:in-progress'))
      }

      if (!isAbortableBackupRun(task)) {
        throw new JobError(t('job:task-abort:not-abortable'))
      }

      if (task.status !== 'pending') {
        throw new JobError(t('job:task-abort:ended'))
      }

      if (task.abortionRequestedAt !== undefined) {
        throw new JobError(t('job:task-abort:requested'))
      }
    },
  }
})
