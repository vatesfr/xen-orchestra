import BackupJobConfigurationSchedulesTable from '@/modules/backup-job/components/configuration/BackupJobConfigurationSchedulesTable.vue'
import type { FrontXoBackupLog } from '@/modules/backup-log/remote-resources/use-xo-backup-log-collection.ts'
import type { FrontXoSchedule } from '@/modules/schedule/remote-resources/use-xo-schedule-collection.ts'
import { createVmBackupJob } from '@/test/create-backup-job.ts'
import { createBackupLog } from '@/test/create-backup-log.ts'
import { createSchedule } from '@/test/create-schedule.ts'
import { findStateHeroTypes } from '@/test/find-state-hero-types.ts'
import { findTableColumn, findTableColumnCells } from '@/test/find-table-cells.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { backupLogCollectionMock, mockXoBackupLogCollection } from '@/test/mock-xo-backup-log-collection.ts'
import { scheduleCollectionMock, mockXoScheduleCollection } from '@/test/mock-xo-schedule-collection.ts'
import VtsStatus from '@core/components/status/VtsStatus.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiLoader from '@core/components/ui/loader/UiLoader.vue'
import { mount, type VueWrapper } from '@vue/test-utils'

mockXoBackupLogCollection()

mockXoScheduleCollection()

const backupJob = createVmBackupJob()

const nightly = createSchedule({
  id: 'schedule-1' as FrontXoSchedule['id'],
  jobId: backupJob.id,
  name: 'Nightly',
  cron: '0 0 * * *',
  enabled: false,
})
const weekly = createSchedule({
  id: 'schedule-2' as FrontXoSchedule['id'],
  jobId: backupJob.id,
  name: 'Weekly',
  cron: '0 12 * * 1',
  enabled: true,
})

beforeEach(() => {
  backupLogCollectionMock.reset()
  scheduleCollectionMock.reset()
})

function mountTable() {
  return mount(BackupJobConfigurationSchedulesTable, {
    props: { backupJob },
    global: createGlobalTestConfig(),
  })
}

it('tells when the backup job has no schedule', () => {
  scheduleCollectionMock.schedules.value = [
    createSchedule({
      id: 'schedule-other' as FrontXoSchedule['id'],
      jobId: 'other-backup-job' as FrontXoSchedule['jobId'],
    }),
  ]

  expect(mountTable().text()).toContain(t('no-schedule-detected'))
})

it('only lists the schedules of the backup job', () => {
  scheduleCollectionMock.schedules.value = [
    nightly,
    weekly,
    createSchedule({
      id: 'schedule-other' as FrontXoSchedule['id'],
      jobId: 'other-backup-job' as FrontXoSchedule['jobId'],
      name: 'Other',
    }),
  ]

  expect(findTableColumn(mountTable(), t('schedule'))).toEqual(['Nightly', 'Weekly'])
})

it('shows the id, the cron pattern and the status of a schedule', () => {
  scheduleCollectionMock.schedules.value = [nightly, weekly]

  const wrapper = mountTable()

  expect(findTableColumn(wrapper, t('id'))).toEqual(['schedule-1', 'schedule-2'])
  expect(findTableColumn(wrapper, t('cron-pattern'))).toEqual(['0 0 * * *', '0 12 * * 1'])
  expect(findTableColumnCells(wrapper, t('status')).map(cell => cell.getComponent(VtsStatus).props('status'))).toEqual([
    false,
    true,
  ])
})

it('names a schedule without name as untitled, without link', () => {
  scheduleCollectionMock.schedules.value = [createSchedule({ jobId: backupJob.id, name: '' })]

  const cell = findTableColumnCells(mountTable(), t('schedule'))[0]

  expect(cell.text()).toBe(t('untitled'))
  expect(cell.findComponent(UiLink).exists()).toBe(false)
})

it('shows only the busy state while the schedules load', () => {
  scheduleCollectionMock.areSchedulesReady.value = false

  expect(findStateHeroTypes(mountTable())).toEqual(['busy'])
})

it('shows only the error state when the schedules could not be loaded', () => {
  scheduleCollectionMock.hasScheduleFetchError.value = true

  expect(findStateHeroTypes(mountTable())).toEqual(['error'])
})

it('shows no next run for a disabled schedule', () => {
  scheduleCollectionMock.schedules.value = [nightly]

  expect(findTableColumn(mountTable(), t('next-run'))).toEqual([''])
})

describe('last runs', () => {
  it('shows the status of the last runs of each schedule only', () => {
    scheduleCollectionMock.schedules.value = [nightly, weekly]
    backupLogCollectionMock.backupLogs.value = [
      createBackupLog({ jobId: backupJob.id, scheduleId: nightly.id, status: 'failure', start: 3 }),
      createBackupLog({ jobId: backupJob.id, scheduleId: nightly.id, status: 'success', start: 2 }),
      createBackupLog({ jobId: backupJob.id, scheduleId: weekly.id, status: 'skipped', start: 1 }),
      createBackupLog({
        jobId: 'other-backup-job' as FrontXoBackupLog['jobId'],
        scheduleId: weekly.id,
        status: 'success',
        start: 4,
      }),
    ]

    const statuses = findTableColumnCells(mountTable(), t('last-n-runs', { n: 3 })).map(cell =>
      (cell.findAllComponents(VtsStatus) as VueWrapper<InstanceType<typeof VtsStatus>>[]).map(status =>
        status.props('status')
      )
    )

    expect(statuses).toEqual([['failure', 'success'], ['skipped']])
  })

  it('shows a loader while the backup logs are loading', () => {
    scheduleCollectionMock.schedules.value = [nightly]
    backupLogCollectionMock.areBackupLogsReady.value = false

    expect(
      findTableColumnCells(mountTable(), t('last-n-runs', { n: 3 }))[0]
        .findComponent(UiLoader)
        .exists()
    ).toBe(true)
  })
})

describe('sort', () => {
  it('lists the schedules by name, a schedule without name being sorted as untitled', () => {
    scheduleCollectionMock.schedules.value = [
      weekly,
      createSchedule({ id: 'schedule-3' as FrontXoSchedule['id'], jobId: backupJob.id, name: '' }),
      nightly,
    ]

    expect(findTableColumn(mountTable(), t('schedule'))).toEqual(['Nightly', t('untitled'), 'Weekly'])
  })
})
