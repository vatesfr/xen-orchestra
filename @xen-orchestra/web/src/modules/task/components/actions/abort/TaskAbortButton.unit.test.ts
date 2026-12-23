import TaskAbortButton from '@/modules/task/components/actions/abort/TaskAbortButton.vue'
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
  return mount(TaskAbortButton, {
    props: { task: createTask({ properties: { name: 'backup run', type: 'backup', jobName: 'Nightly' } }) },
    global: createGlobalTestConfig(),
  }).getComponent(VtsActionButton)
}

it('offers to abort the run', () => {
  const button = mountButton()

  expect(button.text()).toBe(t('action:abort'))
  expect(button.props('icon')).toBe('action:close-cancel-clear')
  expect(button.props('accent')).toBe('danger')
})

it('asks to confirm the abort when clicked', async () => {
  await mountButton().trigger('click')

  expect(overlayMock.getOverlay().open.mock.calls).toMatchObject([
    [{ props: { skipCleanup: false, isBackupRun: true, name: 'Nightly' } }],
  ])
})

it('disables the button, with the reason as tooltip, when the abort cannot run', async () => {
  abortJob.setState({ canRun: false, errorMessage: t('job:task-abort:requested') })
  const button = mountButton()

  expect(button.props('disabled')).toBe(true)
  expect(await findTooltipContent(button.element)).toBe(t('job:task-abort:requested'))
})

it('has no tooltip when the abort can run', async () => {
  expect(await findTooltipContent(mountButton().element)).toBe(false)
})

it('shows the button as busy while the abort runs', () => {
  abortJob.setState({ canRun: false, isRunning: true })

  expect(mountButton().props('busy')).toBe(true)
})

it('is restricted when the job is restricted', () => {
  abortJob.setState({ canRun: false, isRestricted: true })

  expect(mountButton().props('restricted')).toBe(true)
})
