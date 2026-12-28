import VdfQuarantineMenuItem from '@/modules/vdf/components/vm/VdfQuarantineMenuItem.vue'
import { useVdfQuarantine } from '@/modules/vdf/composables/vdf-quarantine.composable.ts'
import type { useVdfInfo } from '@/modules/vdf/remote-resources/use-vdf-info.ts'
import type { useVdfPublishedPolicy } from '@/modules/vdf/remote-resources/use-vdf-published-policy.ts'
import { VDF_QUARANTINE_TAG } from '@/modules/vdf/types.ts'
import { fetchPost, fetchPut } from '@/shared/utils/fetch.util.ts'
import { createPool, OTHER_POOL_ID } from '@/test/create-pool.ts'
import { createVm } from '@/test/create-vm.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { mockOverlay, overlayMock } from '@/test/mock-overlay.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mockXoVmCollection, vmCollectionMock } from '@/test/mock-xo-vm-collection.ts'
import { mountComposable } from '@/test/mount-composable.ts'
import { mockedExport, mockModule } from '@/test/spy-on-module.ts'
import MenuItem from '@core/components/menu/MenuItem.vue'
import { flushPromises, mount } from '@vue/test-utils'
import { nextTick, ref } from 'vue'

const post = mockedExport(fetchPost)
const quarantineMode = ref<'dedicated' | 'tags'>()
const policy = ref({ rights: { read: true, 'quarantine:add': true, 'quarantine:remove': false } })
const error = ref<Error>()

mockXoCollections('pool', 'host')
mockXoVmCollection()
mockOverlay()
mockModule(import('@/modules/vdf/remote-resources/use-vdf-info.ts'), () => ({
  useVdfInfo: (() => ({
    quarantineMode,
    info: ref({ techPreview: true }),
    isVdfInfoReady: ref(true),
    hasVdfInfoError: ref(false),
  })) as unknown as typeof useVdfInfo,
}))
mockModule(import('@/modules/vdf/remote-resources/use-vdf-published-policy.ts'), () => ({
  useVdfPublishedPolicy: (() => ({
    publishedPolicy: policy,
    publishedPolicyError: error,
  })) as unknown as typeof useVdfPublishedPolicy,
}))

beforeEach(() => {
  overlayMock.reset()
  xoCollectionsMock.reset()
  vmCollectionMock.reset()
  xoCollectionsMock.pools.value = [createPool({ otherConfig: { 'vdf:policy': '{}' } })]
  quarantineMode.value = 'dedicated'
  policy.value = { rights: { read: true, 'quarantine:add': true, 'quarantine:remove': false } }
  error.value = undefined
  currentUserMock.logInUser()
  post.mockResolvedValue({ changed: true })
})

const mountMenu = () => mount(VdfQuarantineMenuItem, { props: { vm: createVm() }, global: createGlobalTestConfig() })

it('uses the same directional decision for the menu, log and Live, and reacts to role changes', async () => {
  const wrapper = mountMenu()
  const menu = wrapper.getComponent(MenuItem)
  const { quarantineAction } = mountComposable(() => useVdfQuarantine('pool-789')).wrapper.vm
  expect(menu.props('disabled')).toBe(false)
  expect(menu.props('restricted')).toBe(false)
  expect(quarantineAction(createVm(), { named: true }).disabled).toBe(false)
  const isolated = createVm({ tags: [VDF_QUARANTINE_TAG] })
  await wrapper.setProps({ vm: isolated })
  expect(menu.props('disabled')).toBe(true)
  expect(quarantineAction(isolated).disabled).toBe(true)
  policy.value.rights['quarantine:remove'] = true
  await nextTick()
  expect(menu.props('disabled')).toBe(false)
  error.value = new Error('offline')
  await nextTick()
  expect(menu.props('disabled')).toBe(true)
})

it('shows scope before posting, including when a policy remains but no agent reports', async () => {
  const menu = mountMenu().getComponent(MenuItem)
  const modal = overlayMock.getOverlay()
  modal.open.mockResolvedValueOnce({ event: 'onCancel' }).mockResolvedValueOnce({ event: 'onConfirm' })
  await menu.props('onClick')?.()
  await flushPromises()
  expect(modal.open.mock.calls[0][0].props.targets[0]).toMatchObject({ name: 'Test VM', pool: 'Test Pool' })
  expect(post).not.toHaveBeenCalled()
  await menu.props('onClick')?.()
  await flushPromises()
  expect(post).toHaveBeenCalledWith('plugins/vdf/pools/pool-789/actions/set_quarantine', {
    vm: 'vm-123',
    quarantined: true,
  })
})

it('rechecks rights and pool after confirmation and blocks missing legacy tag access', async () => {
  const vm = createVm()
  const { confirmQuarantine, quarantineAction } = mountComposable(() => useVdfQuarantine('pool-789')).wrapper.vm
  const modal = overlayMock.getOverlay()
  modal.open.mockResolvedValue({ event: 'onConfirm' })
  const changing = confirmQuarantine([vm], true)
  policy.value.rights['quarantine:add'] = false
  expect(await changing).toBe(false)
  policy.value.rights['quarantine:add'] = true
  const moving = confirmQuarantine([vm], true)
  vm.$pool = OTHER_POOL_ID
  expect(await moving).toBe(false)
  quarantineMode.value = 'tags'
  expect(quarantineAction(createVm()).restricted).toBe(true)
  expect(post).not.toHaveBeenCalled()
  expect(fetchPut).not.toHaveBeenCalled()
})
