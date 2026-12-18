import TaskAbortActions from '@/modules/task/components/actions/TaskAbortActions.vue'
import { useXoTaskAbortJob } from '@/modules/task/jobs/xo-task-abort.job.ts'
import { useXoTaskStopCleanupJob } from '@/modules/task/jobs/xo-task-stop-cleanup.job.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { createTask } from '@/test/create-task.ts'
import { findTooltipContent } from '@/test/find-tooltip-content.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockOverlay, overlayMock } from '@/test/mock-overlay.ts'
import UiButton from '@core/components/ui/button/UiButton.vue'
import { mount } from '@vue/test-utils'

const abortJob = createJobStub(useXoTaskAbortJob)

const stopCleanupJob = createJobStub(useXoTaskStopCleanupJob)

mockOverlay()

beforeEach(() => {
  abortJob.reset()
  stopCleanupJob.reset()
  overlayMock.reset()
})

const ABORT_MODAL = 0

const STOP_CLEANUP_MODAL = 1

function mountButtons() {
  return mount(TaskAbortActions, {
    props: { task: createTask({ properties: { name: 'backup run', type: 'backup', jobName: 'Nightly' } }) },
    global: createGlobalTestConfig(),
  }).findAllComponents(UiButton)
}

it('offers to abort the run, then to stop its cleanup', () => {
  const buttons = mountButtons().map(button => ({
    label: button.text(),
    icon: button.props('leftIcon'),
    accent: button.props('accent'),
  }))

  expect(buttons).toEqual([
    { label: t('action:abort'), icon: 'action:close-cancel-clear', accent: 'danger' },
    { label: t('action:stop-cleanup-now'), icon: 'fa:stop', accent: 'danger' },
  ])
})

it('asks to confirm the action of the clicked button', async () => {
  const [abortButton, stopCleanupButton] = mountButtons()

  await abortButton.trigger('click')

  expect(overlayMock.getOverlay(ABORT_MODAL).open).toHaveBeenCalledOnce()
  expect(overlayMock.getOverlay(STOP_CLEANUP_MODAL).open).not.toHaveBeenCalled()

  await stopCleanupButton.trigger('click')

  expect(overlayMock.getOverlay(STOP_CLEANUP_MODAL).open).toHaveBeenCalledOnce()
})

it('disables the button, with the reason as tooltip, when its job cannot run', async () => {
  stopCleanupJob.setState({ canRun: false, errorMessage: t('job:task-stop-cleanup:abort-first') })
  const [abortButton, stopCleanupButton] = mountButtons()

  expect(abortButton.props('disabled')).toBe(false)
  expect(stopCleanupButton.props('disabled')).toBe(true)
  expect(await findTooltipContent(stopCleanupButton.element)).toBe(t('job:task-stop-cleanup:abort-first'))
})

it('has no tooltip when its job can run', async () => {
  const [abortButton] = mountButtons()

  expect(await findTooltipContent(abortButton.element)).toBe(false)
})

it('shows the button as busy while its job runs', () => {
  abortJob.setState({ canRun: false, isRunning: true })
  const [abortButton, stopCleanupButton] = mountButtons()

  expect(abortButton.props('busy')).toBe(true)
  expect(stopCleanupButton.props('busy')).toBe(false)
})
