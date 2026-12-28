import BackupJobInfosCard from '@/modules/backup-job/components/list/panel/cards/BackupJobInfosCard.vue'
import type { FrontAnyXoBackupJob } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import type { FrontXoSchedule } from '@/modules/schedule/remote-resources/use-xo-schedule-collection.ts'
import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import { createMetadataBackupJob, createVmBackupJob } from '@/test/create-backup-job.ts'
import { createSchedule } from '@/test/create-schedule.ts'
import { createSr } from '@/test/create-sr.ts'
import {
  findCardLabelledValueLists,
  findCardLabelledValues,
  findCardRowLinks,
  findCardRows,
} from '@/test/find-rendered-values.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { xoCollectionsMock, mockXoCollections } from '@/test/mock-xo-collections.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mockXoRoutes } from '@/test/mock-xo-routes.ts'
import VtsCopyAllMenuItem from '@core/components/copy-all-menu-item/VtsCopyAllMenuItem.vue'
import VtsStatus from '@core/components/status/VtsStatus.vue'
import VtsTag from '@core/components/tag/VtsTag.vue'
import UiPanelCardTitle from '@core/components/ui/panel-card-title/UiPanelCardTitle.vue'
import type { XoSchedule } from '@vates/types'
import { mount, type VueWrapper } from '@vue/test-utils'

mockXoRoutes()

mockXoCollections('host', 'pbd', 'sr')

const firstScheduleId = 'schedule-1' as XoSchedule['id']
const secondScheduleId = 'schedule-2' as XoSchedule['id']

const healthCheckSr = createSr({ id: 'sr-1' as FrontXoSr['id'], name_label: 'Health check SR' })

beforeEach(() => {
  xoCollectionsMock.reset()
  xoCollectionsMock.srs.value = [healthCheckSr]
})

function mountInfosCard(backupJob: FrontAnyXoBackupJob, schedules: FrontXoSchedule[] = [createSchedule()]) {
  return mount(BackupJobInfosCard, {
    props: { backupJob, schedules },
    global: createGlobalTestConfig(),
  })
}

function findStatuses(wrapper: ReturnType<typeof mountInfosCard>) {
  return (wrapper.findAllComponents(VtsStatus) as VueWrapper<InstanceType<typeof VtsStatus>>[]).map(status =>
    status.props('status')
  )
}

it('titles the card with the backup job, linked to its detail page', () => {
  const backupJob = createVmBackupJob({ name: 'Nightly backup' })
  const title = mountInfosCard(backupJob).getComponent(UiPanelCardTitle)

  expect(title.props()).toMatchObject({
    id: backupJob.id,
    label: 'Nightly backup',
    to: { name: '/admin/backup-job/[id]/logs', params: { id: backupJob.id } },
    icon: 'object:backup-job',
  })
})

it('titles the card without link for a user who is not an admin', () => {
  currentUserMock.setAdmin(false)

  const title = mountInfosCard(createVmBackupJob({ name: 'Nightly backup' })).getComponent(UiPanelCardTitle)

  expect(title.props()).toMatchObject({ label: 'Nightly backup', to: undefined })
})

it('names a backup job without name as untitled', () => {
  expect(
    mountInfosCard(createVmBackupJob({ name: undefined }))
      .getComponent(UiPanelCardTitle)
      .props('label')
  ).toBe(t('untitled'))
})

it('lists every type of the backup job, offering to copy them all', () => {
  const backupJob = createVmBackupJob({
    srs: { id: 'sr-2' as FrontXoSr['id'] },
    settings: { '': {}, [firstScheduleId]: { snapshotRetention: 1 } },
  })
  const wrapper = mountInfosCard(backupJob)
  const typeLabels = [t('backup:rolling-snapshot'), t('backup:vms-backup'), t('backup:vms-replication')]

  expect(findCardLabelledValueLists(wrapper)[t('type')]).toEqual(typeLabels)
  expect(wrapper.getComponent(VtsCopyAllMenuItem).props('values')).toEqual(typeLabels)
})

it('offers no copy of all the types for a backup job of a single type', () => {
  expect(mountInfosCard(createVmBackupJob()).findComponent(VtsCopyAllMenuItem).exists()).toBe(false)
})

it('shows the mode and the health check status of the backup job', () => {
  const backupJob = createVmBackupJob({
    mode: 'delta',
    settings: {
      '': {},
      [firstScheduleId]: { healthCheckVmsWithTags: [], healthCheckSr: healthCheckSr.id },
      [secondScheduleId]: {},
    },
  })
  const wrapper = mountInfosCard(backupJob)

  expect(findCardLabelledValues(wrapper)).toMatchObject({
    [t('mode')]: t('incremental'),
    [t('health-check-sr')]: 'Health check SR',
  })
  expect(findStatuses(wrapper)[1]).toBe('at-least-one-enabled')
})

it('shows the backup job as enabled when at least one of its schedules is enabled', () => {
  const wrapper = mountInfosCard(createVmBackupJob(), [
    createSchedule({ id: firstScheduleId, enabled: false }),
    createSchedule({ id: secondScheduleId, enabled: true }),
  ])

  expect(findStatuses(wrapper)[0]).toBe(true)
})

it('shows the backup job as disabled when none of its schedules is enabled', () => {
  expect(findStatuses(mountInfosCard(createVmBackupJob(), [createSchedule({ enabled: false })]))[0]).toBe(false)
})

it('shows a backup job without schedule as disabled', () => {
  expect(findStatuses(mountInfosCard(createVmBackupJob(), []))[0]).toBe(false)
})

it('links each health check SR to its page, and shows the id of a missing one', () => {
  const backupJob = createVmBackupJob({
    settings: {
      '': {},
      [firstScheduleId]: { healthCheckVmsWithTags: [], healthCheckSr: healthCheckSr.id },
      [secondScheduleId]: { healthCheckVmsWithTags: [], healthCheckSr: 'sr-missing' as FrontXoSr['id'] },
    },
  })
  const wrapper = mountInfosCard(backupJob)
  expect(findCardRowLinks(wrapper)).toEqual([['Health check SR', '/sr/sr-1/general']])
  expect(findCardRows(wrapper).map(([, value]) => value)).toContain('sr-missing')
})

it('shows the VM tags checked by the health check', () => {
  const backupJob = createVmBackupJob({
    settings: {
      '': {},
      [firstScheduleId]: { healthCheckVmsWithTags: ['prod', 'web'], healthCheckSr: healthCheckSr.id },
    },
  })

  expect(
    mountInfosCard(backupJob)
      .findAllComponents(VtsTag)
      .map(tag => tag.props('value'))
  ).toEqual(['prod', 'web'])
})

it('shows that every VM is checked when the health check has no tag', () => {
  const backupJob = createVmBackupJob({
    settings: { '': {}, [firstScheduleId]: { healthCheckVmsWithTags: [], healthCheckSr: healthCheckSr.id } },
  })

  expect(findCardLabelledValues(mountInfosCard(backupJob))[t('health-check-tags')]).toBe(t('all-vms'))
})

it('shows no mode nor health check for a metadata job', () => {
  const labelledValues = findCardLabelledValues(mountInfosCard(createMetadataBackupJob()))

  expect(labelledValues[t('mode')]).toBe('')
  expect(Object.keys(labelledValues)).not.toContain(t('health-check'))
  expect(Object.keys(labelledValues)).not.toContain(t('health-check-sr'))
  expect(Object.keys(labelledValues)).not.toContain(t('health-check-tags'))
})
