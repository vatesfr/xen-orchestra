import type { useXoBackupJobCollection } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import type { FrontXoSchedule } from '@/modules/schedule/remote-resources/use-xo-schedule-collection.ts'
import { useSnapshotTrigger } from '@/modules/snapshot/composables/xo-snapshot-trigger.composable.ts'
import { createVmBackupJob } from '@/test/create-backup-job.ts'
import { createSchedule } from '@/test/create-schedule.ts'
import { createVmSnapshot } from '@/test/create-vm-snapshot.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { scheduleCollectionMock, mockXoScheduleCollection } from '@/test/mock-xo-schedule-collection.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import { mockModule } from '@/test/spy-on-module.ts'

const getBackupJobById = vi.fn()

mockXoScheduleCollection()

mockModule(import('@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'), () => ({
  useXoBackupJobCollection: (() => ({ getBackupJobById })) as unknown as typeof useXoBackupJobCollection,
}))

const backupJob = createVmBackupJob({
  id: 'backup-job-42' as ReturnType<typeof createVmBackupJob>['id'],
  name: 'QA delta',
})

beforeEach(() => {
  scheduleCollectionMock.reset()
  getBackupJobById.mockReset()
  getBackupJobById.mockImplementation(id => (id === backupJob.id ? backupJob : undefined))
})

function getTrigger(scheduleId?: FrontXoSchedule['id']) {
  const result = mountComposableWithI18n(() => useSnapshotTrigger())

  return {
    trigger: result.getSnapshotTrigger(
      createVmSnapshot({ other: scheduleId === undefined ? {} : { 'xo:backup:schedule': scheduleId } })
    ),
    t: result.t,
  }
}

describe('useSnapshotTrigger', () => {
  it('is manual for a snapshot without schedule', () => {
    const { trigger, t } = getTrigger()

    expect(trigger).toEqual({ label: t('manual') })
  })

  it('links the schedule to the detail page of its backup job, shown as suffix', () => {
    scheduleCollectionMock.schedules.value = [
      createSchedule({ id: 'schedule-1' as FrontXoSchedule['id'], name: 'Nightly', jobId: backupJob.id }),
    ]

    const { trigger } = getTrigger('schedule-1' as FrontXoSchedule['id'])

    expect(trigger).toMatchObject({
      label: 'Nightly',
      to: { name: '/admin/backup-job/[id]/logs', params: { id: 'backup-job-42' } },
      suffix: 'QA delta',
    })
  })

  it('has no link for a user who is not an admin', () => {
    currentUserMock.setAdmin(false)
    scheduleCollectionMock.schedules.value = [
      createSchedule({ id: 'schedule-1' as FrontXoSchedule['id'], name: 'Nightly', jobId: backupJob.id }),
    ]

    const { trigger } = getTrigger('schedule-1' as FrontXoSchedule['id'])

    expect(trigger).toMatchObject({ label: 'Nightly', to: undefined, suffix: 'QA delta' })
  })

  it('names a schedule without name as unnamed', () => {
    scheduleCollectionMock.schedules.value = [
      createSchedule({ id: 'schedule-1' as FrontXoSchedule['id'], name: '', jobId: backupJob.id }),
    ]

    const { trigger, t } = getTrigger('schedule-1' as FrontXoSchedule['id'])

    expect(trigger.label).toBe(t('unnamed'))
  })

  it('has no link when the backup job does not exist anymore', () => {
    scheduleCollectionMock.schedules.value = [
      createSchedule({
        id: 'schedule-1' as FrontXoSchedule['id'],
        name: 'Nightly',
        jobId: 'deleted-job' as FrontXoSchedule['jobId'],
      }),
    ]

    const { trigger } = getTrigger('schedule-1' as FrontXoSchedule['id'])

    expect(trigger).toMatchObject({ label: 'Nightly', to: undefined, suffix: undefined })
  })
})
