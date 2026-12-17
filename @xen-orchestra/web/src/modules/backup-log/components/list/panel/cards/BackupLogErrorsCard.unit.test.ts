import BackupLogErrorsCard from '@/modules/backup-log/components/list/panel/cards/BackupLogErrorsCard.vue'
import type { FrontXoBackupLog } from '@/modules/backup-log/remote-resources/use-xo-backup-log-collection.ts'
import type {
  FrontXoBackupRepository,
  useXoBackupRepositoryCollection,
} from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createBackupLog, createBackupLogTask, createBackupLogVmTask } from '@/test/create-backup-log.ts'
import { createSr } from '@/test/create-sr.ts'
import { createVm } from '@/test/create-vm.ts'
import { findCardLabelledValues, findCardRowLabels, getCardRowLink } from '@/test/find-rendered-values.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { xoCollectionsMock, mockXoCollections } from '@/test/mock-xo-collections.ts'
import { vmCollectionMock, mockXoVmCollection } from '@/test/mock-xo-vm-collection.ts'
import { mockModule } from '@/test/spy-on-module.ts'
import UiLogEntryViewer from '@core/components/ui/log-entry-viewer/UiLogEntryViewer.vue'
import UiPanelCardTitle from '@core/components/ui/panel-card-title/UiPanelCardTitle.vue'
import { mount } from '@vue/test-utils'
import { computed, ref } from 'vue'

const br = ref<FrontXoBackupRepository>()

mockXoVmCollection()

mockXoCollections('host', 'pbd', 'sr')

mockModule(import('@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'), () => ({
  useXoBackupRepositoryCollection: (() => ({
    useGetBackupRepositoryById: () => computed(() => br.value),
  })) as unknown as typeof useXoBackupRepositoryCollection,
}))

const error = { message: 'Disk write error', stack: 'Error: Disk write error\n    at write' }

beforeEach(() => {
  vmCollectionMock.reset()
  xoCollectionsMock.reset()
  br.value = undefined
})

function mountCard(backupLog: FrontXoBackupLog) {
  return mount(BackupLogErrorsCard, {
    props: { backupLog, error },
    global: createGlobalTestConfig(),
  })
}

function createFailedVmBackupLog() {
  return createBackupLog({
    status: 'failure',
    tasks: [
      createBackupLogVmTask('vm-1', [
        createBackupLogTask({ data: { type: 'SR', id: 'sr-1' }, status: 'failure', result: error }),
      ]),
    ],
  })
}

it('shows the message, the target SR and the VM of the error, then the error itself', () => {
  xoCollectionsMock.srs.value = [createSr({ id: 'sr-1' as FrontXoSr['id'], name_label: 'Local SR' })]
  vmCollectionMock.vms.value = [createVm({ id: 'vm-1' as FrontXoVm['id'], name_label: 'Alpha VM' })]

  const wrapper = mountCard(createFailedVmBackupLog())

  expect(findCardLabelledValues(wrapper)).toEqual({
    [t('message')]: 'Disk write error',
    [t('target-sr')]: 'Local SR',
    [t('vm-name')]: 'Alpha VM',
  })
  expect(getCardRowLink(wrapper, t('target-sr')).attributes('href')).toBe('/sr/sr-1/general')
  expect(getCardRowLink(wrapper, t('vm-name')).attributes('href')).toBe('/vm/vm-1/dashboard')
  expect(wrapper.getComponent(UiLogEntryViewer).props()).toMatchObject({
    content: error,
    label: t('api-error-details'),
    accent: 'danger',
  })
})

it('shows the ids of a VM and an SR which are no longer in XO', () => {
  expect(findCardLabelledValues(mountCard(createFailedVmBackupLog()))).toEqual({
    [t('message')]: 'Disk write error',
    [t('target-sr')]: 'sr-1',
    [t('vm-name')]: 'vm-1',
  })
})

it('shows the backup repository which could not be reached', () => {
  br.value = { id: 'br-1', name: 'Main BR', url: 'file:///backups' } as FrontXoBackupRepository

  const wrapper = mountCard(
    createBackupLog({
      status: 'failure',
      tasks: [createBackupLogTask({ data: { type: 'remote', id: 'br-1' }, status: 'failure', result: error })],
    })
  )

  expect(findCardLabelledValues(wrapper)[t('target-br')]).toBe('Main BR')
  expect(getCardRowLink(wrapper, t('target-br')).attributes('href')).toBe('/admin/backup-repository/br-1/general')
})

it('only shows the message when the error is not tied to a VM or a target', () => {
  expect(findCardRowLabels(mountCard(createBackupLog({ status: 'failure', result: error })))).toEqual([t('message')])
})

it('shows the reason of a skipped run as a warning', () => {
  const wrapper = mountCard(createBackupLog({ status: 'skipped', result: error }))

  expect(wrapper.getComponent(UiPanelCardTitle).props()).toMatchObject({
    label: t('warnings'),
    counter: { value: 1, accent: 'warning' },
  })
  expect(wrapper.getComponent(UiLogEntryViewer).props()).toMatchObject({
    content: error,
    label: t('api-warning-details'),
    accent: 'warning',
  })
})
