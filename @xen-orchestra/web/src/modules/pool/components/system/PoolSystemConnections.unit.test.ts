import PoolSystemConnections from '@/modules/pool/components/system/PoolSystemConnections.vue'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { createPool } from '@/test/create-pool.ts'
import { createServer } from '@/test/create-server.ts'
import { findCopiedValues } from '@/test/find-rendered-values.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockXoServerCollection, serverCollectionMock } from '@/test/mock-xo-server-collection.ts'
import { mount } from '@vue/test-utils'

const pool = createPool({ id: 'pool-42' as FrontXoPool['id'] })

mockXoServerCollection()

beforeEach(() => {
  serverCollectionMock.reset()
  serverCollectionMock.servers.value = [createServer({ poolId: pool.id, host: '10.0.0.1' })]
})

it('offers to copy the IP address of the server', () => {
  const wrapper = mount(PoolSystemConnections, { props: { pool }, global: createGlobalTestConfig() })

  expect(findCopiedValues(wrapper)).toEqual({ [t('ip-address')]: '10.0.0.1' })
})
