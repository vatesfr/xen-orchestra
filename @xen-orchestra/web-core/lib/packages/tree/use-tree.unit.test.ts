import { defineTree } from '@core/packages/tree/define-tree.ts'
import type { UseTreeOptions } from '@core/packages/tree/types.ts'
import { useTree } from '@core/packages/tree/use-tree.ts'
import { computed, ref } from 'vue'

type Vm = { id: string; label: string; powerState: string }

type Host = { id: string; label: string; vms: Vm[] }

function createHost(vms: Vm[]): Host {
  return { id: 'host-1', label: 'Host 1', vms }
}

function createVm(id: string, powerState = 'Running'): Vm {
  return { id, label: id, powerState }
}

function setupTree(vms: Vm[], initialHaltedVms: Vm[] = [], options: Pick<UseTreeOptions, 'keepRemoved'> = {}) {
  const hosts = ref([createHost(vms)])
  const haltedVms = ref(initialHaltedVms)
  const frozen = ref(false)

  const definitions = computed(() => [
    ...defineTree('hosts', hosts.value, host => defineTree('vms', host.vms)),
    ...defineTree('vms', haltedVms.value),
  ])

  return { hosts, haltedVms, frozen, ...useTree(definitions, { frozen, ...options }) }
}

describe('useTree', () => {
  describe('flatNodes', () => {
    it('keeps the same array when only the data of the nodes changes', () => {
      const { hosts, flatNodes } = setupTree([createVm('vm-1'), createVm('vm-2')])
      const initialFlatNodes = flatNodes.value

      hosts.value = [createHost([createVm('vm-1', 'Halted'), createVm('vm-2')])]

      expect(flatNodes.value).toBe(initialFlatNodes)
    })

    it('gives the up-to-date node of a kept item', () => {
      const { hosts, flatNodes } = setupTree([createVm('vm-1'), createVm('vm-2')])
      const vmItem = flatNodes.value[1]

      hosts.value = [createHost([createVm('vm-1', 'Halted'), createVm('vm-2')])]

      expect(vmItem.node.data).toEqual(createVm('vm-1', 'Halted'))
    })

    it('gives a new array when a node is added', () => {
      const { hosts, flatNodes } = setupTree([createVm('vm-1')])
      const initialFlatNodes = flatNodes.value

      hosts.value = [createHost([createVm('vm-1'), createVm('vm-2')])]

      expect(flatNodes.value).not.toBe(initialFlatNodes)
      expect(flatNodes.value.map(item => item.id)).toEqual(['hosts.host-1', 'hosts.vms.vm-1', 'hosts.vms.vm-2'])
    })

    it('gives a new array when the nodes are reordered', () => {
      const { hosts, flatNodes } = setupTree([createVm('vm-1'), createVm('vm-2')])
      const initialFlatNodes = flatNodes.value

      hosts.value = [createHost([createVm('vm-2'), createVm('vm-1')])]

      expect(flatNodes.value).not.toBe(initialFlatNodes)
      expect(flatNodes.value.map(item => item.id)).toEqual(['hosts.host-1', 'hosts.vms.vm-2', 'hosts.vms.vm-1'])
    })

    it('gives a new array when a branch is collapsed', () => {
      const { flatNodes, collapsedIds } = setupTree([createVm('vm-1')])
      const initialFlatNodes = flatNodes.value

      collapsedIds.value = new Set(['hosts.host-1'])

      expect(flatNodes.value).not.toBe(initialFlatNodes)
      expect(flatNodes.value.map(item => item.id)).toEqual(['hosts.host-1'])
    })

    it('keeps the last known node of a removed item', () => {
      const { hosts, flatNodes } = setupTree([createVm('vm-1'), createVm('vm-2')])
      const removedVmItem = flatNodes.value[2]

      hosts.value = [createHost([createVm('vm-1')])]

      expect(removedVmItem.node.data).toEqual(createVm('vm-2'))
    })
  })

  describe('frozen', () => {
    it('keeps a removed node in place and flags it as removed', () => {
      const { hosts, frozen, flatNodes } = setupTree([createVm('vm-1'), createVm('vm-2'), createVm('vm-3')])
      const initialFlatNodes = flatNodes.value

      frozen.value = true
      hosts.value = [createHost([createVm('vm-1'), createVm('vm-3')])]

      expect(flatNodes.value).toBe(initialFlatNodes)
      expect(flatNodes.value.map(item => item.isRemoved)).toEqual([false, false, true, false])
      expect(flatNodes.value[2].node.data).toEqual(createVm('vm-2'))
    })

    it('drops a removed node and its children when keepRemoved returns false for it', () => {
      const { hosts, frozen, flatNodes } = setupTree([createVm('vm-1')], [createVm('vm-2', 'Halted')], {
        keepRemoved: node => node.treeId !== 'hosts',
      })
      expect(flatNodes.value).toHaveLength(3)

      frozen.value = true
      hosts.value = []

      expect(flatNodes.value.map(item => item.id)).toEqual(['vms.vm-2'])
    })

    it('hides a node added while frozen', () => {
      const { hosts, frozen, flatNodes } = setupTree([createVm('vm-1')])
      expect(flatNodes.value).toHaveLength(2)

      frozen.value = true
      hosts.value = [createHost([createVm('vm-0'), createVm('vm-1')])]

      expect(flatNodes.value.map(item => item.id)).toEqual(['hosts.host-1', 'hosts.vms.vm-1'])
    })

    it('keeps the order of the nodes while frozen', () => {
      const { hosts, frozen, flatNodes } = setupTree([createVm('vm-1'), createVm('vm-2')])
      expect(flatNodes.value).toHaveLength(3)

      frozen.value = true
      hosts.value = [createHost([createVm('vm-2'), createVm('vm-1')])]

      expect(flatNodes.value.map(item => item.id)).toEqual(['hosts.host-1', 'hosts.vms.vm-1', 'hosts.vms.vm-2'])
    })

    it('gives the up-to-date data of the kept nodes', () => {
      const { hosts, frozen, flatNodes } = setupTree([createVm('vm-1'), createVm('vm-2')])
      expect(flatNodes.value).toHaveLength(3)

      frozen.value = true
      hosts.value = [createHost([createVm('vm-1', 'Halted')])]

      expect(flatNodes.value[1].node.data).toEqual(createVm('vm-1', 'Halted'))
      expect(flatNodes.value[1].isRemoved).toBe(false)
    })

    it('keeps a node moved to another parent in place with its up-to-date data', () => {
      const { hosts, haltedVms, frozen, flatNodes } = setupTree([createVm('vm-1'), createVm('vm-2')])
      expect(flatNodes.value).toHaveLength(3)

      frozen.value = true
      hosts.value = [createHost([createVm('vm-2')])]
      haltedVms.value = [createVm('vm-1', 'Halted')]

      expect(flatNodes.value.map(item => item.id)).toEqual(['hosts.host-1', 'hosts.vms.vm-1', 'hosts.vms.vm-2'])
      expect(flatNodes.value[1].isRemoved).toBe(false)
      expect(flatNodes.value[1].node.data).toEqual(createVm('vm-1', 'Halted'))
    })

    it('shows a moved node under its new parent once unfrozen', () => {
      const { hosts, haltedVms, frozen, flatNodes } = setupTree([createVm('vm-1')], [createVm('vm-2', 'Halted')])
      expect(flatNodes.value).toHaveLength(3)

      frozen.value = true
      hosts.value = [createHost([createVm('vm-1'), createVm('vm-2')])]
      haltedVms.value = []

      expect(flatNodes.value.map(item => item.id)).toEqual(['hosts.host-1', 'hosts.vms.vm-1', 'vms.vm-2'])
      expect(flatNodes.value[2].isRemoved).toBe(false)
      expect(flatNodes.value[2].node.data).toEqual(createVm('vm-2'))

      frozen.value = false

      expect(flatNodes.value.map(item => item.id)).toEqual(['hosts.host-1', 'hosts.vms.vm-1', 'hosts.vms.vm-2'])
    })

    it('still collapses a branch while frozen', () => {
      const { hosts, frozen, flatNodes, collapsedIds } = setupTree([createVm('vm-1'), createVm('vm-2')])
      expect(flatNodes.value).toHaveLength(3)

      frozen.value = true
      hosts.value = [createHost([createVm('vm-1')])]
      collapsedIds.value = new Set(['hosts.host-1'])

      expect(flatNodes.value.map(item => item.id)).toEqual(['hosts.host-1'])

      collapsedIds.value = new Set()

      expect(flatNodes.value.map(item => item.id)).toEqual(['hosts.host-1', 'hosts.vms.vm-1', 'hosts.vms.vm-2'])
      expect(flatNodes.value[2].isRemoved).toBe(true)
    })

    it('shows the up-to-date structure once unfrozen', () => {
      const { hosts, frozen, flatNodes } = setupTree([createVm('vm-1'), createVm('vm-2')])
      expect(flatNodes.value).toHaveLength(3)

      frozen.value = true
      hosts.value = [createHost([createVm('vm-0'), createVm('vm-1')])]
      expect(flatNodes.value[2].isRemoved).toBe(true)

      frozen.value = false

      expect(flatNodes.value.map(item => item.id)).toEqual(['hosts.host-1', 'hosts.vms.vm-0', 'hosts.vms.vm-1'])
      expect(flatNodes.value.every(item => !item.isRemoved)).toBe(true)
    })
  })
})
