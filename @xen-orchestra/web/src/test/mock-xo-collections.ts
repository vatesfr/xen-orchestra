import type { FrontXoHost } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import type { FrontXoNetwork } from '@/modules/network/remote-resources/use-xo-network-collection.ts'
import { getEncryptedEncapsulationsByPool, isPrivateNetwork } from '@/modules/network/utils/xo-network.util.ts'
import type { FrontXoPbd } from '@/modules/pbd/remote-resources/use-xo-pbd-collection.ts'
import type { FrontXoPif } from '@/modules/pif/remote-resources/use-xo-pif-collection.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import type { FrontXoVdi } from '@/modules/vdi/remote-resources/use-xo-vdi-collection.ts'
import type { FrontXoVmTemplate } from '@/modules/vm/remote-resources/use-xo-vm-template-collection.ts'
import { createPool } from '@/test/create-pool.ts'
import { createCollectionMock } from '@/test/define-collection-mock.ts'
import { findById } from '@/test/find-by-id.ts'
import { computedGroupBy } from '@/test/group-by.ts'
import { defineMockState } from '@/test/shared-mocks.ts'
import { defineModuleMock, defineModuleMocks } from '@/test/spy-on-module.ts'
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

const useXoPoolCollection = createCollectionMock(state, {
  singular: 'Pool',
  plural: 'Pools',
  extra: ({ pools }) => ({
    hasPoolById: (id: FrontXoPool['id']) => findById(pools.value, id) !== undefined,
  }),
})

// The master of a pool is the host its `master` names, as in the real collection
function getMasterHostByPoolId(poolId: FrontXoPool['id']) {
  const masterHostId = findById(state.pools.value, poolId)?.master

  return masterHostId === undefined ? undefined : findById(state.hosts.value, masterHostId)
}

const useXoHostCollection = createCollectionMock(state, {
  singular: 'Host',
  plural: 'Hosts',
  extra: ({ hosts, pools }) => ({
    areHostsFetching: ref(false),
    hostsByPool: computedGroupBy(hosts, host => host.$pool),
    isMasterHost: (hostId: FrontXoHost['id']) => pools.value.some(pool => pool.master === hostId),
    getMasterHostByPoolId,
  }),
})

const useXoSrCollection = createCollectionMock(state, {
  singular: 'Sr',
  plural: 'Srs',
  extra: ({ vdiIsosBySrName }) => ({ vdiIsosBySrName }),
})

const useXoNetworkCollection = createCollectionMock(state, {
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
})

const useXoPbdCollection = createCollectionMock(state, {
  singular: 'Pbd',
  plural: 'Pbds',
  extra: ({ pbds }) => ({ pbdsBySr: computedGroupBy(pbds, pbd => pbd.SR) }),
})

const useXoPifCollection = createCollectionMock(state, {
  singular: 'Pif',
  plural: 'Pifs',
  extra: ({ pifs }) => ({
    pifsByHost: computedGroupBy(pifs, pif => pif.$host),
    getPifsByNetworkId: (networkId: FrontXoNetwork['id']) => pifs.value.filter(pif => pif.$network === networkId),
  }),
})

const useXoVmTemplateCollection = createCollectionMock(state, {
  singular: 'Template',
  plural: 'Templates',
  extra: ({ templates }) => ({
    vmsTemplatesByPool: computedGroupBy(templates, template => template.$pool),
  }),
})

// Replaces the modules of the given collections in every test of the file: call it at the top level of the test file
export const mockXoCollections = defineModuleMocks({
  host: defineModuleMock(
    () => import('@/modules/host/remote-resources/use-xo-host-collection.ts'),
    'useXoHostCollection',
    useXoHostCollection
  ),
  network: defineModuleMock(
    () => import('@/modules/network/remote-resources/use-xo-network-collection.ts'),
    'useXoNetworkCollection',
    useXoNetworkCollection
  ),
  pbd: defineModuleMock(
    () => import('@/modules/pbd/remote-resources/use-xo-pbd-collection.ts'),
    'useXoPbdCollection',
    useXoPbdCollection
  ),
  pif: defineModuleMock(
    () => import('@/modules/pif/remote-resources/use-xo-pif-collection.ts'),
    'useXoPifCollection',
    useXoPifCollection
  ),
  pool: defineModuleMock(
    () => import('@/modules/pool/remote-resources/use-xo-pool-collection.ts'),
    'useXoPoolCollection',
    useXoPoolCollection
  ),
  sr: defineModuleMock(
    () => import('@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'),
    'useXoSrCollection',
    useXoSrCollection
  ),
  vmTemplate: defineModuleMock(
    () => import('@/modules/vm/remote-resources/use-xo-vm-template-collection.ts'),
    'useXoVmTemplateCollection',
    useXoVmTemplateCollection
  ),
})
