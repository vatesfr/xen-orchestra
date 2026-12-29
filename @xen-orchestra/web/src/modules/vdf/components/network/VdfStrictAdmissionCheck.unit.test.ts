import VdfNetworkFirewallCard from '@/modules/vdf/components/network/VdfNetworkFirewallCard.vue'
import type { useVdfFirewallRights } from '@/modules/vdf/composables/vdf-rights.composable.ts'
import type { useVdfPublishedPolicy } from '@/modules/vdf/remote-resources/use-vdf-published-policy.ts'
import type { FrontXoVif, useXoVifCollection } from '@/modules/vif/remote-resources/use-xo-vif-collection.ts'
import { ApiError } from '@/shared/error/api.error.ts'
import { fetchGet, fetchPost } from '@/shared/utils/fetch.util.ts'
import { createNetwork } from '@/test/create-network.ts'
import { createPool } from '@/test/create-pool.ts'
import { createUser } from '@/test/create-user.ts'
import { createVif } from '@/test/create-vif.ts'
import { createVm } from '@/test/create-vm.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mockXoVmCollection, vmCollectionMock } from '@/test/mock-xo-vm-collection.ts'
import { mockedExport, mockModule } from '@/test/spy-on-module.ts'
import { flushPromises, mount } from '@vue/test-utils'
import { nextTick, ref } from 'vue'

mockXoCollections('pool', 'network', 'host')
mockXoVmCollection()
const vifs = ref<FrontXoVif[]>([])
const areVifsFetching = ref(false)
const hasVifFetchError = ref(false)
const rights = ref<{ read: boolean }>()
const isUnavailable = ref(false)
const publishedPolicy = ref<{ canManageLifecycle: boolean }>()
const get = mockedExport(fetchGet)

mockModule(import('@/modules/vif/remote-resources/use-xo-vif-collection.ts'), () => ({
  useXoVifCollection: (() => ({
    vifs,
    areVifsReady: ref(true),
    areVifsFetching,
    hasVifFetchError,
  })) as unknown as typeof useXoVifCollection,
}))
mockModule(import('@/modules/vdf/composables/vdf-rights.composable.ts'), () => ({
  useVdfFirewallRights: (() => ({
    rights,
    isUnavailable,
    can: () => rights.value?.read !== false,
    lockReason: () => 'read only',
  })) as unknown as typeof useVdfFirewallRights,
}))
mockModule(import('@/modules/vdf/remote-resources/use-vdf-published-policy.ts'), () => ({
  useVdfPublishedPolicy: (() => ({ publishedPolicy })) as unknown as typeof useVdfPublishedPolicy,
}))

beforeEach(() => {
  xoCollectionsMock.reset()
  xoCollectionsMock.pools.value = [createPool({ otherConfig: { 'vdf:policy': '{}' } })]
  vmCollectionMock.reset()
  rights.value = { read: true }
  isUnavailable.value = false
  publishedPolicy.value = undefined
  vifs.value = []
  areVifsFetching.value = false
  hasVifFetchError.value = false
})

function panel() {
  return mount(VdfNetworkFirewallCard, {
    props: { network: createNetwork() },
    global: createGlobalTestConfig(),
  })
}

async function openCheck(wrapper = panel()) {
  const section = wrapper.get('details')
  section.element.open = true
  await section.trigger('toggle')
  return section
}

it('only offers the check with a current firewall read grant', async () => {
  rights.value = undefined
  const wrapper = panel()
  expect(wrapper.find('details').exists()).toBe(false)
  rights.value = { read: true }
  await nextTick()
  expect(wrapper.get('summary').text()).toBe(t('firewall:network:strict:check'))
  isUnavailable.value = true
  await nextTick()
  expect(wrapper.find('details').exists()).toBe(false)
  isUnavailable.value = false
  rights.value = { read: false }
  await nextTick()
  expect(wrapper.find('details').exists()).toBe(false)
})

it('only describes visible VIFs, including detached ones without a visible VM, with no activation control', async () => {
  vmCollectionMock.vms.value = [createVm({ name_label: 'visible VM' })]
  vifs.value = [
    createVif({ lockingMode: 'locked' }),
    createVif({
      id: 'hidden-vm-vif' as FrontXoVif['id'],
      $VM: 'hidden' as FrontXoVif['$VM'],
      MAC: '02:00:00:00:00:01',
      attached: false,
      lockingMode: undefined,
    }),
  ]
  const section = await openCheck()
  expect(section.text()).toContain(t('firewall:network:strict:scope'))
  expect(section.text()).toContain(t('firewall:network:strict:blocked', { n: 2 }, 2))
  expect(section.text()).toContain('visible VM')
  expect(section.text()).toContain(t('firewall:network:strict:locked'))
  expect(section.text()).toContain('02:00:00:00:00:01')
  expect(section.text()).toContain(t('firewall:network:strict:unknown'))
  expect(section.find('button,input').exists()).toBe(false)

  vifs.value = [createVif()]
  await nextTick()
  expect(section.text()).toContain(t('firewall:network:strict:blocked', { n: 0 }, 0))
  expect(section.text()).toContain(t('firewall:network:strict:scope'))
  expect(section.find('li').exists()).toBe(false)
})

it('does not present an empty, loading or failed collection as compatible', async () => {
  const section = await openCheck()
  expect(section.text()).toContain(t('firewall:network:strict:empty'))
  areVifsFetching.value = true
  vifs.value = [createVif()]
  await nextTick()
  expect(section.text()).toContain(t('loading'))
  expect(section.text()).not.toContain(t('firewall:network:strict:blocked', { n: 0 }, 0))
  hasVifFetchError.value = true
  await nextTick()
  expect(section.text()).toContain(t('firewall:network:strict:error'))
})

describe('full XAPI locking mode check', () => {
  const snapshot = {
    poolId: 'pool-789',
    networkId: 'network-123',
    total: 3,
    inherited: 1,
    excluded: 1,
    eligible: false,
    blockers: [{ id: 'detached-vif', mode: 'unlocked' }],
  }

  beforeEach(() => {
    publishedPolicy.value = { canManageLifecycle: true }
    get.mockResolvedValue(snapshot)
  })

  it('requires both the current admin identity and the server admin grant', async () => {
    currentUserMock.setAdmin(false)
    const section = await openCheck()
    expect(section.find('button').exists()).toBe(false)
    expect(section.text()).toContain(t('firewall:network:strict:scope'))
    currentUserMock.setAdmin(true)
    await nextTick()
    expect(section.get('button').text()).toContain(t('firewall:network:strict:full:check'))
    publishedPolicy.value = { canManageLifecycle: false }
    await nextTick()
    expect(section.find('button').exists()).toBe(false)
    expect(get).not.toHaveBeenCalled()
  })

  it('only reads on demand and shows the detached VIF even when the visible collection is unavailable', async () => {
    hasVifFetchError.value = true
    const section = await openCheck()
    expect(get).not.toHaveBeenCalled()
    await section.get('button').trigger('click')
    await flushPromises()
    expect(get.mock.calls).toEqual([['plugins/vdf/pools/pool-789/networks/network-123/strict_admission']])
    expect(section.text()).toContain(t('firewall:network:strict:full:blocked', { n: 1 }, 1))
    expect(section.text()).toContain(t('firewall:network:strict:unlocked'))
    expect(section.text()).toContain('detached-vif')
    expect(section.text()).toContain('XAPI')
    expect(section.text()).not.toContain(t('firewall:network:strict:scope'))
    expect(section.findAll('button')).toHaveLength(1)
    publishedPolicy.value = { canManageLifecycle: false }
    await nextTick()
    expect(section.text()).not.toContain('detached-vif')
    expect(section.find('button').exists()).toBe(false)
  })

  it('keeps the VLAN check separate, confirms preparation and rechecks every host', async () => {
    const post = mockedExport(fetchPost)
    post.mockResolvedValue({ recheck: true })
    get.mockResolvedValueOnce({ ...snapshot, migration: { topology: 'uplink', blockedVifs: 2 } })
    const section = await openCheck()
    await section.get('button').trigger('click')
    await flushPromises()
    expect(section.text()).toContain(t('firewall:vlan:title'))
    expect(section.text()).not.toContain('detached-vif')
    const report = {
      poolId: snapshot.poolId,
      networkId: snapshot.networkId,
      consistent: true,
      canStage: true,
      canRemove: false,
      hosts: [
        {
          id: 'one',
          name: 'Lab',
          state: 'idle',
          digest: 'a'.repeat(64),
          busy: false,
          shared: true,
          guests: 2,
          vlan: 743,
        },
      ],
    }
    get.mockResolvedValue(report)
    const click = async (label: string) => {
      const button = section.findAll('button').find(b => b.text().includes(label))
      expect(button).toBeDefined()
      await button!.trigger('click')
      await flushPromises()
    }
    await click(t('firewall:vlan:check'))
    expect(section.text()).toContain('Lab')
    await click(t('firewall:vlan:stage'))
    expect(post).not.toHaveBeenCalled()
    await click(t('cancel'))
    await click(t('firewall:vlan:stage'))
    get.mockResolvedValue({
      ...report,
      canStage: false,
      canRemove: true,
      hosts: [{ ...report.hosts[0], state: 'reload' }],
    })
    await click(t('firewall:vlan:confirm'))
    expect(post).toHaveBeenCalledOnce()
    expect(section.text()).toContain(t('firewall:vlan:state:reload'))
    publishedPolicy.value = { canManageLifecycle: false }
    await nextTick()
    expect(section.text()).not.toContain('Lab')
  })

  it('shows the strict migration limits only after a complete administrator check', async () => {
    get.mockResolvedValue({ ...snapshot, migration: { topology: 'local', blockedVifs: 2 } })
    const section = await openCheck()
    expect(section.text()).not.toContain(t('firewall:network:strict:move:title'))
    await section.get('button').trigger('click')
    await flushPromises()
    expect(section.text()).toContain(t('firewall:network:strict:move:local'))
    expect(section.text()).toContain(t('firewall:network:strict:move:vifs', { n: 2 }))
    get.mockResolvedValue({ ...snapshot, migration: { topology: 'private', blockedVifs: 0 } })
    await section.get('button').trigger('click')
    await flushPromises()
    expect(section.text()).toContain(t('firewall:network:strict:full:error'))
    expect(section.text()).not.toContain(t('firewall:network:strict:move:title'))
  })

  it('discards a clean snapshot when a VIF locking mode changes', async () => {
    vifs.value = [createVif()]
    get.mockResolvedValue({ ...snapshot, eligible: true, total: 2, blockers: [] })
    const section = await openCheck()
    await section.get('button').trigger('click')
    await flushPromises()
    expect(section.text()).toContain(t('firewall:network:strict:full:blocked', { n: 0 }, 0))
    vifs.value = [createVif({ lockingMode: 'locked' })]
    await nextTick()
    expect(section.text()).toContain(t('firewall:network:strict:scope'))
    expect(section.text()).toContain(t('firewall:network:strict:locked'))
  })

  it.each(['user', 'grant', 'network', 'close', 'VIF'])(
    'ignores a late response after a change of %s',
    async change => {
      let finish!: (data: typeof snapshot) => void
      get.mockReturnValue(
        new Promise(resolve => {
          finish = resolve
        })
      )
      const wrapper = panel()
      const section = await openCheck(wrapper)
      await section.get('button').trigger('click')
      expect(section.get('button').attributes('disabled')).toBeDefined()
      if (change === 'user') {
        currentUserMock.currentUser.value = createUser({
          permission: 'admin',
          id: 'new-user' as ReturnType<typeof createUser>['id'],
        })
      } else if (change === 'grant') {
        publishedPolicy.value = { canManageLifecycle: false }
        await nextTick()
        publishedPolicy.value = { canManageLifecycle: true }
      } else if (change === 'network') {
        await wrapper.setProps({ network: createNetwork({ id: 'new-net' as ReturnType<typeof createNetwork>['id'] }) })
        await openCheck(wrapper)
      } else if (change === 'close') {
        section.element.open = false
        await section.trigger('toggle')
        await openCheck(wrapper)
      } else {
        vifs.value = [createVif()]
      }
      await nextTick()
      finish(snapshot)
      await flushPromises()
      expect(wrapper.text()).not.toContain('detached-vif')
      expect(wrapper.text()).toContain(t('firewall:network:strict:scope'))
      expect(wrapper.get('details button').attributes('disabled')).toBeUndefined()
    }
  )

  it.each([
    [409, 'conflict'],
    [403, 'forbidden'],
    [503, 'error'],
    [404, 'error'],
  ] as const)('shows no stale verdict after HTTP %i', async (status, key) => {
    const section = await openCheck()
    await section.get('button').trigger('click')
    await flushPromises()
    expect(section.text()).toContain('detached-vif')
    get.mockRejectedValue(new ApiError('internal', { status }))
    await section.get('button').trigger('click')
    await flushPromises()
    expect(section.text()).toContain(t(`firewall:network:strict:full:${key}`))
    expect(section.text()).not.toContain('detached-vif')
    expect(section.text()).not.toContain('internal')
  })

  it.each([
    { poolId: 'other' },
    { networkId: 'other' },
    { total: 42 },
    { inherited: -1 },
    { eligible: true },
    { blockers: undefined },
    { blockers: [{ id: 'vif' }] },
    { blockers: [{ id: 'vif', mode: 'future' }] },
  ])('refuses incomplete or inconsistent responses %o', async delta => {
    get.mockResolvedValue({ ...snapshot, ...delta })
    const section = await openCheck()
    await section.get('button').trigger('click')
    await flushPromises()
    expect(section.text()).toContain(t('firewall:network:strict:full:error'))
    expect(section.text()).not.toContain('detached-vif')
  })
})
