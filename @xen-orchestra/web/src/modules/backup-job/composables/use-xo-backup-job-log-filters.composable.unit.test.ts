import BackupJobLogsFilters from '@/modules/backup-job/components/logs/BackupJobLogsFilters.vue'
import { useXoBackupJobLogFilters } from '@/modules/backup-job/composables/use-xo-backup-job-log-filters.composable.ts'
import type { FrontXoBackupLog } from '@/modules/backup-log/remote-resources/use-xo-backup-log-collection.ts'
import type { FrontXoSchedule } from '@/modules/schedule/remote-resources/use-xo-schedule-collection.ts'
import { createBackupLog } from '@/test/create-backup-log.ts'
import { createSchedule } from '@/test/create-schedule.ts'
import { t } from '@/test/i18n.ts'
import { mountWithSetup } from '@/test/mount-with-setup.ts'
import { pickSelectOption } from '@core-test/select.ts'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import { h } from 'vue'

const nightly = createSchedule({ id: 'schedule-1' as FrontXoSchedule['id'], name: 'Nightly' })
const weekly = createSchedule({ id: 'schedule-2' as FrontXoSchedule['id'], name: 'Weekly' })

const backupLogs = [
  createBackupLog({ id: 'log-1' as FrontXoBackupLog['id'], status: 'success', scheduleId: nightly.id }),
  createBackupLog({ id: 'log-2' as FrontXoBackupLog['id'], status: 'failure', scheduleId: nightly.id }),
  createBackupLog({ id: 'log-3' as FrontXoBackupLog['id'], status: 'success', scheduleId: weekly.id }),
  createBackupLog({ id: 'log-4' as FrontXoBackupLog['id'], status: 'pending', scheduleId: weekly.id }),
]

function mountFilters() {
  return mountWithSetup(() => {
    const { filteredBackupLogs, statusSelectId, scheduleSelectId } = useXoBackupJobLogFilters(backupLogs, [
      nightly,
      weekly,
    ])

    return () => [
      h(BackupJobLogsFilters, { statusSelectId, scheduleSelectId }),
      h(
        'ul',
        filteredBackupLogs.value.map(backupLog => h('li', backupLog.id))
      ),
    ]
  })
}

function findShownLogIds(wrapper: VueWrapper) {
  return wrapper.findAll('li').map(item => item.text())
}

async function pickFilterOption(wrapper: VueWrapper, filterLabel: string, optionLabel: string) {
  const filter = wrapper
    .findAll('.vts-filter-select')
    .find(filter => filter.get('.ui-dropdown-button').text() === filterLabel)

  if (filter === undefined) {
    throw new Error(`No filter "${filterLabel}"`)
  }

  await flushPromises()
  await filter.get('.ui-dropdown-button').trigger('click')
  await flushPromises()
  await pickSelectOption(wrapper, optionLabel)
}

describe('useXoBackupJobLogFilters', () => {
  it('does not filter the logs without selection', () => {
    expect(findShownLogIds(mountFilters())).toEqual(['log-1', 'log-2', 'log-3', 'log-4'])
  })

  it('filters the logs by status', async () => {
    const wrapper = mountFilters()

    await pickFilterOption(wrapper, t('status'), t('success'))

    expect(findShownLogIds(wrapper)).toEqual(['log-1', 'log-3'])

    await pickFilterOption(wrapper, t('status'), t('failure'))

    expect(findShownLogIds(wrapper)).toEqual(['log-1', 'log-2', 'log-3'])
  })

  it('names the pending status as in progress', async () => {
    const wrapper = mountFilters()

    await pickFilterOption(wrapper, t('status'), t('in-progress'))

    expect(findShownLogIds(wrapper)).toEqual(['log-4'])
  })

  it('filters the logs by schedule', async () => {
    const wrapper = mountFilters()

    await pickFilterOption(wrapper, t('schedule'), 'Weekly')

    expect(findShownLogIds(wrapper)).toEqual(['log-3', 'log-4'])
  })

  it('combines the status and the schedule', async () => {
    const wrapper = mountFilters()

    await pickFilterOption(wrapper, t('status'), t('success'))
    await pickFilterOption(wrapper, t('schedule'), 'Weekly')

    expect(findShownLogIds(wrapper)).toEqual(['log-3'])
  })
})
