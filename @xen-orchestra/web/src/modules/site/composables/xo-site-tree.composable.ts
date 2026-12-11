import { useXoHostCollection } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import { usePoolServerStatus } from '@/modules/pool/composables/use-pool-server-status.composable.ts'
import { useXoPoolCollection } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import type { XoSite } from '@/modules/site/types/xo-site.type.ts'
import type { HostBranch, PoolBranch, VmLeaf } from '@/modules/treeview/types/tree.type.ts'
import { useXoVmCollection } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { XOA_NAME } from '@/shared/constants.ts'
import type { TreeNode } from '@core/packages/tree/types.ts'
import { useTreeCollapse } from '@core/composables/tree-collapse.composable.ts'
import { useTreeFilter } from '@core/composables/tree-filter.composable.ts'
import { defineTree } from '@core/packages/tree/define-tree.ts'
import { useTree } from '@core/packages/tree/use-tree.ts'
import { logicAnd } from '@vueuse/math'
import { computed, type MaybeRefOrGetter } from 'vue'

export function useXoSiteTree(options: { frozen?: MaybeRefOrGetter<boolean> } = {}) {
  const { pools, arePoolsReady } = useXoPoolCollection()
  const { hostsByPool, areHostsReady } = useXoHostCollection()
  const { vmsByHost, hostLessVmsByPool, areVmsReady } = useXoVmCollection()
  const { isPoolConnected } = usePoolServerStatus()
  const { filter, predicate, isSearching, hasFilter } = useTreeFilter()

  function keepRemoved(node: TreeNode) {
    if (node.discriminator === 'site') {
      return true
    }

    const poolId =
      node.discriminator === 'pool' ? (node as PoolBranch).data.id : (node as HostBranch | VmLeaf).data.$pool

    return isPoolConnected(poolId)
  }

  const site: XoSite = {
    id: 'site-root',
    type: 'site',
    name_label: XOA_NAME,
  }

  const sites = computed(() => [site])

  const isReady = logicAnd(arePoolsReady, areHostsReady, areVmsReady)

  const definitions = computed(() =>
    defineTree(
      'sites',
      sites.value,
      {
        getLabel: 'name_label',
        discriminator: 'site',
      },
      () => [
        ...defineTree(
          'pools',
          pools.value,
          {
            getLabel: 'name_label',
            predicate,
            discriminator: 'pool',
          },
          pool => [
            ...defineTree(
              'hosts',
              hostsByPool.value.get(pool.id) ?? [],
              {
                getLabel: 'name_label',
                predicate,
                discriminator: 'host',
              },
              host =>
                defineTree('vms', vmsByHost.value.get(host.id) ?? [], {
                  getLabel: 'name_label',
                  predicate,
                  discriminator: 'vm',
                })
            ),
            ...defineTree('vms', hostLessVmsByPool.value.get(pool.id) ?? [], {
              getLabel: 'name_label',
              predicate,
              discriminator: 'vm',
            }),
          ]
        ),
      ]
    )
  )

  const collapsedIds = useTreeCollapse('site.collapsed', filter, hasFilter)

  const { flatNodes, flatNodeIndexById, expandToNode } = useTree(definitions, {
    collapsedIds,
    frozen: options.frozen,
    keepRemoved,
  })

  return {
    isReady,
    treeItems: flatNodes,
    treeItemIndexById: flatNodeIndexById,
    filter,
    isSearching,
    expandToNode,
  }
}
