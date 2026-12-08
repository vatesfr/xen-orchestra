import BackupJobSchedulesCard from '@/modules/backup-job/components/list/panel/cards/BackupJobSchedulesCard.vue'
import type { useXoBackupJobCollection } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import BackupLogSidePanel from '@/modules/backup-log/components/list/panel/BackupLogSidePanel.vue'
import BackupLogBackedUpVmsCard from '@/modules/backup-log/components/list/panel/cards/BackupLogBackedUpVmsCard.vue'
import BackupLogInfosCard from '@/modules/backup-log/components/list/panel/cards/BackupLogInfosCard.vue'
import BackupLogSizeAndSpeedCard from '@/modules/backup-log/components/list/panel/cards/BackupLogSizeAndSpeedCard.vue'
import type { FrontXoBackupLog } from '@/modules/backup-log/remote-resources/use-xo-backup-log-collection.ts'
import type { FrontXoSchedule } from '@/modules/schedule/remote-resources/use-xo-schedule-collection.ts'
import TaskErrorsCard from '@/modules/task/components/list/panel/cards/TaskErrorsCard.vue'
import TaskInfosCard from '@/modules/task/components/list/panel/cards/TaskInfosCard.vue'
import TaskWarningsCard from '@/modules/task/components/list/panel/cards/TaskWarningsCard.vue'
import { createBackupLog, createBackupLogTask } from '@/test/create-backup-log.ts'
import { createSchedule } from '@/test/create-schedule.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { scheduleCollectionMock, mockXoScheduleCollection } from '@/test/mock-xo-schedule-collection.ts'
import { mockModule } from '@/test/spy-on-module.ts'
import { mount } from '@vue/test-utils'
import { computed } from 'vue'

const useGetBackupJobById = vi.fn()

mockXoScheduleCollection()

mockModule(import('@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'), () => ({
  useXoBackupJobCollection: (() => ({ useGetBackupJobById })) as unknown as typeof useXoBackupJobCollection,
}))

const stubs = {
  BackupLogInfosCard: true,
  BackupLogSizeAndSpeedCard: true,
  BackupJobSchedulesCard: true,
  BackupLogBackedUpVmsCard: true,
  TaskInfosCard: true,
  TaskWarningsCard: true,
  TaskErrorsCard: true,
}

beforeEach(() => {
  scheduleCollectionMock.reset()
  useGetBackupJobById.mockReset()
  mockBackupJobType('backup')
})

function mockBackupJobType(type: string | undefined) {
  useGetBackupJobById.mockReturnValue(computed(() => (type === undefined ? undefined : { type })))
}

function mountPanel(backupLog?: FrontXoBackupLog) {
  return mount(BackupLogSidePanel, {
    props: { backupLog },
    global: { ...createGlobalTestConfig(), stubs },
  })
}

function findWarnings(wrapper: ReturnType<typeof mountPanel>) {
  return wrapper.findComponent(TaskWarningsCard).props('task').warnings
}

function findError(wrapper: ReturnType<typeof mountPanel>) {
  return wrapper.findComponent(TaskErrorsCard).props('task').result
}

it('shows nothing without selected backup log', () => {
  const wrapper = mountPanel()

  expect(wrapper.findComponent(BackupLogInfosCard).exists()).toBe(false)
  expect(wrapper.findComponent(BackupLogSizeAndSpeedCard).exists()).toBe(false)
})

it('always shows the information and the size and speed of the backup log', () => {
  const backupLog = createBackupLog()
  const wrapper = mountPanel(backupLog)

  expect(wrapper.findComponent(BackupLogInfosCard).props('backupLog')).toEqual(backupLog)
  expect(wrapper.findComponent(BackupLogSizeAndSpeedCard).props('backupLog')).toEqual(backupLog)
})

it('shows neither warnings nor errors for a run in progress', () => {
  const wrapper = mountPanel(createBackupLog({ status: 'pending', end: undefined }))

  expect(wrapper.findComponent(TaskWarningsCard).exists()).toBe(false)
  expect(wrapper.findComponent(TaskErrorsCard).exists()).toBe(false)
})

it('shows neither warnings nor errors for a successful run', () => {
  const wrapper = mountPanel(createBackupLog({ status: 'success' }))

  expect(wrapper.findComponent(TaskInfosCard).exists()).toBe(false)
  expect(wrapper.findComponent(TaskWarningsCard).exists()).toBe(false)
  expect(wrapper.findComponent(TaskErrorsCard).exists()).toBe(false)
})

describe('infos and warnings', () => {
  it('shows the infos of the backup log', () => {
    const infos = [{ message: 'Some info' }]
    const wrapper = mountPanel(createBackupLog({ infos } as Partial<FrontXoBackupLog>))

    expect(wrapper.findComponent(TaskInfosCard).props('task').infos).toEqual(infos)
  })

  it('shows the warnings of the backup log', () => {
    const warnings = [{ message: 'Some warning' }]
    const wrapper = mountPanel(createBackupLog({ warnings } as Partial<FrontXoBackupLog>))

    expect(findWarnings(wrapper)).toEqual(warnings)
  })

  it('shows the reason of a skipped run as a warning', () => {
    const result = { message: 'no VM matched' }
    const wrapper = mountPanel(createBackupLog({ status: 'skipped', result }))

    expect(findWarnings(wrapper)).toEqual([{ message: 'no VM matched', data: result }])
    expect(wrapper.findComponent(TaskErrorsCard).exists()).toBe(false)
  })

  it('shows the reason of a skipped run after the warnings of the backup log', () => {
    const warnings = [{ message: 'Some warning' }]
    const result = { message: 'no VM matched' }
    const wrapper = mountPanel(createBackupLog({ status: 'skipped', result, warnings } as Partial<FrontXoBackupLog>))

    expect(findWarnings(wrapper)?.map(warning => warning.message)).toEqual(['Some warning', 'no VM matched'])
  })

  it('shows no warning for a skipped run without reason', () => {
    expect(
      mountPanel(createBackupLog({ status: 'skipped' }))
        .findComponent(TaskWarningsCard)
        .exists()
    ).toBe(false)
  })
})

describe('errors', () => {
  it('shows the error of a failed run', () => {
    const result = { message: 'export failed' }

    expect(findError(mountPanel(createBackupLog({ status: 'failure', result })))).toEqual(result)
  })

  it('shows the error of the failed task of a failed run without error', () => {
    const result = { message: 'disk full' }
    const wrapper = mountPanel(
      createBackupLog({ status: 'failure', tasks: [createBackupLogTask({ status: 'failure', result })] })
    )

    expect(findError(wrapper)).toEqual(result)
  })

  it('shows an unknown error for a failed run without error', () => {
    expect(findError(mountPanel(createBackupLog({ status: 'failure' })))).toEqual({ message: t('unknown-error') })
  })

  it('shows the error of an interrupted run', () => {
    const result = { message: 'server restarted' }

    expect(findError(mountPanel(createBackupLog({ status: 'interrupted', result })))).toEqual(result)
  })

  it('tells that an interrupted run without error was interrupted', () => {
    expect(findError(mountPanel(createBackupLog({ status: 'interrupted' })))).toEqual({
      message: t('run-interrupted'),
    })
  })
})

describe('backed up VMs', () => {
  it('shows the backed up VMs for a VM backup job', () => {
    expect(mountPanel(createBackupLog()).findComponent(BackupLogBackedUpVmsCard).exists()).toBe(true)
  })

  it('hides the backed up VMs for any other backup job', () => {
    mockBackupJobType('metadataBackup')

    expect(mountPanel(createBackupLog()).findComponent(BackupLogBackedUpVmsCard).exists()).toBe(false)
  })

  it('hides the backed up VMs when the backup job does not exist', () => {
    mockBackupJobType(undefined)

    expect(mountPanel(createBackupLog()).findComponent(BackupLogBackedUpVmsCard).exists()).toBe(false)
  })
})

describe('schedule', () => {
  it('shows the schedule of the backup log', () => {
    const schedule = createSchedule({ id: 'schedule-1' as FrontXoSchedule['id'] })
    scheduleCollectionMock.schedules.value = [schedule]

    expect(
      mountPanel(createBackupLog({ scheduleId: schedule.id }))
        .findComponent(BackupJobSchedulesCard)
        .props('schedules')
    ).toEqual([schedule])
  })

  it('hides the schedule when it does not exist', () => {
    expect(
      mountPanel(createBackupLog({ scheduleId: 'schedule-unknown' as FrontXoSchedule['id'] }))
        .findComponent(BackupJobSchedulesCard)
        .exists()
    ).toBe(false)
  })
})

it('emits close when the side panel is closed', () => {
  const wrapper = mountPanel(createBackupLog())

  wrapper.findComponent({ name: 'VtsSidePanel' }).vm.$emit('close')

  expect(wrapper.emitted('close')).toHaveLength(1)
})
