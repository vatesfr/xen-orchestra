import NewPrivateNetworkDrawer from '@/modules/network/components/drawer/NewPrivateNetworkDrawer.vue'
import { useNewPrivateNetwork } from '@/modules/network/composables/use-new-private-network.composable.ts'
import {
  type NewPrivateNetworkPayload,
  useXoPrivateNetworkCreateJob,
} from '@/modules/network/jobs/xo-private-network-create.job.ts'
import type { FrontXoPif } from '@/modules/pif/remote-resources/use-xo-pif-collection.ts'
import type {
  FrontXoPlugin,
  useXoPluginCollection,
} from '@/modules/plugin/remote-resources/use-xo-plugin-collection.ts'
import { createJobStub } from '@/test/create-job-result.ts'
import { createPlugin } from '@/test/create-plugin.ts'
import { createPool } from '@/test/create-pool.ts'
import { itOpensDrawer, itRunsJobFromDrawer } from '@/test/drawer-job.ts'
import { createMockCollection } from '@/test/find-by-id.ts'
import { overlayMock, mockOverlay } from '@/test/mock-overlay.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { silenceConsoleError } from '@/test/silence-console-error.ts'
import { mockModule } from '@/test/spy-on-module.ts'
import { TUNNEL_PROTOCOL } from '@vates/types'
import { ref } from 'vue'

const createJob = createJobStub(useXoPrivateNetworkCreateJob)
const pluginsMock = { plugins: ref<FrontXoPlugin[]>([]), arePluginsReady: ref(true) }

mockOverlay()

// The plugin collection would open an SSE subscription
mockModule(import('@/modules/plugin/remote-resources/use-xo-plugin-collection.ts'), () => ({
  useXoPluginCollection: (() =>
    createMockCollection(
      'Plugin',
      'Plugins',
      pluginsMock.plugins,
      pluginsMock.arePluginsReady
    )) as unknown as typeof useXoPluginCollection,
}))

const POOL = createPool()

const PAYLOAD: NewPrivateNetworkPayload = {
  poolIds: [POOL.id],
  pifIds: ['pif-1' as FrontXoPif['id']],
  name: 'Private network',
  description: '',
  encapsulation: TUNNEL_PROTOCOL.GRE,
  encrypted: false,
}

function createSdnControllerPlugin(loaded: boolean) {
  return createPlugin({ id: 'sdn-controller' as FrontXoPlugin['id'], name: 'sdn-controller', loaded })
}

beforeEach(() => {
  createJob.reset()
  overlayMock.reset()
  pluginsMock.plugins.value = [createSdnControllerPlugin(true)]
  pluginsMock.arePluginsReady.value = true

  silenceConsoleError()
})

function mountNewPrivateNetwork() {
  return mountComposable(() => useNewPrivateNetwork(POOL)).wrapper.vm
}

describe('canCreatePrivateNetwork', () => {
  it('is true once the SDN controller plugin is loaded', () => {
    expect(mountNewPrivateNetwork().canCreatePrivateNetwork).toBe(true)
  })

  it('is false while the SDN controller plugin is not loaded', () => {
    pluginsMock.plugins.value = [createSdnControllerPlugin(false)]

    expect(mountNewPrivateNetwork().canCreatePrivateNetwork).toBe(false)
  })

  it('is false without the SDN controller plugin', () => {
    pluginsMock.plugins.value = []

    expect(mountNewPrivateNetwork().canCreatePrivateNetwork).toBe(false)
  })
})

describe('isSdnControllerMissing', () => {
  it('is true once the plugins are loaded without the SDN controller loaded', () => {
    pluginsMock.plugins.value = [createSdnControllerPlugin(false)]

    expect(mountNewPrivateNetwork().isSdnControllerMissing).toBe(true)
  })

  it('is false while the plugins are loading', () => {
    pluginsMock.plugins.value = []
    pluginsMock.arePluginsReady.value = false

    expect(mountNewPrivateNetwork().isSdnControllerMissing).toBe(false)
  })

  it('is false when the SDN controller is loaded', () => {
    expect(mountNewPrivateNetwork().isSdnControllerMissing).toBe(false)
  })
})

describe('openNewPrivateNetworkDrawer', () => {
  itOpensDrawer('opens the drawer on the pool', {
    open: () => mountNewPrivateNetwork().openNewPrivateNetworkDrawer(),
    drawer: NewPrivateNetworkDrawer,
    props: { poolId: POOL.id },
  })
})

describe('onConfirm', () => {
  itRunsJobFromDrawer({
    mount: mountNewPrivateNetwork,
    job: createJob,
    payload: PAYLOAD,
    detached: {
      loggedFailure: {
        wording: 'the creation is rejected',
        message: 'Failed to create private network',
        reason: new Error('Creation failed'),
      },
    },
  })
})
