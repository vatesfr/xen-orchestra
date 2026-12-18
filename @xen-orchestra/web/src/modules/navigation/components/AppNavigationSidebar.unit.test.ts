import AdministrationMenu from '@/modules/admin/components/AdministrationMenu.vue'
import { useXoKubernetesClusterCollection } from '@/modules/kubernetes/remote-resources/use-xo-kubernetes-cluster-collection.ts'
import { useXoKubernetesNodeCollection } from '@/modules/kubernetes/remote-resources/use-xo-kubernetes-node-collection.ts'
import AppNavigationSidebar from '@/modules/navigation/components/AppNavigationSidebar.vue'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import { mockXoCollections, xoCollectionsMock } from '@/test/mock-xo-collections.ts'
import { currentUserMock } from '@/test/mock-xo-current-user.ts'
import { mockXoServerCollection, serverCollectionMock } from '@/test/mock-xo-server-collection.ts'
import { mockXoVmCollection, vmCollectionMock } from '@/test/mock-xo-vm-collection.ts'
import { mockedExport } from '@/test/spy-on-module.ts'
import VtsTreeSearch from '@core/components/tree/VtsTreeSearch.vue'
import UiTabItem from '@core/components/ui/tab-item/UiTabItem.vue'
import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick, ref } from 'vue'

mockXoCollections('pool', 'host')

mockXoVmCollection()

mockXoServerCollection()

const kubernetesClusterCollectionMock = mockedExport(useXoKubernetesClusterCollection)

const kubernetesNodeCollectionMock = mockedExport(useXoKubernetesNodeCollection)

beforeEach(() => {
  xoCollectionsMock.reset()
  serverCollectionMock.reset()
  vmCollectionMock.reset()
  kubernetesClusterCollectionMock.mockReturnValue({ clusters: ref([]), areClustersReady: ref(true) })
  kubernetesNodeCollectionMock.mockReturnValue({ nodesByCluster: ref(new Map()), areNodesReady: ref(true) })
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
