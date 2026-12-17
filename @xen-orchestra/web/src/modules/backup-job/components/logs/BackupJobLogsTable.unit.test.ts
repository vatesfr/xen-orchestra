import BackupJobLogsTable from '@/modules/backup-job/components/logs/BackupJobLogsTable.vue'
import type { FrontAnyXoBackupJob } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import type { FrontXoBackupLog } from '@/modules/backup-log/remote-resources/use-xo-backup-log-collection.ts'
import type { FrontXoSchedule } from '@/modules/schedule/remote-resources/use-xo-schedule-collection.ts'
import { createVmBackupJob } from '@/test/create-backup-job.ts'
import {
  createBackupLog,
  createBackupLogExportTask,
  createBackupLogTransferTask,
  createBackupLogVmTask,
} from '@/test/create-backup-log.ts'
import { createSchedule } from '@/test/create-schedule.ts'
import { createTestRouter } from '@/test/create-test-router.ts'
import { findStateHeroTypes } from '@/test/find-state-hero-types.ts'
import { findTableColumn, findTableColumnCells } from '@/test/find-table-cells.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { backupLogCollectionMock, mockXoBackupLogCollection } from '@/test/mock-xo-backup-log-collection.ts'
import { scheduleCollectionMock, mockXoScheduleCollection } from '@/test/mock-xo-schedule-collection.ts'
import VtsStatus from '@core/components/status/VtsStatus.vue'
import UiButtonIcon from '@core/components/ui/button-icon/UiButtonIcon.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import { formatSizeRaw } from '@core/utils/size.util.ts'
import { formatDateTime } from '@core/utils/time.util.ts'
import { pickSelectOption } from '@core-test/select.ts'
import { flushPromises, mount } from '@vue/test-utils'
import type { Router } from 'vue-router'

mockXoBackupLogCollection()

mockXoScheduleCollection()

const backupJob = createVmBackupJob()

beforeEach(() => {
  backupLogCollectionMock.reset()
  scheduleCollectionMock.reset()
})

function mountTable(router?: Router, job: FrontAnyXoBackupJob = backupJob) {
  return mount(BackupJobLogsTable, {
    props: { backupJob: job },
    global: createGlobalTestConfig({ router }),
  })
}

function createJobLog(overrides: Partial<FrontXoBackupLog> = {}) {
  return createBackupLog({ jobId: backupJob.id, ...overrides })
}

it('tells when the backup job has no run', () => {
  expect(mountTable().text()).toContain(t('no-backup-run-available'))
})

it('only lists the runs of the backup job, the latest first', () => {
  backupLogCollectionMock.backupLogs.value = [
    createJobLog({ id: 'log-old' as FrontXoBackupLog['id'], start: 1_700_000_000_000 }),
    createJobLog({ id: 'log-new' as FrontXoBackupLog['id'], start: 1_700_000_100_000 }),
    createBackupLog({
      id: 'log-other' as FrontXoBackupLog['id'],
      jobId: 'other-backup-job' as FrontXoBackupLog['jobId'],
      start: 1_700_000_200_000,
    }),
  ]

  const links = findTableColumnCells(mountTable(), t('start-date')).map(cell => cell.getComponent(UiLink))

  expect(links.map(link => link.attributes('href'))).toEqual([
    '/admin/backup-log/log-new/general',
    '/admin/backup-log/log-old/general',
  ])
})

it('shows the dates, the duration and the status of a run, the start date being a link to the run', () => {
  backupLogCollectionMock.backupLogs.value = [
    createJobLog({ start: 1_700_000_000_000, end: 1_700_000_014_000, status: 'failure' }),
  ]

  const wrapper = mountTable()

  expect(findTableColumn(wrapper, t('start-date'))).toEqual([formatDateTime(1_700_000_000_000)])
  expect(findTableColumn(wrapper, t('end-date'))[0]).toContain(formatDateTime(1_700_000_014_000))
  expect(findTableColumn(wrapper, t('duration'))).toEqual(['00:00:14'])
  expect(findTableColumnCells(wrapper, t('status'))[0].getComponent(VtsStatus).props('status')).toBe('failure')
  expect(findTableColumnCells(wrapper, t('start-date'))[0].getComponent(UiLink).props('icon')).toBe('object:backup-run')
})

it('shows the transferred size of a run', () => {
  backupLogCollectionMock.backupLogs.value = [
    createJobLog({
      tasks: [
        createBackupLogVmTask('vm-1', [
          createBackupLogExportTask([createBackupLogTransferTask({ size: 2_147_483_648 })]),
        ]),
      ],
    }),
  ]

  const { value, prefix } = formatSizeRaw(2_147_483_648, 2)
  const cellText = findTableColumnCells(mountTable(), t('transfer-size'))[0].text()

  expect(cellText).toContain(String(value))
  expect(cellText).toContain(prefix)
})

it('selects the run of the row', async () => {
  const router = createTestRouter()
  await router.push('/admin/backup-job/backup-job-123/logs')
  backupLogCollectionMock.backupLogs.value = [createJobLog({ id: 'log-1' as FrontXoBackupLog['id'] })]

  const wrapper = mountTable(router)

  await wrapper.get('tbody tr').getComponent(UiButtonIcon).trigger('click')
  await flushPromises()

  expect(router.currentRoute.value.query.id).toBe('log-1')
})

describe('filters', () => {
  const nightly = createSchedule({ id: 'schedule-1' as FrontXoSchedule['id'], name: 'Nightly', jobId: backupJob.id })

  it('offers the status and the schedules of the backup job', async () => {
    scheduleCollectionMock.schedules.value = [nightly]
    backupLogCollectionMock.backupLogs.value = [createJobLog()]

    const wrapper = mountTable()

    expect(wrapper.findAll('.vts-filter-select .ui-dropdown-button').map(filter => filter.text())).toEqual([
      t('status'),
      t('schedule'),
    ])
  })

  it('tells when no run matches the selected status', async () => {
    backupLogCollectionMock.backupLogs.value = [createJobLog({ status: 'success' })]

    const wrapper = mountTable()
    const statusFilter = wrapper.get('.vts-filter-select')

    await flushPromises()
    await statusFilter.get('.ui-dropdown-button').trigger('click')
    await flushPromises()
    await pickSelectOption(wrapper, t('failure'))

    expect(wrapper.text()).toContain(t('no-result'))
    expect(wrapper.find('tbody tr').exists()).toBe(false)
  })
})

it('shows only the busy state while the backup logs load', () => {
  backupLogCollectionMock.areBackupLogsReady.value = false

  expect(findStateHeroTypes(mountTable())).toEqual(['busy'])
})

it('shows only the error state when the backup logs could not be loaded', () => {
  backupLogCollectionMock.hasBackupLogFetchError.value = true

  expect(findStateHeroTypes(mountTable())).toEqual(['error'])
})

describe('sort', () => {
  it('sorts the runs by their transferred size in bytes, not by the displayed value', async () => {
    backupLogCollectionMock.backupLogs.value = [
      createJobLog({
        id: 'log-1-gib' as FrontXoBackupLog['id'],
        start: 1_700_000_000_000,
        tasks: [
          createBackupLogVmTask('vm-1', [
            createBackupLogExportTask([createBackupLogTransferTask({ size: 1_073_741_824 })]),
          ]),
        ],
      }),
      createJobLog({
        id: 'log-500-mib' as FrontXoBackupLog['id'],
        start: 1_700_000_100_000,
        tasks: [
          createBackupLogVmTask('vm-1', [createBackupLogExportTask([createBackupLogTransferTask({ size: 524_288_000 })])]),
        ],
      }),
    ]

    const router = createTestRouter()

    await router.push({ path: '/', query: { 'backup-job-logs.sort': 'transferSize,desc' } })

    const links = findTableColumnCells(mountTable(router), t('start-date')).map(cell => cell.getComponent(UiLink))

    expect(links.map(link => link.attributes('href'))).toEqual([
      '/admin/backup-log/log-1-gib/general',
      '/admin/backup-log/log-500-mib/general',
    ])
  })
})
