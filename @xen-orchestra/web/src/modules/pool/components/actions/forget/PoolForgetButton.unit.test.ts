import PoolForgetButton from '@/modules/pool/components/actions/forget/PoolForgetButton.vue'
import { createPrivilege } from '@/test/create-privilege.ts'
import { createServer } from '@/test/create-server.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mockXoServerCollection, serverCollectionMock } from '@/test/mock-xo-server-collection.ts'
import VtsForgetButton from '@core/components/forget-button/VtsForgetButton.vue'
import { mount } from '@vue/test-utils'

mockXoServerCollection()

const SERVER = createServer()

beforeEach(() => {
  serverCollectionMock.reset()
})

function mountForgetButton() {
  serverCollectionMock.servers.value = [SERVER]

  const wrapper = mount(PoolForgetButton, { props: { server: SERVER }, global: createGlobalTestConfig() })

  return wrapper.getComponent(VtsForgetButton)
}

it('is restricted for a user without the privilege to delete the server', () => {
  currentUserMock.setAdmin(false)

  expect(mountForgetButton().props('restricted')).toBe(true)
})

it('is not restricted for a user with the privilege to delete the server', () => {
  currentUserMock.setAdmin(false)
  currentUserMock.privileges.value = [
    createPrivilege({ resource: 'server', action: 'delete', selector: `id:${SERVER.id}` }),
  ]

  expect(mountForgetButton().props('restricted')).toBe(false)
})

it('is not restricted for an administrator', () => {
  expect(mountForgetButton().props('restricted')).toBe(false)
})
