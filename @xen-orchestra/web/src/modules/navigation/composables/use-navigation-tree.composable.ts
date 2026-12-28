import { usePoolServerStatus } from '@/modules/pool/composables/use-pool-server-status.composable.ts'
import { useXoSiteTreeDefinitions } from '@/modules/site/composables/xo-site-tree-definitions.composable.ts'
import type { HostBranch, PoolBranch, VmLeaf } from '@/modules/treeview/types/tree.type.ts'
import type { TreeNode } from '@core/packages/tree/types.ts'
import { useTreeCollapse } from '@core/composables/tree-collapse.composable.ts'
import { useTreeFilter } from '@core/composables/tree-filter.composable.ts'
import { useTree } from '@core/packages/tree/use-tree.ts'
import type { MaybeRefOrGetter } from 'vue'

export function useNavigationTree(options: { frozen?: MaybeRefOrGetter<boolean> } = {}) {
  const { filter, predicate, isSearching, hasFilter } = useTreeFilter()

  const { definitions, isReady } = useXoSiteTreeDefinitions(predicate, hasFilter)

  const { isPoolConnected } = usePoolServerStatus()

  function keepRemoved(node: TreeNode) {
    if (node.discriminator === 'site' || node.discriminator === 'group') {
      return true
    }

    const poolId =
      node.discriminator === 'pool' ? (node as PoolBranch).data.id : (node as HostBranch | VmLeaf).data.$pool

    return isPoolConnected(poolId)
  }

  const collapsedIds = useTreeCollapse('site.collapsed', filter, hasFilter)

  const { flatNodes, flatNodeIndexById, findNode, expandToNode } = useTree(definitions, {
    collapsedIds,
    frozen: options.frozen,
    keepRemoved,
  })

  return {
    isReady,
    treeItems: flatNodes,
    treeItemIndexById: flatNodeIndexById,
    filter,
    hasFilter,
    isSearching,
    findNode,
    expandToNode,
  }
}
