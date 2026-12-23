import { xoTaskArg } from '@/modules/task/jobs/xo-task-args.ts'
import { type FrontXoTask, taskFields } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import { isBackupRun } from '@/modules/task/utils/xo-task.util.ts'
import { useJobPrivilegeRequirement } from '@/shared/composables/job-privilege-requirement.composable.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { defineJob, JobError, JobRunningError } from '@core/packages/job'
import { useI18n } from 'vue-i18n'

export const useXoTaskAbortJob = defineJob('task.abort', [xoTaskArg], () => {
  const { t } = useI18n()

  const { requirePrivilege } = useJobPrivilegeRequirement()

  return {
    async run(task: FrontXoTask) {
      // `sync` makes a refusal the response, instead of the result of another task
      await fetchPost(`tasks/${task.id}/actions/abort?sync=true`)
    },

    validate(isRunning, task: FrontXoTask | undefined) {
      if (isRunning) {
        throw new JobRunningError(t('job:task-abort:in-progress'))
      }

      if (task === undefined) {
        throw new JobError(t('job:task-abort:missing-task'))
      }

      requirePrivilege({ resource: 'task', action: 'abort', objects: task, knownFields: taskFields })

      // before `abortable`, which a task loses when it ends
      if (task.status !== 'pending') {
        throw new JobError(t('job:task-abort:ended'))
      }

      if (!task.abortable) {
        throw new JobError(
          isBackupRun(task) ? t('job:task-abort:not-abortable') : t('job:task-abort:not-abortable:task')
        )
      }

      if (task.abortionRequestedAt !== undefined) {
        throw new JobError(isBackupRun(task) ? t('job:task-abort:requested') : t('job:task-abort:requested:task'))
      }
    },
  }
})
