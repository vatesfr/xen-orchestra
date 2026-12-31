import { useXoTaskAbortJob } from '@/modules/task/jobs/xo-task-abort.job.ts'
import { useXoTaskStopCleanupJob } from '@/modules/task/jobs/xo-task-stop-cleanup.job.ts'
import type { FrontXoTask } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import type { LeafActionItem } from '@core/components/menu/VtsActionsMenu.vue'
import { useOverlay } from '@core/packages/overlay/use-overlay.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { computed, type MaybeRefOrGetter } from 'vue'
import { useI18n } from 'vue-i18n'

export function useXoTaskAbortActions(rawTask: MaybeRefOrGetter<FrontXoTask | undefined>) {
  const task = toComputed(rawTask)

  const { t } = useI18n()

  const {
    run: abort,
    canRun: canAbort,
    isRunning: isAborting,
    errorMessage: abortErrorMessage,
    isRestricted: isAbortRestricted,
  } = useXoTaskAbortJob(task)

  const {
    run: stopCleanup,
    canRun: canStopCleanup,
    isRunning: isStoppingCleanup,
    errorMessage: stopCleanupErrorMessage,
    isRestricted: isStopCleanupRestricted,
  } = useXoTaskStopCleanupJob(task)

  const jobName = computed(() => {
    const name = task.value?.properties.jobName

    return typeof name === 'string' && name !== '' ? name : t('untitled')
  })

  const { open: openAbortModal } = useOverlay({
    component: () => import('@/modules/task/components/modal/TaskAbortModal.vue'),
    events: {
      onConfirm: true,
      onCancel: true,
    },
  })

  const abortAction = computed(
    (): LeafActionItem => ({
      label: t('action:abort'),
      icon: 'action:close-cancel-clear',
      onClick: () =>
        openAbortModal({
          props: { skipCleanup: false, jobName: jobName.value },
          events: { onConfirm: () => abort({ detached: true }) },
        }),
      disabled: !canAbort.value,
      busy: isAborting.value,
      hint: abortErrorMessage.value,
      restricted: isAbortRestricted.value,
    })
  )

  const stopCleanupAction = computed(
    (): LeafActionItem => ({
      label: t('action:stop-cleanup-now'),
      icon: 'fa:stop',
      onClick: () =>
        openAbortModal({
          props: { skipCleanup: true, jobName: jobName.value },
          events: { onConfirm: () => stopCleanup({ detached: true }) },
        }),
      disabled: !canStopCleanup.value,
      busy: isStoppingCleanup.value,
      hint: stopCleanupErrorMessage.value,
      restricted: isStopCleanupRestricted.value,
    })
  )

  return { abortAction, stopCleanupAction }
}
