import { defineTree } from '@core/packages/tree/define-tree.ts'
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

function setupTree(vms: Vm[]) {
  const hosts = ref([createHost(vms)])

  const definitions = computed(() => defineTree('hosts', hosts.value, host => defineTree('vms', host.vms)))

  return { hosts, ...useTree(definitions) }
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
})
