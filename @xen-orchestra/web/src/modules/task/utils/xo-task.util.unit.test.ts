import type { FrontXoTask } from '@/modules/task/remote-resources/use-xo-task-collection.ts'
import {
  getTaskAverageReadingSpeed,
  getTaskReadingSpeed,
  isAbortableBackupRun,
  isBackupRun,
  isCleanupSkipRequested,
} from '@/modules/task/utils/xo-task.util.ts'

function createTask(overrides: Partial<FrontXoTask> = {}): FrontXoTask {
  return { id: 'task' as FrontXoTask['id'], start: 0, status: 'pending', properties: {}, ...overrides }
}

describe('getTaskReadingSpeed', () => {
  it('returns the speed of a running source', () => {
    expect(getTaskReadingSpeed(createTask({ properties: { speed: 100 } }))).toBe(100)
  })

  it('sums the speeds of the running subtasks', () => {
    const task = createTask({
      tasks: [
        createTask({
          tasks: [createTask({ properties: { speed: 100 } }), createTask({ properties: { speed: 50 } })],
        }),
        createTask({ status: 'success', end: 1, properties: { speed: 200 } }),
        createTask(),
      ],
    })

    expect(getTaskReadingSpeed(task)).toBe(150)
  })

  it('has no speed once ended', () => {
    const task = createTask({ status: 'success', end: 1, tasks: [createTask({ properties: { speed: 100 } })] })

    expect(getTaskReadingSpeed(task)).toBeUndefined()
  })

  it('has no speed once interrupted, even without end date', () => {
    expect(getTaskReadingSpeed(createTask({ status: 'interrupted', properties: { speed: 100 } }))).toBeUndefined()
  })

  it('has no speed without running source', () => {
    expect(getTaskReadingSpeed(createTask({ tasks: [createTask()] }))).toBeUndefined()
  })
})

describe('getTaskAverageReadingSpeed', () => {
  it('returns the bytes read by an ended source over its duration', () => {
    const task = createTask({ status: 'success', end: 2e3, properties: { bytesRead: 500 } })

    expect(getTaskAverageReadingSpeed(task)).toBe(250)
  })

  it('sums the bytes read by the subtasks over the duration of the task', () => {
    const task = createTask({
      status: 'failure',
      end: 10e3,
      tasks: [
        createTask({ status: 'success', end: 2e3, properties: { bytesRead: 1e3 } }),
        createTask({ status: 'failure', start: 2e3, end: 4e3, properties: { bytesRead: 3e3 } }),
        createTask({ status: 'success', start: 4e3, end: 10e3 }),
      ],
    })

    expect(getTaskAverageReadingSpeed(task)).toBe(400)
  })

  it('has no average speed while running, or once interrupted without end date', () => {
    expect(getTaskAverageReadingSpeed(createTask({ properties: { speed: 100 } }))).toBeUndefined()
    expect(
      getTaskAverageReadingSpeed(createTask({ status: 'interrupted', properties: { bytesRead: 100 } }))
    ).toBeUndefined()
  })

  it('has no average speed without source read', () => {
    expect(getTaskAverageReadingSpeed(createTask({ status: 'success', end: 1e3 }))).toBeUndefined()
  })
})

const backupRun = (type: string) => createTask({ properties: { name: 'backup run', type } })

describe('isBackupRun', () => {
  it('is true for the run of a backup job of any type', () => {
    expect(isBackupRun(backupRun('backup'))).toBe(true)
    expect(isBackupRun(backupRun('mirrorBackup'))).toBe(true)
    expect(isBackupRun(backupRun('metadataBackup'))).toBe(true)
  })

  it('is false for a subtask of a run, another task, or a task with a type but another name', () => {
    expect(isBackupRun(createTask({ properties: { name: 'backup VM' } }))).toBe(false)
    expect(isBackupRun(createTask({ properties: { name: 'REST API: abort task' } }))).toBe(false)
    expect(isBackupRun(createTask({ properties: { name: 'API call: backupNg.runJob', type: 'backup' } }))).toBe(false)
  })
})

describe('isAbortableBackupRun', () => {
  it('is true for the run of a VM backup or a mirror backup job', () => {
    expect(isAbortableBackupRun(backupRun('backup'))).toBe(true)
    expect(isAbortableBackupRun(backupRun('mirrorBackup'))).toBe(true)
  })

  it('is false for the run of a metadata backup job', () => {
    expect(isAbortableBackupRun(backupRun('metadataBackup'))).toBe(false)
  })

  it('is false for a task that is not a backup run, even with an abortable type', () => {
    expect(isAbortableBackupRun(createTask({ properties: { name: 'backup VM' } }))).toBe(false)
    expect(isAbortableBackupRun(createTask({ properties: { name: 'API call', type: 'backup' } }))).toBe(false)
  })
})

describe('isCleanupSkipRequested', () => {
  const requested = { message: 'cleanup skip requested', data: { type: 'cleanupSkipRequested' } }
  const failed = { message: 'cleanup skip failed', data: { type: 'cleanupSkipFailed' } }
  const other = { message: 'abort requested', data: { type: 'abortRequested' } }

  it('is false when no skip was requested', () => {
    expect(isCleanupSkipRequested(createTask())).toBe(false)
    expect(isCleanupSkipRequested(createTask({ infos: [other] }))).toBe(false)
  })

  it('is true when a skip was requested and has not failed', () => {
    expect(isCleanupSkipRequested(createTask({ infos: [other, requested] }))).toBe(true)
  })

  it('is false when every requested skip failed', () => {
    expect(isCleanupSkipRequested(createTask({ infos: [requested], warnings: [failed] }))).toBe(false)
  })

  it('is true when a skip was requested again after a failed one', () => {
    expect(isCleanupSkipRequested(createTask({ infos: [requested, requested], warnings: [failed] }))).toBe(true)
  })
})
