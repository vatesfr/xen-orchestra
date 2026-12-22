import TaskStopCleanupButton from '@/modules/task/components/actions/stop-cleanup/TaskStopCleanupButton.vue'
import { useXoTaskAbortJob } from '@/modules/task/jobs/xo-task-abort.job.ts'
import { useXoTaskStopCleanupJob } from '@/modules/task/jobs/xo-task-stop-cleanup.job.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { createTask } from '@/test/create-task.ts'
import { findTooltipContent } from '@/test/find-tooltip-content.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockOverlay, overlayMock } from '@/test/mock-overlay.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'
import { mount } from '@vue/test-utils'

const abortJob = createJobStub(useXoTaskAbortJob)

const stopCleanupJob = createJobStub(useXoTaskStopCleanupJob)

mockOverlay()

beforeEach(() => {
  abortJob.reset()
  stopCleanupJob.reset()
  overlayMock.reset()
})

function mountButton() {
  return mount(TaskStopCleanupButton, {
    props: {
      task: createTask({
        abortionRequestedAt: 1,
        properties: { name: 'backup run', type: 'backup', jobName: 'Nightly' },
      }),
    },
    global: createGlobalTestConfig(),
  }).getComponent(VtsActionButton)
}

it('offers to stop the cleanup of the run', () => {
  const button = mountButton()

  expect(button.text()).toBe(t('action:stop-cleanup-now'))
  expect(button.props('icon')).toBe('fa:stop')
  expect(button.props('accent')).toBe('danger')
})

it('asks to confirm the stop of the cleanup when clicked', async () => {
  await mountButton().trigger('click')

  expect(overlayMock.getOverlay().open.mock.calls).toMatchObject([
    [{ props: { skipCleanup: true, isBackupRun: true, name: 'Nightly' } }],
  ])
})

it('disables the button, with the reason as tooltip, when the stop of the cleanup cannot run', async () => {
  stopCleanupJob.setState({ canRun: false, errorMessage: t('job:task-stop-cleanup:abort-first') })
  const button = mountButton()

  expect(button.props('disabled')).toBe(true)
  expect(await findTooltipContent(button.element)).toBe(t('job:task-stop-cleanup:abort-first'))
})

it('has no tooltip when the stop of the cleanup can run', async () => {
  expect(await findTooltipContent(mountButton().element)).toBe(false)
})

it('shows the button as busy while the stop of the cleanup runs', () => {
  stopCleanupJob.setState({ canRun: false, isRunning: true })

  expect(mountButton().props('busy')).toBe(true)
})

it('is restricted when the job is restricted', () => {
  stopCleanupJob.setState({ canRun: false, isRestricted: true })

  expect(mountButton().props('restricted')).toBe(true)
})
