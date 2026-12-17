import BackupJobBackedUpVmsConfigurationCard from '@/modules/backup-job/components/backed-up-vms/BackupJobBackedUpVmsConfigurationCard.vue'
import type { FrontXoVmBackupJob } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createVmBackupJob } from '@/test/create-backup-job.ts'
import { createPool } from '@/test/create-pool.ts'
import { createVm } from '@/test/create-vm.ts'
import { findLabelledValues } from '@/test/find-rendered-values.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { xoCollectionsMock, mockXoCollections } from '@/test/mock-xo-collections.ts'
import { vmCollectionMock, mockXoVmCollection } from '@/test/mock-xo-vm-collection.ts'
import { mockXoVmDeviceCollections } from '@/test/mock-xo-vm-device-collections.ts'
import VtsTag from '@core/components/tag/VtsTag.vue'
import { findLinks } from '@core-test/find-links.ts'
import { mount } from '@vue/test-utils'

mockXoVmCollection()

mockXoCollections('pool')

mockXoVmDeviceCollections('vbd', 'vdi')

const firstPool = createPool({ id: 'pool-1' as FrontXoPool['id'], name_label: 'First pool' })
const secondPool = createPool({ id: 'pool-2' as FrontXoPool['id'], name_label: 'Second pool' })

beforeEach(() => {
  vmCollectionMock.reset()
  xoCollectionsMock.reset()
  xoCollectionsMock.pools.value = [firstPool, secondPool]
})

function mountCard(vms: FrontXoVmBackupJob['vms']) {
  return mount(BackupJobBackedUpVmsConfigurationCard, {
    props: { backupJob: createVmBackupJob({ vms }) },
    global: createGlobalTestConfig(),
  })
}

const smartModeVms: FrontXoVmBackupJob['vms'] = {
  type: 'VM',
  $pool: { __and: [{ __or: [firstPool.id] }, { __not: { __or: [secondPool.id] } }] },
  tags: { __and: [{ __or: [['test']] }, { __not: { __or: [['skip']] } }] },
  power_state: 'Running',
}

it('only shows a manual selection for VMs picked by hand', () => {
  vmCollectionMock.vms.value = [createVm({ id: 'vm-1' as FrontXoVm['id'] })]

  expect(findLabelledValues(mountCard({ id: 'vm-1' as FrontXoVm['id'] }))).toEqual({
    [t('selection-query')]: t('manual-selection'),
  })
})

it('shows the query of a dynamic selection', () => {
  expect(findLabelledValues(mountCard('vm:(tags:test)' as unknown as FrontXoVmBackupJob['vms']))).toEqual({
    [t('selection-query')]: t('dynamic-selection'),
    [t('scope')]: 'tags:test',
  })
})

it('shows the filters of the smart mode', () => {
  const wrapper = mountCard(smartModeVms)

  expect(findLabelledValues(wrapper)).toMatchObject({
    [t('smart-mode')]: t('enabled'),
    [t('power-state')]: 'Running',
    [t('resident-on')]: 'First pool',
    [t('not-resident-on')]: 'Second pool',
  })
  expect(findLabelledValues(wrapper)).not.toHaveProperty(t('selection-query'))
  expect(wrapper.findAllComponents(VtsTag).map(tag => tag.props('value'))).toEqual(['test', 'skip', 'xo:no-bak'])
})

it('links the pools to their dashboard', () => {
  expect(findLinks(mountCard(smartModeVms))).toEqual([
    ['First pool', '/pool/pool-1/dashboard'],
    ['Second pool', '/pool/pool-2/dashboard'],
  ])
})

it('always excludes the VMs tagged xo:no-bak in the smart mode', () => {
  const wrapper = mountCard({ type: 'VM', tags: { __or: [['test']] } })

  expect(wrapper.findAllComponents(VtsTag).map(tag => tag.props('value'))).toEqual(['test', 'xo:no-bak'])
})

it('leaves the pools and the power state empty for a smart mode without them', () => {
  expect(findLabelledValues(mountCard({ type: 'VM', tags: { __or: [['test']] } }))).toMatchObject({
    [t('power-state')]: '',
    [t('resident-on')]: '',
    [t('not-resident-on')]: '',
  })
})

it('shows a smart mode without criteria as all the VMs', () => {
  expect(findLabelledValues(mountCard({ type: 'VM' }))).toEqual({ [t('selection-query')]: t('all-objects-vms') })
})
