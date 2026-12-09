import PoolConnectionToggleButton from '@/modules/pool/components/actions/connection/PoolConnectionToggleButton.vue'
import type { FrontXoServer } from '@/modules/server/remote-resources/use-xo-server-collection.ts'
import { createPrivilege } from '@/test/create-privilege.ts'
import { createServer } from '@/test/create-server.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mockXoServerCollection, serverCollectionMock } from '@/test/mock-xo-server-collection.ts'
import { mockXoTaskUtils, taskUtilsMock } from '@/test/mock-xo-task-utils.ts'
import VtsActionButton from '@core/components/action-button/VtsActionButton.vue'
import { mount } from '@vue/test-utils'

mockXoServerCollection()

mockXoTaskUtils()

const CONNECTED_SERVER = createServer({ status: 'connected' })

const DISCONNECTED_SERVER = createServer({ status: 'disconnected' })

const OTHER_SERVER_ID = 'server-2' as FrontXoServer['id']

beforeEach(() => {
  serverCollectionMock.reset()
  taskUtilsMock.reset()
})

function mountToggleButton(server: FrontXoServer) {
  serverCollectionMock.servers.value = [server]

  const wrapper = mount(PoolConnectionToggleButton, {
    props: { serverId: server.id },
    global: createGlobalTestConfig(),
  })

  return wrapper.getComponent(VtsActionButton)
}

describe('for a connected server', () => {
  it('offers to disconnect the pool', () => {
    const button = mountToggleButton(CONNECTED_SERVER)

    expect(button.text()).toBe(t('action:disconnect-pool'))
    expect(button.props('restricted')).toBe(false)
  })

  it('is restricted for a user without the privilege to disconnect the server', () => {
    currentUserMock.setAdmin(false)

    expect(mountToggleButton(CONNECTED_SERVER).props('restricted')).toBe(true)
  })

  it('is not restricted for a user with the privilege to disconnect the server', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [createPrivilege({ resource: 'server', action: 'disconnect' })]

    expect(mountToggleButton(CONNECTED_SERVER).props('restricted')).toBe(false)
  })
})

describe('for a disconnected server', () => {
  it('offers to connect the pool', () => {
    const button = mountToggleButton(DISCONNECTED_SERVER)

    expect(button.text()).toBe(t('action:connect-pool'))
    expect(button.props('restricted')).toBe(false)
  })

  it('is restricted for a user without the privilege to connect the server', () => {
    currentUserMock.setAdmin(false)

    expect(mountToggleButton(DISCONNECTED_SERVER).props('restricted')).toBe(true)
  })

  it('is restricted for a user allowed to connect another server only', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [
      createPrivilege({ resource: 'server', action: 'connect', selector: `id:${OTHER_SERVER_ID}` }),
    ]

    expect(mountToggleButton(DISCONNECTED_SERVER).props('restricted')).toBe(true)
  })

  it('is not restricted for a user with the privilege to connect the server', () => {
    currentUserMock.setAdmin(false)
    currentUserMock.privileges.value = [
      createPrivilege({ resource: 'server', action: 'connect', selector: `id:${DISCONNECTED_SERVER.id}` }),
    ]

    expect(mountToggleButton(DISCONNECTED_SERVER).props('restricted')).toBe(false)
  })
})
