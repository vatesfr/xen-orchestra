import VmBackupArchiveInfosCard from '@/modules/backup-archive/components/list/panel/cards/VmBackupArchiveInfosCard.vue'
import type { FrontXoVmBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-vm-backup-archive-collection.ts'
import type { useXoBackupJobCollection } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import type {
  FrontXoBackupRepository,
  useXoBackupRepositoryCollection,
} from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createVmBackupArchive } from '@/test/create-vm-backup-archive.ts'
import { createVm } from '@/test/create-vm.ts'
import { findPanelCardTitle } from '@/test/find-card-title.ts'
import {
  findCardLabelledValues,
  findCardRowLabels,
  findTags,
  getCardRow,
  getCardRowLink,
  hasCardRowCopy,
} from '@/test/find-rendered-values.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockXoRoutes } from '@/test/mock-xo-routes.ts'
import { mockXoVmCollection, vmCollectionMock } from '@/test/mock-xo-vm-collection.ts'
import { mockModule } from '@/test/spy-on-module.ts'
import VtsCopyButton from '@core/components/copy-button/VtsCopyButton.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiPanelCardTitle from '@core/components/ui/panel-card-title/UiPanelCardTitle.vue'
import { formatDateTime } from '@core/utils/time.util.ts'
import { mount } from '@vue/test-utils'
import { computed, ref } from 'vue'

const job = ref<{ id: string; name?: string }>()

const br = ref<FrontXoBackupRepository>()

mockXoVmCollection()

mockXoRoutes()

mockModule(import('@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'), () => ({
  useXoBackupJobCollection: (() => ({
    useGetBackupJobById: () => computed(() => job.value),
  })) as unknown as typeof useXoBackupJobCollection,
}))

mockModule(import('@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'), () => ({
  useXoBackupRepositoryCollection: (() => ({
    useGetBackupRepositoryById: () => computed(() => br.value),
  })) as unknown as typeof useXoBackupRepositoryCollection,
}))

beforeEach(() => {
  vmCollectionMock.reset()
  job.value = undefined
  br.value = undefined
})

function mountCard(backupArchive: FrontXoVmBackupArchive = createVmBackupArchive()) {
  return mount(VmBackupArchiveInfosCard, {
    props: { backupArchive },
    global: createGlobalTestConfig(),
  })
}

describe('title', () => {
  it('names the archive after the existing VM and its date, links to its detail page and shows the archive id', () => {
    vmCollectionMock.vms.value = [createVm({ id: 'vm-1' as FrontXoVm['id'], name_label: 'Current VM' })]
    const backupArchive = createVmBackupArchive()

    const wrapper = mountCard(backupArchive)

    expect(findPanelCardTitle(wrapper)).toContain(`Current VM ${formatDateTime(backupArchive.timestamp)}`)
    expect(findPanelCardTitle(wrapper)).toContain('vm-backup-archive-123')
    expect(wrapper.findComponent(UiPanelCardTitle).findComponent(UiLink).attributes('href')).toBe(
      '/admin/backup-archive/vm-backup-archive-123/general'
    )
  })

  it('uses the VM name kept in the archive, still linked to its detail page, for a deleted VM', () => {
    const backupArchive = createVmBackupArchive()

    const wrapper = mountCard(backupArchive)

    expect(findPanelCardTitle(wrapper)).toContain(`Archived VM ${formatDateTime(backupArchive.timestamp)}`)
    expect(wrapper.findComponent(UiPanelCardTitle).findComponent(UiLink).attributes('href')).toBe(
      '/admin/backup-archive/vm-backup-archive-123/general'
    )
  })
})

it('lists every row of the card, in order', () => {
  expect(findCardRowLabels(mountCard())).toEqual([
    t('date'),
    t('vm'),
    t('job'),
    t('br'),
    t('type'),
    t('tags'),
    t('immutable'),
  ])
})

it('shows the information kept in the archive when its VM, job and BR are no longer in XO', () => {
  const backupArchive = createVmBackupArchive()

  expect(findCardLabelledValues(mountCard(backupArchive))).toEqual({
    [t('date')]: formatDateTime(backupArchive.timestamp),
    [t('vm')]: 'Archived VM',
    [t('job')]: 'backup-job-456',
    [t('br')]: 'backup-repository-123',
    [t('type')]: t('incremental'),
    [t('tags')]: '',
    [t('immutable')]: t('disabled'),
  })
})

it('shows a full, immutable archive with its tags', () => {
  const wrapper = mountCard(createVmBackupArchive({ mode: 'full', isImmutable: true, tags: ['daily', 'prod'] }))

  expect(findCardLabelledValues(wrapper)).toMatchObject({
    [t('type')]: t('full'),
    [t('immutable')]: t('enabled'),
  })
  expect(findTags(wrapper)).toEqual(['daily', 'prod'])
})

it.each([
  [true, 'enabled'],
  [false, 'disabled'],
])('copies the immutable status as shown (immutable: %s)', (isImmutable, label) => {
  const wrapper = mountCard(createVmBackupArchive({ isImmutable }))

  expect(getCardRow(wrapper, t('immutable')).getComponent(VtsCopyButton).props('value')).toBe(t(label))
})

describe('job', () => {
  it('links an existing job to its edition in XO 5, with its name to copy', () => {
    job.value = { id: 'backup-job-456', name: 'Daily job' }

    const wrapper = mountCard()

    expect(findCardLabelledValues(wrapper)[t('job')]).toBe('Daily job')
    expect(getCardRowLink(wrapper, t('job')).attributes('href')).toBe(
      'https://xo5.example.com/#/backup/backup-job-456/edit'
    )
    expect(hasCardRowCopy(wrapper, t('job'))).toBe(true)
  })

  it('shows an untitled job without a name to copy', () => {
    job.value = { id: 'backup-job-456' }

    const wrapper = mountCard()

    expect(findCardLabelledValues(wrapper)[t('job')]).toBe(t('untitled'))
    expect(hasCardRowCopy(wrapper, t('job'))).toBe(false)
  })
})
