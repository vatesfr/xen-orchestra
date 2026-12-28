import { useXoUserResource } from '@/modules/user/remote-resources/use-xo-user.ts'
import { createUser } from '@/test/create-user.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import type { XoUser } from '@vates/types'
import { flushPromises } from '@vue/test-utils'

const fetchMock = vi.fn()

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function answerWith(user: XoUser) {
  fetchMock.mockImplementation(async () => new Response(JSON.stringify(user)))
}

function createUserWithPreferences(preferences: Record<string, unknown>) {
  return createUser({ preferences: preferences as XoUser['preferences'] })
}

it('drops the preferences the server no longer returns when it is reloaded', async () => {
  const laptopKey = { title: 'Laptop', key: 'ssh-ed25519 AAAA' }
  const desktopKey = { title: 'Desktop', key: 'ssh-ed25519 BBBB' }
  answerWith(createUserWithPreferences({ otp: 'secret', sshKeys: [laptopKey, desktopKey] }))
  const { wrapper } = mountComposable(() => useXoUserResource({}, () => 'me'))
  await flushPromises()

  answerWith(createUserWithPreferences({ sshKeys: [desktopKey] }))
  await wrapper.vm.$context.forceReload()

  expect(wrapper.vm.user?.preferences).toEqual({ sshKeys: [desktopKey] })
})
