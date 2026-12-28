import { BranchDefinition } from '@core/packages/tree/branch-definition.ts'
import { buildNodes } from '@core/packages/tree/build-nodes.ts'
import { LeafDefinition } from '@core/packages/tree/leaf-definition.ts'
import type {
  DefinitionToTreeNode,
  FlatTreeNode,
  TreeContext,
  TreeNode,
  TreeNodeDefinition,
  TreeNodeId,
  UseTreeOptions,
} from '@core/packages/tree/types.ts'
import { computed, type MaybeRefOrGetter, reactive, ref, toValue } from 'vue'

function haveSameStructure(previous: FlatTreeNode[], next: FlatTreeNode[]) {
  return (
    previous.length === next.length &&
    previous.every((flatNode, index) => flatNode.id === next[index].id && flatNode.depth === next[index].depth)
  )
}

function createNodesMap(nodes: TreeNode[]) {
  const nodesMap = new Map<TreeNodeId, TreeNode>()

  function traverse(node: TreeNode) {
    nodesMap.set(node.id, node)

    if (node.isBranch) {
      node.rawChildren.forEach(traverse)
    }
  }

  nodes.forEach(traverse)

  return nodesMap
}

function getObjectKey(node: TreeNode) {
  return `${node.treeId}.${node.dataId}`
}

function toFrozenDefinitions(
  nodes: TreeNode[],
  findLiveNode: (node: TreeNode) => TreeNode | undefined,
  keepRemoved: (node: TreeNode) => boolean
): TreeNodeDefinition[] {
  return nodes
    .filter(node => findLiveNode(node) !== undefined || keepRemoved(node))
    .map(node => {
      const data = findLiveNode(node)?.data ?? node.data

      return node.isBranch
        ? new BranchDefinition(
            node.treeId,
            data,
            node.options,
            toFrozenDefinitions(node.rawChildren, findLiveNode, keepRemoved)
          )
        : new LeafDefinition(node.treeId, data, node.options)
    })
}

export function useTree<
  TDefinition extends TreeNodeDefinition,
  TTreeNode extends DefinitionToTreeNode<TDefinition> = DefinitionToTreeNode<TDefinition>,
>(definitions: MaybeRefOrGetter<TDefinition[]>, options: UseTreeOptions = {}) {
  const selectedIds = ref(new Set<TreeNodeId>())
  const collapsedIds = options.collapsedIds ?? ref(new Set<TreeNodeId>())
  const activeId = ref<TreeNodeId>()

  const context = reactive({
    allowMultiSelect: options.allowMultiSelect ?? false,
    selectedIds,
    collapsedIds,
    activeId,
  }) as TreeContext

  const liveNodes = computed(() => {
    const nodes = buildNodes<TDefinition, TTreeNode>(toValue(definitions), context)

    if (options.collapse) {
      nodes.forEach(node => node.isBranch && node.toggleCollapse(false, true))
    }

    return nodes
  })

  const liveNodesMap = computed(() => createNodesMap(liveNodes.value))

  const liveNodesByObjectKey = computed(
    () => new Map(Array.from(liveNodesMap.value.values(), node => [getObjectKey(node), node]))
  )

  const findLiveNode = (node: TreeNode) =>
    liveNodesMap.value.get(node.id) ?? liveNodesByObjectKey.value.get(getObjectKey(node))

  const keepRemoved = (node: TreeNode) => options.keepRemoved?.(node) ?? true

  const nodes = computed<TTreeNode[]>(previousNodes => {
    if (previousNodes === undefined || !toValue(options.frozen)) {
      return liveNodes.value
    }

    return buildNodes<TDefinition, TTreeNode>(
      toFrozenDefinitions(previousNodes, findLiveNode, keepRemoved) as TDefinition[],
      context
    )
  })

  const nodesMap = computed(() => (nodes.value === liveNodes.value ? liveNodesMap.value : createNodesMap(nodes.value)))

  const visibleNodes = computed(() => nodes.value.filter(node => !node.isExcluded))

  const flatNodes = computed<FlatTreeNode[]>(previousFlatNodes => {
    const result: FlatTreeNode[] = []

    const flatten = (list: TreeNode[]) => {
      for (const node of list) {
        const id = node.id
        result.push({
          id,
          depth: node.depth,
          get node() {
            return nodesMap.value.get(id) ?? node
          },
          get isRemoved() {
            return findLiveNode(node) === undefined
          },
        })
        if (node.isBranch && !node.isCollapsed) {
          flatten(node.children)
        }
      }
    }

    flatten(visibleNodes.value)

    return previousFlatNodes !== undefined && haveSameStructure(previousFlatNodes, result) ? previousFlatNodes : result
  })

  const flatNodeIndexById = computed(() => {
    const index = new Map<TreeNodeId, number>()
    const list = flatNodes.value
    for (let i = 0; i < list.length; i++) {
      index.set(list[i].id, i)
    }
    return index
  })

  const getNode = (id: TreeNodeId | undefined) => (id !== undefined ? nodesMap.value.get(id) : undefined)
  const getNodes = (ids: TreeNodeId[]) => ids.map(getNode).filter(node => node !== undefined) as TreeNode[]

  const getHierarchy = (node: TreeNode | undefined) => {
    const path: TreeNode[] = []
    while (node) {
      path.unshift(node)
      node = node.parent
    }
    return path
  }

  function findNodeByObjectId(nodes: TreeNode[], objectId: string | number): TreeNode | undefined {
    for (const node of nodes) {
      if (node && node.data !== undefined && String(node.dataId) === String(objectId)) {
        return node
      }
      if (node && node.isBranch && node.hasChildren) {
        const foundNode = findNodeByObjectId(node.rawChildren, objectId)
        if (foundNode) {
          return foundNode
        }
      }
    }
    return undefined
  }

  const findNode = (objectId: string | number) => findNodeByObjectId(nodes.value, objectId)

  const expandToNode = (objectId: string | number): TreeNode | undefined => {
    const node = findNode(objectId)
    if (!node) {
      return undefined
    }

    getHierarchy(node).forEach(ancestor => {
      if (ancestor.isBranch) {
        ancestor.toggleCollapse(false)
      }
    })

    return node
  }

  const selectedNodes = computed(() => getNodes(Array.from(selectedIds.value.values())))
  const expandedIds = computed(() =>
    Array.from(nodesMap.value.values())
      .filter(node => !node.isBranch || !node.isCollapsed)
      .map(node => node.id)
  )
  const activeNode = computed(() => getNode(activeId.value))

  const selectedLabel = computed(() => {
    if (typeof options.selectedLabel === 'function') {
      return options.selectedLabel(selectedNodes.value)
    }

    if (typeof options.selectedLabel === 'object' && selectedNodes.value.length > options.selectedLabel.max) {
      return options.selectedLabel.fn(selectedNodes.value.length)
    }

    return selectedNodes.value.map(node => node.label).join(', ')
  })

  return {
    nodes: visibleNodes,
    flatNodes,
    flatNodeIndexById,
    activeId,
    activeNode,
    selectedIds,
    selectedNodes,
    selectedLabel,
    collapsedIds,
    expandedIds,
    options,
    findNode,
    expandToNode,
  }
}
