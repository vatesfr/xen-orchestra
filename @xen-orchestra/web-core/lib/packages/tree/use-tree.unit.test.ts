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

  describe('collapsedByDefault', () => {
    function setupCollapsedByDefaultTree() {
      const hasFilter = ref(false)

      const definitions = defineTree('hosts', [createHost([createVm('vm-1')])], host =>
        defineTree('groups', [{ id: 'group', label: 'Group' }], { collapsedByDefault: () => !hasFilter.value }, () =>
          defineTree('vms', host.vms)
        )
      )

      const tree = useTree(definitions)

      function getGroup() {
        return tree.nodes.value[0].rawChildren[0]
      }

      return { hasFilter, getGroup, ...tree }
    }

    const COLLAPSED_IDS = ['hosts.host-1', 'hosts.groups.group']

    const EXPANDED_IDS = [...COLLAPSED_IDS, 'hosts.groups.vms.vm-1']

    it('starts collapsed', () => {
      const { flatNodes, expandedIds } = setupCollapsedByDefaultTree()

      expect(flatNodes.value.map(item => item.id)).toEqual(COLLAPSED_IDS)
      expect(expandedIds.value).not.toContain('hosts.groups.group')
    })

    it('expands then collapses back when toggled', () => {
      const { flatNodes, expandedIds, getGroup } = setupCollapsedByDefaultTree()

      getGroup().toggleCollapse()

      expect(flatNodes.value.map(item => item.id)).toEqual(EXPANDED_IDS)
      expect(expandedIds.value).toContain('hosts.groups.group')

      getGroup().toggleCollapse()

      expect(flatNodes.value.map(item => item.id)).toEqual(COLLAPSED_IDS)
    })

    it('expands to show one of its nodes', () => {
      const { flatNodes, expandToNode } = setupCollapsedByDefaultTree()

      expandToNode('vm-1')

      expect(flatNodes.value.map(item => item.id)).toEqual(EXPANDED_IDS)
    })

    it('stays collapsed when one of its nodes is only looked for', () => {
      const { flatNodes, findNode } = setupCollapsedByDefaultTree()

      expect(findNode('vm-1')?.id).toBe('hosts.groups.vms.vm-1')
      expect(flatNodes.value.map(item => item.id)).toEqual(COLLAPSED_IDS)
    })

    it('collapses with its parent, and stays collapsed when its parent is expanded back', () => {
      const { nodes, flatNodes, getGroup } = setupCollapsedByDefaultTree()
      getGroup().toggleCollapse()

      nodes.value[0].toggleCollapse()
      nodes.value[0].toggleCollapse()

      expect(flatNodes.value.map(item => item.id)).toEqual(COLLAPSED_IDS)
    })

    it('follows its default state when it changes', () => {
      const { hasFilter, flatNodes } = setupCollapsedByDefaultTree()

      hasFilter.value = true

      expect(flatNodes.value.map(item => item.id)).toEqual(EXPANDED_IDS)
    })
  })

  describe('isFilteredOut', () => {
    function setupFilteredTree(filter: string | undefined) {
      const predicate = ({ label }: { label: unknown }) => (filter === undefined ? undefined : label === filter)

      const definitions = defineTree('hosts', [createHost([createVm('vm-1'), createVm('vm-2')])], { predicate }, host =>
        defineTree('vms', host.vms, { predicate })
      )

      const { findNode, nodes } = useTree(definitions)

      return { nodes, isFilteredOut: (objectId: string) => findNode(objectId)?.isFilteredOut }
    }

    it('is true only for the nodes which neither match the filter nor contain a match', () => {
      const { isFilteredOut } = setupFilteredTree('vm-1')

      expect(isFilteredOut('host-1')).toBe(false)
      expect(isFilteredOut('vm-1')).toBe(false)
      expect(isFilteredOut('vm-2')).toBe(true)
    })

    it('is false for the nodes of a branch which matches the filter', () => {
      const { isFilteredOut } = setupFilteredTree('Host 1')

      expect(isFilteredOut('vm-1')).toBe(false)
    })

    it('is true for a branch without any match', () => {
      const { isFilteredOut } = setupFilteredTree('vm-3')

      expect(isFilteredOut('host-1')).toBe(true)
    })

    it('is false for a node which is only hidden by its collapsed parent', () => {
      const { nodes, isFilteredOut } = setupFilteredTree(undefined)

      nodes.value[0].toggleCollapse(true)

      expect(isFilteredOut('vm-1')).toBe(false)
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
