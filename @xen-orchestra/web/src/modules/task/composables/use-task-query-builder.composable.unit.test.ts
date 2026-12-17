import { useTaskQueryBuilder } from '@/modules/task/composables/use-task-query-builder.composable.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import type { Task } from '@core/components/ui/task-item/UiTaskItem.vue'
import { createTaskItem } from '@core-test/create-task-item.ts'
import { getLabels } from '@core-test/query-builder.ts'
import { type MaybeRefOrGetter, ref } from 'vue'

const EXPORT_SUBTASK = createTaskItem({ id: 'export', name: 'Export VDI', status: 'success' })
const TRANSFER_SUBTASK = createTaskItem({ id: 'transfer', name: 'Transfer data', status: 'failure' })

const BACKUP_TASK = createTaskItem({
  id: 'backup',
  name: 'Backup run',
  status: 'failure',
  tag: 'xo:backup',
  userName: 'admin',
  subtasks: [EXPORT_SUBTASK, TRANSFER_SUBTASK],
})

const START_TASK = createTaskItem({
  id: 'start',
  name: 'VM.start 0fc2b6e0-3c2a-4f6e-9c3e-6a1f0b2d4e5f',
  nameParts: [{ text: 'VM.start ' }, { text: 'web-server' }],
  status: 'pending',
  tag: 'xo:vm',
  userName: 'operator',
})

const SNAPSHOT_TASK = createTaskItem({ id: 'snapshot', name: 'REST API: snapshot VM', object: { text: 'database' } })

function mountQueryBuilder({
  tasks = [BACKUP_TASK, START_TASK],
  initialFilter,
}: { tasks?: MaybeRefOrGetter<Task[]>; initialFilter?: string } = {}) {
  return mountComposableWithI18n(() => useTaskQueryBuilder('tasks', tasks, { initialFilter, ignoreRoute: true }))
}

function findItems(initialFilter: string) {
  return mountQueryBuilder({ initialFilter }).items
}

describe('items', () => {
  it('keeps every task when there is no filter', () => {
    expect(findItems('')).toEqual([BACKUP_TASK, START_TASK])
  })

  it('filters the tasks by status', () => {
    expect(findItems('status:pending')).toEqual([START_TASK])
  })

  it('filters the tasks by the name they display', () => {
    expect(findItems('name:web-server')).toEqual([START_TASK])
  })

  it('matches the exact name of a task, without its object', () => {
    const result = mountQueryBuilder({ tasks: [SNAPSHOT_TASK], initialFilter: 'name:/^REST API: snapshot VM$/' })

    expect(result.items).toEqual([SNAPSHOT_TASK])
  })

  it('filters the tasks by object', () => {
    const result = mountQueryBuilder({ tasks: [BACKUP_TASK, SNAPSHOT_TASK], initialFilter: 'object:database' })

    expect(result.items).toEqual([SNAPSHOT_TASK])
  })

  it('finds a task by its object without naming the property', () => {
    expect(mountQueryBuilder({ tasks: [BACKUP_TASK, SNAPSHOT_TASK], initialFilter: 'database' }).items).toEqual([
      SNAPSHOT_TASK,
    ])
  })

  it('filters the tasks by type', () => {
    expect(findItems('tag:"xo:vm"')).toEqual([START_TASK])
  })

  it('filters the tasks by user', () => {
    expect(findItems('userName:operator')).toEqual([START_TASK])
  })

  it('keeps every subtask of a matching task', () => {
    expect(findItems('userName:admin')).toEqual([BACKUP_TASK])
  })

  it('keeps the parent of a matching subtask with only its matching subtasks', () => {
    expect(findItems('name:export')).toEqual([{ ...BACKUP_TASK, subtasks: [EXPORT_SUBTASK] }])
  })

  it('does not match a task through the properties of its subtasks', () => {
    expect(findItems('success')).toEqual([{ ...BACKUP_TASK, subtasks: [EXPORT_SUBTASK] }])
  })

  it('finds a task by its id without naming the property', () => {
    const task = createTaskItem({ id: '0mxro1bb3-injukep9u9i', name: 'Snapshot' })

    expect(mountQueryBuilder({ tasks: [BACKUP_TASK, task], initialFilter: 'injukep9u9i' }).items).toEqual([task])
  })

  it('returns no task when nothing matches', () => {
    expect(findItems('name:unknown')).toEqual([])
  })
})

describe('schema', () => {
  it('exposes the filterable properties with their labels', () => {
    const result = mountQueryBuilder()

    expect(getLabels(result.schema)).toEqual({
      '': result.t('any-property'),
      id: result.t('id'),
      name: result.t('name'),
      status: result.t('status'),
      tag: result.t('task-type'),
      userName: result.t('user'),
    })
  })

  it('labels each status a task list shows', () => {
    const result = mountQueryBuilder()

    expect(getLabels(result.schema.status.operators.is.values)).toEqual({
      pending: result.t('in-progress'),
      success: result.t('success'),
      failure: result.t('failure'),
    })
  })

  it('leaves out the type and the user when no task has one', () => {
    const result = mountQueryBuilder({ tasks: [EXPORT_SUBTASK, TRANSFER_SUBTASK] })

    expect(Object.keys(result.schema)).toEqual(['', 'id', 'name', 'status'])
  })

  it('offers the type even when only a subtask has one', () => {
    const typedSubtask = createTaskItem({ id: 'typed', name: 'Typed', tag: 'xo:vm' })
    const parentTask = createTaskItem({ id: 'parent', name: 'Parent', subtasks: [typedSubtask] })

    const result = mountQueryBuilder({ tasks: [parentTask] })

    expect(Object.keys(result.schema)).toEqual(['', 'id', 'name', 'status', 'tag'])
  })

  it('offers the object, labelled, once a task has one', () => {
    const result = mountQueryBuilder({ tasks: [EXPORT_SUBTASK, SNAPSHOT_TASK] })

    expect(getLabels(result.schema)).toEqual({
      '': result.t('any-property'),
      id: result.t('id'),
      name: result.t('name'),
      status: result.t('status'),
      object: result.t('object'),
    })
  })

  it('offers the type and the user once a task having them arrives', () => {
    const tasks = ref<Task[]>([EXPORT_SUBTASK])
    const result = mountQueryBuilder({ tasks })

    tasks.value = [BACKUP_TASK]

    expect(Object.keys(result.schema)).toEqual(['', 'id', 'name', 'status', 'tag', 'userName'])
  })
})
