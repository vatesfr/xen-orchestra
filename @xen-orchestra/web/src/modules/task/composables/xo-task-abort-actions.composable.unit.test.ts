import { useXoTaskAbortActions } from '@/modules/task/composables/xo-task-abort-actions.composable.ts'
import { useXoTaskAbortJob } from '@/modules/task/jobs/xo-task-abort.job.ts'
import { useXoTaskStopCleanupJob } from '@/modules/task/jobs/xo-task-stop-cleanup.job.ts'
import type { FrontXoTask } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import { fetchPost } from '@/shared/utils/fetch.util.ts'
import { itRunsJobFromAction } from '@/test/action-item-job.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { createTask } from '@/test/create-task.ts'
import { t } from '@/test/i18n.ts'
import { mockOverlay, overlayMock } from '@/test/mock-overlay.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import { nextTick, ref } from 'vue'

const post = mockedExport(fetchPost)

const abortJob = createJobStub(useXoTaskAbortJob)

const stopCleanupJob = createJobStub(useXoTaskStopCleanupJob)

mockOverlay()

beforeEach(() => {
  overlayMock.reset()
  post.mockReset()
  post.mockResolvedValue(undefined)
})

const skipRequested = { message: 'cleanup skip requested', data: { type: 'cleanupSkipRequested' } }
const skipFailed = { message: 'cleanup skip failed', data: { type: 'cleanupSkipFailed' } }

const createRun = (type: string, overrides: Partial<FrontXoTask> = {}) =>
  createTask({
    id: 'run-1' as FrontXoTask['id'],
    abortable: true,
    properties: { name: 'backup run', type, jobName: 'Nightly' },
    ...overrides,
  })

function mountActions(task: FrontXoTask) {
  const taskRef = ref(task)

  return { taskRef, actions: mountComposable(() => useXoTaskAbortActions(taskRef)).wrapper.vm }
}

const getModalOpenings = () => overlayMock.getOverlay().open.mock.calls

describe('a metadata backup run', () => {
  it('cannot be aborted at either level', () => {
    const { actions } = mountActions(createRun('metadataBackup', { abortable: undefined }))

    expect(actions.abortAction).toMatchObject({ disabled: true, hint: t('job:task-abort:not-abortable') })
    expect(actions.stopCleanupAction).toMatchObject({ disabled: true, hint: t('job:task-stop-cleanup:not-abortable') })
  })
})

describe('Abort', () => {
  it('is enabled on a running run whose abort was not requested', () => {
    const { actions } = mountActions(createRun('backup'))

    expect(actions.abortAction).toMatchObject({ label: t('action:abort'), disabled: false, hint: undefined })
  })

  it('is disabled once the abort is requested from another surface, without remounting', async () => {
    const { taskRef, actions } = mountActions(createRun('backup'))

    taskRef.value = { ...taskRef.value, abortionRequestedAt: 1 }
    await nextTick()

    expect(actions.abortAction).toMatchObject({ disabled: true, hint: t('job:task-abort:requested') })
  })

  it('asks for confirmation before sending anything', () => {
    const { actions } = mountActions(createRun('backup'))

    actions.abortAction.onClick?.()

    expect(getModalOpenings()).toMatchObject([[{ props: { skipCleanup: false, isBackupRun: true, name: 'Nightly' } }]])
    expect(post).not.toHaveBeenCalled()
  })

  it('names a run whose job has no name as the other XO 6 views do', () => {
    const { actions } = mountActions(createRun('backup', { properties: { name: 'backup run', type: 'backup' } }))

    actions.abortAction.onClick?.()

    expect(getModalOpenings()).toMatchObject([
      [{ props: { skipCleanup: false, isBackupRun: true, name: t('untitled') } }],
    ])
  })

  it('names the task when it is not a backup run', () => {
    const { actions } = mountActions(createTask({ abortable: true, properties: { name: 'Schedule sequence' } }))

    actions.abortAction.onClick?.()

    expect(getModalOpenings()).toMatchObject([
      [{ props: { skipCleanup: false, isBackupRun: false, name: 'Schedule sequence' } }],
    ])
  })

  it('aborts the run once confirmed', () => {
    const { actions } = mountActions(createRun('backup'))

    actions.abortAction.onClick?.()
    overlayMock.confirmOpened()

    expect(post.mock.calls).toEqual([['tasks/run-1/actions/abort?sync=true']])
  })

  describe('following the state of its job', () => {
    beforeEach(() => {
      abortJob.reset()
    })

    itRunsJobFromAction({
      getAction: () => mountActions(createRun('backup')).actions.abortAction,
      setJobState: abortJob.setState,
      errorMessage: t('job:task-abort:requested'),
    })

    it('is restricted when the job is restricted', () => {
      abortJob.setState({ canRun: false, isRestricted: true })

      expect(mountActions(createRun('backup')).actions.abortAction.restricted).toBe(true)
    })
  })
})

describe('Stop cleanup now', () => {
  it('is disabled before the abort is requested', () => {
    const { actions } = mountActions(createRun('backup'))

    expect(actions.stopCleanupAction).toMatchObject({
      label: t('action:stop-cleanup-now'),
      disabled: true,
      hint: t('job:task-stop-cleanup:abort-first'),
    })
  })

  it('is enabled once the run is aborted, from any surface', () => {
    const { actions } = mountActions(createRun('backup', { abortionRequestedAt: 1 }))

    expect(actions.stopCleanupAction).toMatchObject({ disabled: false, hint: undefined })
  })

  it('is disabled while a skip is requested', () => {
    const { actions } = mountActions(createRun('backup', { abortionRequestedAt: 1, infos: [skipRequested] }))

    expect(actions.stopCleanupAction).toMatchObject({ disabled: true, hint: t('job:task-stop-cleanup:requested') })
  })

  it('is enabled again once the requested skip failed', () => {
    const { actions } = mountActions(
      createRun('backup', { abortionRequestedAt: 1, infos: [skipRequested], warnings: [skipFailed] })
    )

    expect(actions.stopCleanupAction).toMatchObject({ disabled: false, hint: undefined })
  })

  it('asks for confirmation with its warning before sending anything', () => {
    const { actions } = mountActions(createRun('backup', { abortionRequestedAt: 1 }))

    actions.stopCleanupAction.onClick?.()

    expect(getModalOpenings()).toMatchObject([[{ props: { skipCleanup: true, isBackupRun: true, name: 'Nightly' } }]])
    expect(post).not.toHaveBeenCalled()
  })

  it('skips the cleanup of the run once confirmed', () => {
    const { actions } = mountActions(createRun('backup', { abortionRequestedAt: 1 }))

    actions.stopCleanupAction.onClick?.()
    overlayMock.confirmOpened()

    expect(post.mock.calls).toEqual([['tasks/run-1/actions/abort?sync=true', { skipCleanup: true }]])
  })

  describe('following the state of its job', () => {
    beforeEach(() => {
      stopCleanupJob.reset()
    })

    itRunsJobFromAction({
      getAction: () => mountActions(createRun('backup', { abortionRequestedAt: 1 })).actions.stopCleanupAction,
      setJobState: stopCleanupJob.setState,
      errorMessage: t('job:task-stop-cleanup:abort-first'),
    })

    it('is restricted when the job is restricted', () => {
      stopCleanupJob.setState({ canRun: false, isRestricted: true })

      expect(mountActions(createRun('backup', { abortionRequestedAt: 1 })).actions.stopCleanupAction.restricted).toBe(
        true
      )
    })
  })
})
