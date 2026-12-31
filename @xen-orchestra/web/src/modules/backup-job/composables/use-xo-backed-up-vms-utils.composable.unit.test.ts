import { useXoBackedUpVmsUtils } from '@/modules/backup-job/composables/use-xo-backed-up-vms-utils.composable.ts'
import type { FrontXoVmBackupJob } from '@/modules/backup-job/remote-resources/use-xo-backup-job-collection.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createPool } from '@/test/create-pool.ts'
import { createVm } from '@/test/create-vm.ts'
import { xoCollectionsMock, mockXoCollections } from '@/test/mock-xo-collections.ts'
import { vmCollectionMock, mockXoVmCollection } from '@/test/mock-xo-vm-collection.ts'
import { mockXoVmDeviceCollections } from '@/test/mock-xo-vm-device-collections.ts'
import { mountComposableWithI18n } from '@/test/mount-composable.ts'
import { ref } from 'vue'

mockXoVmCollection()

mockXoCollections('pool')

mockXoVmDeviceCollections('vbd', 'vdi')

const firstPool = createPool({ id: 'pool-1' as FrontXoPool['id'], name_label: 'First pool' })
const secondPool = createPool({ id: 'pool-2' as FrontXoPool['id'], name_label: 'Second pool' })

const taggedVm = createVm({ id: 'vm-1' as FrontXoVm['id'], tags: ['test'] })
const untaggedVm = createVm({ id: 'vm-2' as FrontXoVm['id'], tags: [] })
const noBakVm = createVm({ id: 'vm-3' as FrontXoVm['id'], tags: ['test', 'xo:no-bak'] })

beforeEach(() => {
  vmCollectionMock.reset()
  xoCollectionsMock.reset()
  vmCollectionMock.vms.value = [taggedVm, untaggedVm, noBakVm]
  xoCollectionsMock.pools.value = [firstPool, secondPool]
})

function mountBackedUpVms(backedUpVms: FrontXoVmBackupJob['vms']) {
  return mountComposableWithI18n(() => useXoBackedUpVmsUtils(ref(backedUpVms)))
}

describe('useXoBackedUpVmsUtils', () => {
  describe('VMs picked by hand', () => {
    it('lists the picked VMs, as a manual selection', () => {
      const result = mountBackedUpVms({ id: { __or: [taggedVm.id, untaggedVm.id] } })

      expect(result.selectionType).toBe('manual')
      expect(result.selectionTypeLabel).toBe(result.t('manual-selection'))
      expect(result.hasSmartModeCriteria).toBe(false)
      expect(result.backedUpVms.map(vm => vm.id)).toEqual([taggedVm.id, untaggedVm.id])
      expect(result.backedUpVmsCount).toBe(2)
      expect(result.smartModeTags).toBeUndefined()
      expect(result.smartModePools).toBeUndefined()
      expect(result.smartModePowerState).toBeUndefined()
    })
  })

  describe('smart mode', () => {
    it('lists the VMs matching the smart mode, except the ones tagged xo:no-bak', () => {
      const result = mountBackedUpVms({ type: 'VM', tags: { __or: [['test']] } })

      expect(result.selectionType).toBe('smart')
      expect(result.hasSmartModeCriteria).toBe(true)
      expect(result.backedUpVms.map(vm => vm.id)).toEqual([taggedVm.id])
    })

    it.each([{}, { type: 'VM' }])('treats a smart mode without criteria (%o) as all the VMs', backedUpVms => {
      const result = mountBackedUpVms(backedUpVms as FrontXoVmBackupJob['vms'])

      expect(result.selectionType).toBe('all')
      expect(result.selectionTypeLabel).toBe(result.t('all-objects-vms'))
      expect(result.hasSmartModeCriteria).toBe(false)
      expect(result.backedUpVms.map(vm => vm.id)).toEqual([taggedVm.id, untaggedVm.id])
    })

    it('reads the included and excluded tags, always excluding xo:no-bak', () => {
      const result = mountBackedUpVms({
        type: 'VM',
        tags: { __and: [{ __or: [['test']] }, { __not: { __or: [['skip']] } }] },
      })

      expect(result.smartModeTags).toEqual({ included: ['test'], excluded: ['skip', 'xo:no-bak'] })
    })

    it('excludes only xo:no-bak when no tag is excluded', () => {
      const result = mountBackedUpVms({ type: 'VM', tags: { __or: [['test']] } })

      expect(result.smartModeTags).toEqual({ included: ['test'], excluded: ['xo:no-bak'] })
    })

    it('reads the pools the VMs must and must not be resident on', () => {
      const result = mountBackedUpVms({
        type: 'VM',
        $pool: { __and: [{ __or: [firstPool.id] }, { __not: { __or: [secondPool.id] } }] },
      })

      expect(result.smartModePools).toEqual({ included: [firstPool], excluded: [secondPool] })
    })

    it('reads no excluded pool when no pool is excluded', () => {
      const result = mountBackedUpVms({ type: 'VM', $pool: { __or: [firstPool.id] } })

      expect(result.smartModePools).toEqual({ included: [firstPool], excluded: [] })
    })

    it('reads no included pool when pools are only excluded', () => {
      const result = mountBackedUpVms({ type: 'VM', $pool: { __not: { __or: [secondPool.id] } } })

      expect(result.smartModePools).toEqual({ included: [], excluded: [secondPool] })
    })

    it('reads the power state of the VMs', () => {
      expect(mountBackedUpVms({ type: 'VM', power_state: 'Running' }).smartModePowerState).toBe('Running')
    })
  })

  describe('dynamic selection query', () => {
    it('lists the VMs matching the query, except the ones tagged xo:no-bak', () => {
      const result = mountBackedUpVms('vm:(tags:test)' as unknown as FrontXoVmBackupJob['vms'])

      expect(result.backedUpVmsExpression).toBe('tags:test')
      expect(result.selectionType).toBe('smart')
      expect(result.selectionTypeLabel).toBe(result.t('dynamic-selection'))
      expect(result.hasSmartModeCriteria).toBe(false)
      expect(result.backedUpVms.map(vm => vm.id)).toEqual([taggedVm.id])
    })
  })
})
