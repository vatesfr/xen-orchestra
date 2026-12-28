import AdministrationMenu from '@/modules/admin/components/AdministrationMenu.vue'
import type { FrontXoHost } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import AppNavigationSidebar from '@/modules/navigation/components/AppNavigationSidebar.vue'
import type { FrontXoVm } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { createHost } from '@/test/create-host.ts'
import { createPool } from '@/test/create-pool.ts'
import { createTestRouter } from '@/test/create-test-router.ts'
import { createVm } from '@/test/create-vm.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mockXoServerCollection, serverCollectionMock } from '@/test/mock-xo-server-collection.ts'
import { mockXoVmCollection, vmCollectionMock } from '@/test/mock-xo-vm-collection.ts'
import type { FlatTreeNode } from '@core/packages/tree/types.ts'
import VtsTreeSearch from '@core/components/tree/VtsTreeSearch.vue'
import UiTabItem from '@core/components/ui/tab-item/UiTabItem.vue'
import { useSseStore } from '@core/packages/remote-resource/sse.store.ts'
import { setFieldValue } from '@core-test/field-events.ts'
import { isInTree } from '@core-test/is-in-tree.ts'
import { VM_POWER_STATE } from '@vates/types'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, nextTick, type PropType } from 'vue'

mockXoCollections('pool', 'host')

mockXoVmCollection()

mockXoServerCollection()

beforeEach(() => {
  xoCollectionsMock.reset()
  serverCollectionMock.reset()
  vmCollectionMock.reset()
})

function mountSidebar() {
  return mount(AppNavigationSidebar, {
    global: createGlobalTestConfig({ stubs: { AdministrationMenu: true } }),
  })
}

function findTabs(wrapper: VueWrapper) {
  return wrapper.findAllComponents(UiTabItem)
}

async function openAdministrationTab(wrapper: VueWrapper) {
  const administrationTab = findTabs(wrapper).find(tab => tab.text() === t('administration'))

  await administrationTab?.trigger('click')
}

function isTreeviewShown(wrapper: VueWrapper) {
  return wrapper.findComponent(VtsTreeSearch).exists()
}

function isAdministrationMenuShown(wrapper: VueWrapper) {
  return wrapper.findComponent(AdministrationMenu).exists()
}

describe('for an admin', () => {
  it('shows the treeview first', () => {
    const wrapper = mountSidebar()

    expect(findTabs(wrapper)).toHaveLength(2)
    expect(isTreeviewShown(wrapper)).toBe(true)
    expect(isAdministrationMenuShown(wrapper)).toBe(false)
  })

  it('shows the administration menu once its tab is opened', async () => {
    const wrapper = mountSidebar()

    await openAdministrationTab(wrapper)

    expect(isAdministrationMenuShown(wrapper)).toBe(true)
    expect(isTreeviewShown(wrapper)).toBe(false)
  })
})

describe('for a user who is not an admin', () => {
  it('shows the treeview without tabs', () => {
    currentUserMock.setAdmin(false)

    const wrapper = mountSidebar()

    expect(findTabs(wrapper)).toHaveLength(0)
    expect(isTreeviewShown(wrapper)).toBe(true)
    expect(isAdministrationMenuShown(wrapper)).toBe(false)
  })

  it('goes back to the treeview when an admin with the administration tab opened is demoted', async () => {
    const wrapper = mountSidebar()
    await openAdministrationTab(wrapper)

    currentUserMock.setAdmin(false)
    await nextTick()

    expect(findTabs(wrapper)).toHaveLength(0)
    expect(isTreeviewShown(wrapper)).toBe(true)
    expect(isAdministrationMenuShown(wrapper)).toBe(false)
  })

  it('goes back to the treeview when the administration tab was opened before the user was known', async () => {
    currentUserMock.currentUser.value = undefined
    const wrapper = mountSidebar()
    await openAdministrationTab(wrapper)

    currentUserMock.setAdmin(false)
    await nextTick()

    expect(findTabs(wrapper)).toHaveLength(0)
    expect(isTreeviewShown(wrapper)).toBe(true)
    expect(isAdministrationMenuShown(wrapper)).toBe(false)
  })
})

describe('on the page of a VM', () => {
  const pool = createPool()

  const host = createHost({ $pool: pool.id })

  const runningVm = createVm({ $pool: pool.id, $container: host.id })

  const haltedVm: FrontXoVm = { ...runningVm, power_state: VM_POWER_STATE.HALTED, $container: pool.id }

  const otherHaltedVm: FrontXoVm = { ...haltedVm, id: 'vm-other' as FrontXoVm['id'], name_label: 'Other VM' }

  function connectSse() {
    return useSseStore().watch({
      collectionId: 'VM',
      resource: 'VM',
      onDataReceived: async () => {},
      onDataRemoved: async () => {},
      handlePost: async () => 'subscription',
      handleWatching: updateSseId => updateSseId('sse'),
    })
  }

  let scrolledIds: FlatTreeNode['node']['dataId'][] = []

  beforeEach(() => {
    scrolledIds = []
  })

  // The real list is virtualized, which needs a layout engine
  const SiteTreeListStub = defineComponent({
    props: { items: { type: Array as PropType<FlatTreeNode[]>, required: true } },
    setup(props, { expose }) {
      expose({ scrollToItem: (index: number) => scrolledIds.push(props.items[index].node.dataId) })

      return () => null
    },
  })

  async function mountSidebarOnVmPage(vm: FrontXoVm) {
    const router = createTestRouter()

    async function openVmPage(vm: FrontXoVm) {
      await router.push({ name: '/vm/[id]/dashboard', params: { id: vm.id } })
      await flushPromises()
    }

    await openVmPage(vm)

    const wrapper = mount(AppNavigationSidebar, {
      global: createGlobalTestConfig({ router, stubs: { SiteTreeList: SiteTreeListStub } }),
    })
    await connectSse()

    xoCollectionsMock.pools.value = [pool]
    xoCollectionsMock.hosts.value = [host]
    await setVms([vm])

    function getTreeItems() {
      return wrapper.getComponent(SiteTreeListStub).props('items')
    }

    return {
      getScrolledIds: () => scrolledIds,
      isShown: (vm: FrontXoVm) => isInTree(getTreeItems(), vm),
      openVmPage,
      async search(text: string) {
        vi.useFakeTimers()
        await setFieldValue(wrapper.getComponent(VtsTreeSearch), 'input', text)
        await vi.runAllTimersAsync()
        vi.useRealTimers()
      },
      async toggleBranch(discriminator: 'pool' | 'host' | 'group') {
        const branch = getTreeItems().find(({ node }) => node.discriminator === discriminator)?.node

        if (branch?.isBranch) {
          branch.toggleCollapse()
        }

        await flushPromises()
      },
    }
  }

  async function setVms(vms: FrontXoVm[]) {
    vmCollectionMock.vms.value = vms
    await flushPromises()
  }

  it('shows the VM in the group of inactive VMs once it is halted, and scrolls to it', async () => {
    const { isShown, getScrolledIds } = await mountSidebarOnVmPage(runningVm)
    expect(getScrolledIds()).toEqual([runningVm.id])

    await setVms([haltedVm])

    expect(isShown(haltedVm)).toBe(true)
    expect(getScrolledIds()).toEqual([runningVm.id, haltedVm.id])
  })

  it('shows the VM once it is halted even when its host was collapsed', async () => {
    const { isShown, toggleBranch } = await mountSidebarOnVmPage(runningVm)
    await setVms([runningVm, otherHaltedVm])
    await toggleBranch('host')
    expect(isShown(runningVm)).toBe(false)

    await setVms([haltedVm, otherHaltedVm])

    expect(isShown(haltedVm)).toBe(true)
  })

  it('shows the VM of a restricted host in the group of inactive VMs once it is halted, and scrolls to it', async () => {
    const restrictedHostVm: FrontXoVm = { ...runningVm, $container: 'host-restricted' as FrontXoHost['id'] }
    const { isShown, getScrolledIds } = await mountSidebarOnVmPage(restrictedHostVm)
    expect(getScrolledIds()).toEqual([restrictedHostVm.id])

    await setVms([haltedVm])

    expect(isShown(haltedVm)).toBe(true)
    expect(getScrolledIds()).toEqual([restrictedHostVm.id, haltedVm.id])
  })

  it('shows the VM once it is migrated to a collapsed host, and scrolls to it', async () => {
    const targetHost = createHost({ id: 'host-target' as FrontXoHost['id'], $pool: pool.id })
    const { isShown, getScrolledIds, toggleBranch } = await mountSidebarOnVmPage(runningVm)
    xoCollectionsMock.hosts.value = [targetHost, host]
    await flushPromises()
    await toggleBranch('host')

    await setVms([{ ...runningVm, $container: targetHost.id }])

    expect(isShown(runningVm)).toBe(true)
    expect(getScrolledIds()).toEqual([runningVm.id, runningVm.id])
  })

  it('keeps the group collapsed and does not scroll when another VM is halted', async () => {
    const { isShown, getScrolledIds } = await mountSidebarOnVmPage(runningVm)

    await setVms([runningVm, otherHaltedVm])

    expect(isShown(otherHaltedVm)).toBe(false)
    expect(getScrolledIds()).toEqual([runningVm.id])
  })

  it('does not expand back a group collapsed by the user', async () => {
    const { isShown, toggleBranch } = await mountSidebarOnVmPage(haltedVm)
    expect(isShown(haltedVm)).toBe(true)

    await toggleBranch('group')
    await setVms([haltedVm, otherHaltedVm])

    expect(isShown(haltedVm)).toBe(false)
  })

  it('still shows a VM opened from the search once the search is cleared, and scrolls to it', async () => {
    const { isShown, getScrolledIds, openVmPage, search } = await mountSidebarOnVmPage(runningVm)
    await setVms([runningVm, otherHaltedVm])
    await search(otherHaltedVm.name_label)
    await openVmPage(otherHaltedVm)
    expect(getScrolledIds()).toEqual([runningVm.id, otherHaltedVm.id])

    await search('')

    expect(isShown(otherHaltedVm)).toBe(true)
    expect(getScrolledIds()).toEqual([runningVm.id, otherHaltedVm.id, otherHaltedVm.id])
  })

  it('does not expand back a pool collapsed by the user during a search which does not show the VM', async () => {
    const { isShown, search, toggleBranch } = await mountSidebarOnVmPage(runningVm)
    await setVms([runningVm, otherHaltedVm])
    await search(otherHaltedVm.name_label)
    await setVms([haltedVm, otherHaltedVm])
    expect(isShown(otherHaltedVm)).toBe(true)

    await toggleBranch('pool')

    expect(isShown(otherHaltedVm)).toBe(false)
  })

  it('shows the VM halted during a search which does not show it once the search is cleared, and scrolls to it', async () => {
    const { isShown, getScrolledIds, search } = await mountSidebarOnVmPage(runningVm)
    await setVms([runningVm, otherHaltedVm])
    await search(otherHaltedVm.name_label)
    await setVms([haltedVm, otherHaltedVm])
    expect(getScrolledIds()).toEqual([runningVm.id])

    await search('')

    expect(isShown(haltedVm)).toBe(true)
    expect(getScrolledIds()).toEqual([runningVm.id, haltedVm.id])
  })

  it('does not expand back a group collapsed by the user after clearing a search which showed the whole tree', async () => {
    const { isShown, openVmPage, search, toggleBranch } = await mountSidebarOnVmPage(runningVm)
    await setVms([runningVm, otherHaltedVm])
    await toggleBranch('group')
    await search('VM')
    await openVmPage(otherHaltedVm)
    await search('')

    await toggleBranch('group')

    expect(isShown(otherHaltedVm)).toBe(false)
  })

  it('does not expand back a group collapsed by the user once a search is cleared', async () => {
    const { isShown, toggleBranch, search } = await mountSidebarOnVmPage(haltedVm)
    await toggleBranch('group')

    await search(haltedVm.name_label)
    expect(isShown(haltedVm)).toBe(true)

    await search('')

    expect(isShown(haltedVm)).toBe(false)
  })
})
