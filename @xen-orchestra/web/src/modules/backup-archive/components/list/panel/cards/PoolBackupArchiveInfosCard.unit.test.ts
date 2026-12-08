import PoolBackupArchiveInfosCard from '@/modules/backup-archive/components/list/panel/cards/PoolBackupArchiveInfosCard.vue'
import type { FrontXoPoolBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-pool-backup-archive-collection.ts'
import type { useXoBackupJobCollection } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import type {
  FrontXoBackupRepository,
  useXoBackupRepositoryCollection,
} from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { createPoolBackupArchive } from '@/test/create-pool-backup-archive.ts'
import { createPool } from '@/test/create-pool.ts'
import { findPanelCardTitle } from '@/test/find-card-title.ts'
import { findCardLabelledValues, findCardRowLabels, getCardRowLink } from '@/test/find-rendered-values.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { mockXoRoutes } from '@/test/mock-xo-routes.ts'
import { mockModule } from '@/test/spy-on-module.ts'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiPanelCardTitle from '@core/components/ui/panel-card-title/UiPanelCardTitle.vue'
import { formatDateTime } from '@core/utils/time.util.ts'
import { mount } from '@vue/test-utils'
import { computed, ref } from 'vue'

const job = ref<{ id: string; name?: string }>()

const br = ref<FrontXoBackupRepository>()

mockXoCollections('pool')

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
  xoCollectionsMock.reset()
  job.value = undefined
  br.value = undefined
})

function mountCard(backupArchive: FrontXoPoolBackupArchive = createPoolBackupArchive()) {
  return mount(PoolBackupArchiveInfosCard, {
    props: { backupArchive },
    global: createGlobalTestConfig(),
  })
}

describe('title', () => {
  it('names the archive after the existing pool and its date, links to the metadata restore page of XO 5 and shows the archive id', () => {
    xoCollectionsMock.pools.value = [createPool({ id: 'pool-789' as FrontXoPool['id'], name_label: 'Current pool' })]
    const backupArchive = createPoolBackupArchive()

    const wrapper = mountCard(backupArchive)

    expect(findPanelCardTitle(wrapper)).toContain(`Current pool ${formatDateTime(backupArchive.timestamp)}`)
    expect(findPanelCardTitle(wrapper)).toContain('pool-backup-archive-123')
    expect(wrapper.findComponent(UiPanelCardTitle).findComponent(UiLink).attributes('href')).toBe(
      'https://xo5.example.com/#/backup/restore/metadata'
    )
  })

  it('uses the pool name kept in the archive, still linked to the metadata restore page of XO 5, for a pool no longer in XO', () => {
    const backupArchive = createPoolBackupArchive()

    const wrapper = mountCard(backupArchive)

    expect(findPanelCardTitle(wrapper)).toContain(`Archived pool ${formatDateTime(backupArchive.timestamp)}`)
    expect(wrapper.findComponent(UiPanelCardTitle).findComponent(UiLink).attributes('href')).toBe(
      'https://xo5.example.com/#/backup/restore/metadata'
    )
  })
})

it('lists every row of the card, in order, without an id row', () => {
  expect(findCardRowLabels(mountCard())).toEqual([t('date'), t('job'), t('br'), t('type')])
})

it('shows the information of the archive', () => {
  const backupArchive = createPoolBackupArchive()

  expect(findCardLabelledValues(mountCard(backupArchive))).toEqual({
    [t('date')]: formatDateTime(backupArchive.timestamp),
    [t('job')]: 'Archived job',
    [t('br')]: 'backup-repository-123',
    [t('type')]: t('backup:pool-metadata'),
  })
})

it('links an existing job to its edition in XO 5', () => {
  job.value = { id: 'backup-job-456', name: 'Daily pool metadata' }

  const jobLink = getCardRowLink(mountCard(), t('job'))

  expect(jobLink.text()).toBe('Daily pool metadata')
  expect(jobLink.attributes('href')).toBe('https://xo5.example.com/#/backup/backup-job-456/edit')
})
