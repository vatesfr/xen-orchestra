import type {
  FrontXoHost,
  useXoHostCollection as realUseXoHostCollection,
} from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import type {
  FrontXoNetwork,
  useXoNetworkCollection as realUseXoNetworkCollection,
} from '@/modules/network/remote-resources/use-xo-network-collection.ts'
import { getEncryptedEncapsulationsByPool, isPrivateNetwork } from '@/modules/network/utils/xo-network.util.ts'
import type {
  FrontXoPbd,
  useXoPbdCollection as realUseXoPbdCollection,
} from '@/modules/pbd/remote-resources/use-xo-pbd-collection.ts'
import type {
  FrontXoPif,
  useXoPifCollection as realUseXoPifCollection,
} from '@/modules/pif/remote-resources/use-xo-pif-collection.ts'
import type {
  FrontXoPool,
  useXoPoolCollection as realUseXoPoolCollection,
} from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import type {
  FrontXoSr,
  useXoSrCollection as realUseXoSrCollection,
} from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import type { FrontXoVdi } from '@/modules/vdi/remote-resources/use-xo-vdi-collection.ts'
import type {
  FrontXoVmTemplate,
  useXoVmTemplateCollection as realUseXoVmTemplateCollection,
} from '@/modules/vm/remote-resources/use-xo-vm-template-collection.ts'
import { createPool } from '@/test/create-pool.ts'
import { createCollectionMock } from '@/test/define-collection-mock.ts'
import { findById } from '@/test/find-by-id.ts'
import { computedGroupBy } from '@/test/group-by.ts'
import { defineMockState } from '@/test/shared-mocks.ts'
import { defineModuleMocks } from '@/test/spy-on-module.ts'
import { SDN_CONTROLLER_PRIVATE_NETWORK_UUID_KEY } from '@vates/types'
import { computed, ref } from 'vue'

const state = defineMockState(() => ({
  pools: [] as FrontXoPool[],
  arePoolsReady: true,
  hasPoolFetchError: false,
  hosts: [] as FrontXoHost[],
  areHostsReady: true,
  hasHostFetchError: false,
  srs: [] as FrontXoSr[],
  areSrsReady: true,
  hasSrFetchError: false,
  pbds: [] as FrontXoPbd[],
  networks: [] as FrontXoNetwork[],
  areNetworksReady: true,
  pifs: [] as FrontXoPif[],
  vdiIsosBySrName: {} as Record<string, FrontXoVdi[]>,
  templates: [] as FrontXoVmTemplate[],
  areTemplatesReady: true,
}))

// Shared state of the mocked collections: a test sets the objects it needs
export const xoCollectionsMock = {
  ...state,
  // A host leads its pool once that pool names it its master
  seedMasterHost(host: FrontXoHost) {
    state.pools.value = [createPool({ id: host.$pool, master: host.id })]
  },
}

// Mocked with `mockXoCollections(...collections)`: every mocked module picks its own export
export const useXoPoolCollection = createCollectionMock(state, {
  singular: 'Pool',
  plural: 'Pools',
  extra: ({ pools, hasPoolFetchError }) => ({
    hasPoolFetchError,
    hasPoolById: (id: FrontXoPool['id']) => findById(pools.value, id) !== undefined,
  }),
}) as unknown as typeof realUseXoPoolCollection

// The master of a pool is the host its `master` names, as in the real collection
function getMasterHostByPoolId(poolId: FrontXoPool['id']) {
  const masterHostId = findById(state.pools.value, poolId)?.master

  return masterHostId === undefined ? undefined : findById(state.hosts.value, masterHostId)
}

export const useXoHostCollection = createCollectionMock(state, {
  singular: 'Host',
  plural: 'Hosts',
  extra: ({ hosts, pools, hasHostFetchError }) => ({
    areHostsFetching: ref(false),
    hasHostFetchError,
    hostsByPool: computedGroupBy(hosts, host => host.$pool),
    isMasterHost: (hostId: FrontXoHost['id']) => pools.value.some(pool => pool.master === hostId),
    getMasterHostByPoolId,
  }),
}) as unknown as typeof realUseXoHostCollection

export const useXoSrCollection = createCollectionMock(state, {
  singular: 'Sr',
  plural: 'Srs',
  extra: ({ hasSrFetchError, vdiIsosBySrName }) => ({ hasSrFetchError, vdiIsosBySrName }),
}) as unknown as typeof realUseXoSrCollection

export const useXoNetworkCollection = createCollectionMock(state, {
  singular: 'Network',
  plural: 'Networks',
  extra: ({ networks }) => ({
    encryptedEncapsulationsByPool: computed(() => getEncryptedEncapsulationsByPool(networks.value)),
    privateNetworksByUuid: computedGroupBy(
      networks,
      network => network.other_config[SDN_CONTROLLER_PRIVATE_NETWORK_UUID_KEY],
      isPrivateNetwork
    ),
  }),
}) as unknown as typeof realUseXoNetworkCollection

export const useXoPbdCollection = createCollectionMock(state, {
  singular: 'Pbd',
  plural: 'Pbds',
  extra: ({ pbds }) => ({ pbdsBySr: computedGroupBy(pbds, pbd => pbd.SR) }),
}) as unknown as typeof realUseXoPbdCollection

export const useXoPifCollection = createCollectionMock(state, {
  singular: 'Pif',
  plural: 'Pifs',
  extra: ({ pifs }) => ({
    pifsByHost: computedGroupBy(pifs, pif => pif.$host),
    getPifsByNetworkId: (networkId: FrontXoNetwork['id']) => pifs.value.filter(pif => pif.$network === networkId),
  }),
}) as unknown as typeof realUseXoPifCollection

export const useXoVmTemplateCollection = createCollectionMock(state, {
  singular: 'Template',
  plural: 'Templates',
  extra: ({ templates }) => ({
    vmsTemplatesByPool: computedGroupBy(templates, template => template.$pool),
  }),
}) as unknown as typeof realUseXoVmTemplateCollection

// Replaces the modules of the given collections in every test of the file: call it at the top level of the test file
export const mockXoCollections = defineModuleMocks(
  {
    host: () => import('@/modules/host/remote-resources/use-xo-host-collection.ts'),
    network: () => import('@/modules/network/remote-resources/use-xo-network-collection.ts'),
    pbd: () => import('@/modules/pbd/remote-resources/use-xo-pbd-collection.ts'),
    pif: () => import('@/modules/pif/remote-resources/use-xo-pif-collection.ts'),
    pool: () => import('@/modules/pool/remote-resources/use-xo-pool-collection.ts'),
    sr: () => import('@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'),
    vmTemplate: () => import('@/modules/vm/remote-resources/use-xo-vm-template-collection.ts'),
  },
  () => import('@/test/mock-xo-collections.ts')
)
