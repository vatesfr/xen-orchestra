import type { BackupLogTask } from '@/modules/backup-log/composables/use-xo-backup-log-utils.composable.ts'
import type { FrontXoBackupLog } from '@/modules/backup-log/remote-resources/use-xo-backup-log-collection.ts'
import {
  getBackupLogError,
  getBackupLogSrIds,
  getBackupLogVmIds,
} from '@/modules/backup-log/utils/xo-backup-log.util.ts'
import {
  createBackupLog,
  createBackupLogBrTask,
  createBackupLogExportTask,
  createBackupLogSrTask,
  createBackupLogTask,
  createBackupLogVmTask,
} from '@/test/create-backup-log.ts'
import { toNamedRows } from '@core-test/named-rows.ts'

const jobError = { message: 'no VMs match this pattern' }
const taskError = { message: 'Disk write error' }

type IdsCase = { name: string; tasks: BackupLogTask[] | undefined; ids: string[] }

type IdsGetterCase = [name: string, getIds: (backupLog: FrontXoBackupLog) => string[], cases: IdsCase[]]

const EMPTY_LOG_CASE: IdsCase = { name: 'returns an empty list for a log without tasks', tasks: undefined, ids: [] }

describe.each<IdsGetterCase>([
  [
    'getBackupLogVmIds',
    getBackupLogVmIds,
    [
      {
        name: 'returns the id of every backed up VM, in order',
        tasks: [createBackupLogVmTask('vm-1'), createBackupLogVmTask('vm-2')],
        ids: ['vm-1', 'vm-2'],
      },
      {
        name: 'ignores the tasks that are not about a VM',
        tasks: [createBackupLogTask({ data: { type: 'pool', id: 'pool-1' } }), createBackupLogVmTask('vm-1')],
        ids: ['vm-1'],
      },
      EMPTY_LOG_CASE,
    ],
  ],
  [
    'getBackupLogSrIds',
    getBackupLogSrIds,
    [
      {
        name: 'returns the SR targets of every backed up VM',
        tasks: [
          createBackupLogVmTask('vm-1', [createBackupLogSrTask('sr-1')]),
          createBackupLogVmTask('vm-2', [createBackupLogSrTask('sr-2')]),
        ],
        ids: ['sr-1', 'sr-2'],
      },
      {
        name: 'lists only once an SR targeted by several VMs',
        tasks: [
          createBackupLogVmTask('vm-1', [createBackupLogSrTask('sr-1')]),
          createBackupLogVmTask('vm-2', [createBackupLogSrTask('sr-1')]),
        ],
        ids: ['sr-1'],
      },
      {
        name: 'ignores the targets that are not an SR',
        tasks: [
          createBackupLogVmTask('vm-1', [
            createBackupLogBrTask('br-1'),
            createBackupLogExportTask([]),
            createBackupLogSrTask('sr-1'),
          ]),
        ],
        ids: ['sr-1'],
      },
      EMPTY_LOG_CASE,
    ],
  ],
])('%s', (_, getIds, cases) => {
  it.each(toNamedRows(cases))('%s', (_name, { tasks, ids }) => {
    expect(getIds(createBackupLog({ tasks }))).toEqual(ids)
  })
})

describe('getBackupLogError', () => {
  it('has no error for a successful or pending run', () => {
    expect(getBackupLogError(createBackupLog({ status: 'success', result: jobError }))).toBeUndefined()
    expect(getBackupLogError(createBackupLog({ status: 'pending', result: jobError }))).toBeUndefined()
  })

  it('gives the error of the job first', () => {
    const backupLog = createBackupLog({
      status: 'failure',
      result: jobError,
      tasks: [createBackupLogTask({ status: 'failure', result: taskError })],
    })

    expect(getBackupLogError(backupLog)).toEqual(jobError)
  })

  it('looks for the error in the tasks when the job has none', () => {
    const backupLog = createBackupLog({
      status: 'failure',
      tasks: [
        createBackupLogTask({ status: 'success' }),
        createBackupLogTask({
          status: 'failure',
          tasks: [
            createBackupLogTask({
              status: 'failure',
              tasks: [createBackupLogTask({ status: 'failure', result: taskError })],
            }),
          ],
        }),
      ],
    })

    expect(getBackupLogError(backupLog)).toEqual(taskError)
  })

  it('gives the first error found in the tasks', () => {
    const backupLog = createBackupLog({
      status: 'failure',
      tasks: [
        createBackupLogTask({ status: 'failure', result: taskError }),
        createBackupLogTask({ status: 'failure', result: { message: 'Another error' } }),
      ],
    })

    expect(getBackupLogError(backupLog)).toEqual(taskError)
  })

  it('reads the error of an interrupted run from its tasks', () => {
    const backupLog = createBackupLog({
      status: 'interrupted',
      tasks: [createBackupLogTask({ status: 'interrupted', result: taskError })],
    })

    expect(getBackupLogError(backupLog)).toEqual(taskError)
  })

  it('ignores the result of the successful tasks', () => {
    const backupLog = createBackupLog({
      status: 'failure',
      tasks: [createBackupLogTask({ status: 'success', result: { size: 1024 } })],
    })

    expect(getBackupLogError(backupLog)).toBeUndefined()
  })
})
