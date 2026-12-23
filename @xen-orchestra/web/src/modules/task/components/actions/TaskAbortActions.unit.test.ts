import TaskAbortButton from '@/modules/task/components/actions/abort/TaskAbortButton.vue'
import TaskStopCleanupButton from '@/modules/task/components/actions/stop-cleanup/TaskStopCleanupButton.vue'
import TaskAbortActions from '@/modules/task/components/actions/TaskAbortActions.vue'
import { useXoTaskAbortJob } from '@/modules/task/jobs/xo-task-abort.job.ts'
import { useXoTaskStopCleanupJob } from '@/modules/task/jobs/xo-task-stop-cleanup.job.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { createTask } from '@/test/create-task.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'
import { mount } from '@vue/test-utils'

const jobs = [createJobStub(useXoTaskAbortJob), createJobStub(useXoTaskStopCleanupJob)]

beforeEach(() => {
  jobs.forEach(job => job.reset())
})

it('offers to abort the run, then to stop its cleanup', () => {
  const task = createTask({ properties: { name: 'backup run', type: 'backup' } })

  const wrapper = mount(TaskAbortActions, { props: { task }, global: createGlobalTestConfig() })

  expect(wrapper.findAllComponents(VtsActionButton).map(button => button.text())).toEqual([
    t('action:abort'),
    t('action:stop-cleanup-now'),
  ])
  expect(wrapper.getComponent(TaskAbortButton).props('task')).toEqual(task)
  expect(wrapper.getComponent(TaskStopCleanupButton).props('task')).toEqual(task)
})

it('only offers to abort a task that is not a backup run', () => {
  const task = createTask({ abortable: true, properties: { name: 'Schedule sequence' } })

  const wrapper = mount(TaskAbortActions, { props: { task }, global: createGlobalTestConfig() })

  expect(wrapper.findAllComponents(VtsActionButton).map(button => button.text())).toEqual([t('action:abort')])
})
