import TasksList from '@/modules/task/components/list/TasksList.vue'
import { createTestRouter } from '@/test/create-test-router.ts'
import { findStateHeroTypes } from '@/test/find-state-hero-types.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import type { Task } from '@core/components/ui/task-item/UiTaskItem.vue'
import { createTaskItem } from '@core-test/create-task-item.ts'
import { mount } from '@vue/test-utils'

const BACKUP_TASK = createTaskItem({ id: 'backup', name: 'Backup run' })

async function findStates({
  tasks = [BACKUP_TASK],
  filter,
  busy = false,
  hasError = false,
}: { tasks?: Task[]; filter?: string; busy?: boolean; hasError?: boolean } = {}) {
  const router = createTestRouter()
  await router.push({ path: '/tasks', query: filter === undefined ? {} : { 'qb.tasks': filter } })

  return findStateHeroTypes(
    mount(TasksList, { props: { tasks, busy, hasError }, global: createGlobalTestConfig({ router }) })
  )
}

it('shows no state when a task matches the filter of the URL', async () => {
  expect(await findStates({ filter: 'name:backup' })).toEqual([])
})

it('tells when no task matches the filter of the URL', async () => {
  expect(await findStates({ filter: 'name:unknown' })).toEqual(['no-result'])
})

it('tells there is no task rather than no result when the list is empty', async () => {
  expect(await findStates({ tasks: [], filter: 'name:unknown' })).toEqual(['no-data'])
})

it('shows only the busy state while the tasks load', async () => {
  expect(await findStates({ tasks: [], filter: 'name:unknown', busy: true })).toEqual(['busy'])
})

it('shows only the error state when the tasks could not be loaded', async () => {
  expect(await findStates({ tasks: [], filter: 'name:unknown', hasError: true })).toEqual(['error'])
})
