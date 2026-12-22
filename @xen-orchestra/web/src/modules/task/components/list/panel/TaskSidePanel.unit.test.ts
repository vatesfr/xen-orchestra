import TaskAbortActions from '@/modules/task/components/actions/TaskAbortActions.vue'
import TaskSidePanel from '@/modules/task/components/list/panel/TaskSidePanel.vue'
import type { FrontXoTask } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import { createTask } from '@/test/create-task.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { mockXoTaskCollection, taskCollectionMock } from '@/test/mock-xo-task-collection.ts'
import { mount } from '@vue/test-utils'

mockXoTaskCollection()

beforeEach(() => {
  taskCollectionMock.reset()
})

const createRun = (type: string, overrides: Partial<FrontXoTask> = {}) =>
  createTask({ properties: { name: 'backup run', type }, ...overrides })

function mountSidePanel(task?: FrontXoTask) {
  return mount(TaskSidePanel, {
    props: { task },
    global: createGlobalTestConfig({
      stubs: {
        TaskAbortActions: true,
        TaskErrorsCard: true,
        TaskInfosCard: true,
        TaskObjectsCard: true,
        TaskPropertiesCard: true,
        TaskQuickInfosCard: true,
        TaskWarningsCard: true,
      },
    }),
  })
}

it.each([
  ['VM backup', createRun('backup')],
  ['mirror backup', createRun('mirrorBackup')],
  ['metadata backup', createRun('metadataBackup')],
])('offers the abort actions on the running run of a %s job, abortable or not', (_, task) => {
  expect(mountSidePanel(task).getComponent(TaskAbortActions).props('task')).toEqual(task)
})

it('offers the abort actions on a running abortable task that is not a backup run', () => {
  const task = createTask({ abortable: true, properties: { name: 'Schedule sequence' } })

  expect(mountSidePanel(task).getComponent(TaskAbortActions).props('task')).toEqual(task)
})

it.each([
  ['a subtask of a run', createTask({ properties: { name: 'backup VM' } })],
  ['another task that is not abortable', createTask({ properties: { name: 'REST API: abort task' } })],
  ['an ended run', createRun('backup', { status: 'interrupted', end: 1, abortionRequestedAt: 1 })],
  [
    'an ended task that is still marked abortable',
    createTask({ abortable: true, status: 'success', end: 1, properties: { name: 'Schedule sequence' } }),
  ],
])('offers no abort action on %s', (_, task) => {
  expect(mountSidePanel(task).findComponent(TaskAbortActions).exists()).toBe(false)
})

it('offers no abort action without selected task', () => {
  expect(mountSidePanel().findComponent(TaskAbortActions).exists()).toBe(false)
})
