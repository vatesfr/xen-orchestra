import ConfigBackupArchiveInfosCard from '@/modules/backup-archive/components/list/panel/cards/ConfigBackupArchiveInfosCard.vue'
import type { FrontXoConfigBackupArchive } from '@/modules/backup-archive/remote-resources/use-xo-config-backup-archive-collection.ts'
import type { useXoBackupJobCollection } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import type {
  FrontXoBackupRepository,
  useXoBackupRepositoryCollection,
} from '@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'
import { createBr } from '@/test/create-br.ts'
import { createConfigBackupArchive } from '@/test/create-config-backup-archive.ts'
import { findPanelCardTitle } from '@/test/find-card-title.ts'
import { findCardLabelledValues, findCardRowLabels, getCardRowLink } from '@/test/find-rendered-values.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockXoRoutes } from '@/test/mock-xo-routes.ts'
import { mockModule } from '@/test/spy-on-module.ts'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiPanelCardTitle from '@core/components/ui/panel-card-title/UiPanelCardTitle.vue'
import { formatDateTime } from '@core/utils/time.util.ts'
import { mount } from '@vue/test-utils'
import { computed, type MaybeRefOrGetter, ref, toValue } from 'vue'

const job = ref<{ id: string; name?: string }>()

const br = ref<FrontXoBackupRepository>()

mockXoRoutes()

mockModule(import('@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'), () => ({
  useXoBackupJobCollection: (() => ({
    useGetBackupJobById: (id: MaybeRefOrGetter<string>) =>
      computed(() => (job.value?.id === toValue(id) ? job.value : undefined)),
  })) as unknown as typeof useXoBackupJobCollection,
}))

mockModule(import('@/modules/backup-repository/remote-resources/use-xo-backup-repository-collection.ts'), () => ({
  useXoBackupRepositoryCollection: (() => ({
    useGetBackupRepositoryById: (id: MaybeRefOrGetter<string>) =>
      computed(() => (br.value?.id === toValue(id) ? br.value : undefined)),
  })) as unknown as typeof useXoBackupRepositoryCollection,
}))

beforeEach(() => {
  job.value = undefined
  br.value = undefined
})

function mountCard(backupArchive: FrontXoConfigBackupArchive = createConfigBackupArchive()) {
  return mount(ConfigBackupArchiveInfosCard, {
    props: { backupArchive },
    global: createGlobalTestConfig(),
  })
}

describe('title', () => {
  it('names the archive after its existing job, links to the metadata restore page of XO 5 and shows the archive id', () => {
    job.value = { id: 'backup-job-456', name: 'Daily XO config' }

    const wrapper = mountCard()

    expect(findPanelCardTitle(wrapper)).toContain('Daily XO config')
    expect(findPanelCardTitle(wrapper)).toContain('config-backup-archive-123')
    expect(wrapper.findComponent(UiPanelCardTitle).findComponent(UiLink).attributes('href')).toBe(
      'https://xo5.example.com/#/backup/restore/metadata'
    )
  })

  it('uses the job name kept in the archive, still linked to the metadata restore page of XO 5, for a deleted job', () => {
    const wrapper = mountCard()

    expect(findPanelCardTitle(wrapper)).toContain('Archived job')
    expect(wrapper.findComponent(UiPanelCardTitle).findComponent(UiLink).attributes('href')).toBe(
      'https://xo5.example.com/#/backup/restore/metadata'
    )
  })
})

it('lists every row of the card, in order, without an id row', () => {
  expect(findCardRowLabels(mountCard())).toEqual([t('date'), t('job'), t('br'), t('type')])
})

it('shows the information of the archive', () => {
  const backupArchive = createConfigBackupArchive()

  expect(findCardLabelledValues(mountCard(backupArchive))).toEqual({
    [t('date')]: formatDateTime(backupArchive.timestamp),
    [t('job')]: 'Archived job',
    [t('br')]: 'backup-repository-123',
    [t('type')]: t('backup:xo-config'),
  })
})

it('links a known BR to its page', () => {
  br.value = createBr({ name: 'NFS repository' })

  const brLink = getCardRowLink(mountCard(), t('br'))

  expect(brLink.text()).toBe('NFS repository')
  expect(brLink.attributes('href')).toBe('/admin/backup-repository/backup-repository-123/general')
})
