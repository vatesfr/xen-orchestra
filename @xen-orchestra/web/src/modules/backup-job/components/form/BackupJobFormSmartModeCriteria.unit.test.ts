import type { ScopePreviewItem } from '@/modules/backup-job/components/form/BackupJobFormScopePreviewList.vue'
import BackupJobFormSmartModeCriteria from '@/modules/backup-job/components/form/BackupJobFormSmartModeCriteria.vue'
import BackupJobReviewScopePreview from '@/modules/backup-job/components/form/review/BackupJobReviewScopePreview.vue'
import type { FrontXoVmBackupJob } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { toVmQueryPreviewItem } from '@/modules/vm/utils/xo-vm-query-preview-item.util.ts'
import { createPool } from '@/test/create-pool.ts'
import { findLabelledValues } from '@/test/find-rendered-values.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { mockXoVmCollection, vmCollectionMock } from '@/test/mock-xo-vm-collection.ts'
import VtsTag from '@core/components/tag/VtsTag.vue'
import { findLinks } from '@core-test/find-links.ts'
import { mount } from '@vue/test-utils'

mockXoVmCollection()

mockXoCollections('pool')

const firstPool = createPool({ id: 'pool-1' as FrontXoPool['id'], name_label: 'First pool' })
const secondPool = createPool({ id: 'pool-2' as FrontXoPool['id'], name_label: 'Second pool' })

beforeEach(() => {
  vmCollectionMock.reset()
  xoCollectionsMock.reset()
  xoCollectionsMock.pools.value = [firstPool, secondPool]
})

function mountCriteria(vms: FrontXoVmBackupJob['vms'], items: ScopePreviewItem[] = []) {
  return mount(BackupJobFormSmartModeCriteria, {
    props: { vms, items },
    global: createGlobalTestConfig(),
  })
}

it('shows every criterion of the smart mode', () => {
  const wrapper = mountCriteria({
    type: 'VM',
    $pool: { __and: [{ __or: [firstPool.id] }, { __not: { __or: [secondPool.id] } }] },
    tags: { __and: [{ __or: [['test']] }, { __not: { __or: [['skip']] } }] },
    power_state: 'Running',
  })

  expect(findLabelledValues(wrapper)).toMatchObject({
    [t('power-state')]: 'Running',
    [t('resident-on')]: 'First pool',
    [t('not-resident-on')]: 'Second pool',
    [t('vms-tags')]: 'test',
  })
  expect(wrapper.findAllComponents(VtsTag).map(tag => tag.props('value'))).toEqual(['test', 'skip', 'xo:no-bak'])
  expect(findLinks(wrapper)).toEqual([
    ['First pool', '/pool/pool-1/dashboard'],
    ['Second pool', '/pool/pool-2/dashboard'],
  ])
})

it.each<[string, FrontXoVmBackupJob['vms'], string[]]>([
  ['power state', { type: 'VM', power_state: 'Running' }, [t('power-state')]],
  ['included pools', { type: 'VM', $pool: { __or: [firstPool.id] } }, [t('resident-on')]],
  ['excluded pools', { type: 'VM', $pool: { __not: { __or: [secondPool.id] } } }, [t('not-resident-on')]],
  ['excluded tags', { type: 'VM', tags: { __not: { __or: [['skip']] } } }, [t('excluded-vms-tags')]],
])('only shows the criteria set, with only the %s', (_, vms, labels) => {
  expect(Object.keys(findLabelledValues(mountCriteria(vms)))).toEqual([...labels, t('scope-preview')])
})

it('previews the matching VMs with their count', () => {
  const items = [toVmQueryPreviewItem('vm-1' as FrontXoVm['id'], 'Alpha', 'Running')]

  const preview = mountCriteria({ type: 'VM', power_state: 'Running' }, items).getComponent(BackupJobReviewScopePreview)

  expect(preview.props()).toMatchObject({ items, countLabel: t('n-vms', { n: 1 }) })
})
