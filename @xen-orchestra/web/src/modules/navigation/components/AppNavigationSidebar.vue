<template>
  <VtsLayoutSidebar :side class="app-navigation-sidebar">
    <template v-if="!isKnownNonAdmin" #header>
      <TabList :label="t('navigation')" class="sidebar-tabs">
        <UiTabItem
          :active="displayedSidebarPanel === SIDEBAR_PANEL.TREEVIEW"
          tag="button"
          type="button"
          class="sidebar-tab"
          @click="activeSidebarPanel = SIDEBAR_PANEL.TREEVIEW"
        >
          {{ t('treeview') }}
        </UiTabItem>
        <UiTabItem
          :active="displayedSidebarPanel === SIDEBAR_PANEL.ADMINISTRATION"
          tag="button"
          type="button"
          class="sidebar-tab"
          @click="activeSidebarPanel = SIDEBAR_PANEL.ADMINISTRATION"
        >
          {{ t('administration') }}
        </UiTabItem>
      </TabList>
    </template>
    <template v-if="displayedSidebarPanel === SIDEBAR_PANEL.TREEVIEW" #subheader>
      <VtsTreeSearch ref="treeSearch" v-model="filter" />
    </template>
    <template v-if="displayedSidebarPanel === SIDEBAR_PANEL.TREEVIEW">
      <VtsStateHero v-if="!isConnected && !isDevPage" format="card" type="busy" size="medium" class="loader" />
      <VtsTreeList v-else-if="!isReady">
        <VtsTreeLoadingItem v-for="i in 5" :key="i" icon="object:pool" size="small" />
      </VtsTreeList>
      <VtsStateHero v-else-if="isSearching" format="card" type="busy" size="medium" class="loader" />
      <VtsStateHero v-else-if="treeItems.length === 0" format="card" size="medium" type="no-result">
        {{ t('no-result') }}
      </VtsStateHero>
      <SiteTreeList v-else ref="siteTreeList" :items="treeItems" />
    </template>
    <AdministrationMenu v-else />
  </VtsLayoutSidebar>
</template>

<script lang="ts" setup>
import AdministrationMenu from '@/modules/admin/components/AdministrationMenu.vue'
import { KUBERNETES_ROOT_ID } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { useNavigationTree } from '@/modules/navigation/composables/use-navigation-tree.composable.ts'
import SiteTreeList from '@/modules/treeview/components/SiteTreeList.vue'
import { useCurrentUserPrivileges } from '@/modules/user/composables/use-current-user-privileges.composable.ts'
import { useXoCurrentUser } from '@/modules/user/remote-resources/use-xo-current-user.ts'
import type { SidebarSide } from '@core/packages/sidebar'
import VtsLayoutSidebar from '@core/components/layout/VtsLayoutSidebar.vue'
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import TabList from '@core/components/tab-list/TabList.vue'
import VtsTreeList from '@core/components/tree/VtsTreeList.vue'
import VtsTreeLoadingItem from '@core/components/tree/VtsTreeLoadingItem.vue'
import VtsTreeSearch from '@core/components/tree/VtsTreeSearch.vue'
import UiTabItem from '@core/components/ui/tab-item/UiTabItem.vue'
import { useTreeFreeze } from '@core/composables/tree-freeze.composable.ts'
import { useTreeSearchShortcut } from '@core/composables/tree-search-shortcut.composable.ts'
import { useSseStore } from '@core/packages/remote-resource/sse.store.ts'
import { watchImmediate } from '@vueuse/core'
import { storeToRefs } from 'pinia'
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'

const { side = 'left' } = defineProps<{
  side?: SidebarSide
}>()

const { t } = useI18n()

const sseStore = useSseStore()

const { isConnected } = storeToRefs(sseStore)

const { currentUser } = useXoCurrentUser()

const { isAdmin } = useCurrentUserPrivileges()

const isKnownNonAdmin = computed(() => currentUser.value !== undefined && !isAdmin.value)

const SIDEBAR_PANEL = {
  TREEVIEW: 'treeview',
  ADMINISTRATION: 'admin',
} as const

type SidebarPanel = (typeof SIDEBAR_PANEL)[keyof typeof SIDEBAR_PANEL]

const siteTreeList = useTemplateRef('siteTreeList')

const isTreeFrozen = useTreeFreeze(siteTreeList)

const { treeItems, treeItemIndexById, isReady, filter, isSearching, expandToNode } = useNavigationTree({
  frozen: isTreeFrozen,
})

const route = useRoute<
  | '/pool/[id]'
  | '/host/[id]'
  | '/vm/[id]'
  | '/kubernetes/(kubernetes)'
  | '/kubernetes/(kubernetes)/clusters'
  | '/kubernetes/cluster/[id]'
  | '/kubernetes/node/[id]'
  | '/kubernetes/namespace/[id]'
  | '/kubernetes/pod/[id]'
>()

const activeSidebarPanel = ref<SidebarPanel>(SIDEBAR_PANEL.TREEVIEW)

const displayedSidebarPanel = computed(() =>
  isKnownNonAdmin.value ? SIDEBAR_PANEL.TREEVIEW : activeSidebarPanel.value
)

watchImmediate(
  () => route.path,
  path => {
    activeSidebarPanel.value = path.startsWith('/admin') ? SIDEBAR_PANEL.ADMINISTRATION : SIDEBAR_PANEL.TREEVIEW
  }
)

const treeSearch = useTemplateRef('treeSearch')

useTreeSearchShortcut(treeSearch, {
  side: () => side,
  beforeFocus: () => (activeSidebarPanel.value = SIDEBAR_PANEL.TREEVIEW),
})

const isDevPage = computed(() => route.path.startsWith('/dev'))

let scrolledToId: string | undefined

function getRouteParamId() {
  if (!('id' in route.params)) {
    return undefined
  }

  const paramId = route.params.id

  return Array.isArray(paramId) ? paramId[0] : paramId
}

function getTreeNodeIdFromRoute() {
  const paramId = getRouteParamId()

  if (paramId !== undefined) {
    return paramId
  }

  if (route.name === '/kubernetes/(kubernetes)' || route.name === '/kubernetes/(kubernetes)/clusters') {
    return KUBERNETES_ROOT_ID
  }

  return undefined
}

async function scrollToActiveNode() {
  const treeNodeId = getTreeNodeIdFromRoute()

  if (treeNodeId === undefined) {
    scrolledToId = undefined
    return
  }

  if (treeNodeId === scrolledToId) {
    return
  }

  const node = expandToNode(treeNodeId)
  if (!node) {
    return
  }

  const index = treeItemIndexById.value.get(node.id)
  if (index === undefined) {
    return
  }

  scrolledToId = treeNodeId

  await nextTick()

  siteTreeList.value?.scrollToItem(index)
}

watch(
  [() => route.path, getRouteParamId, isReady, treeItems],
  () => {
    if (isReady.value) {
      scrollToActiveNode()
    }
  },
  { immediate: true }
)
</script>

<style lang="postcss" scoped>
.app-navigation-sidebar {
  .loader {
    padding-block-start: 4rem;
  }

  .sidebar-tabs {
    border-block-end: 0;
    box-sizing: border-box;
    height: 4rem;
  }

  .sidebar-tab {
    appearance: none;
    border-block-start: 0;
    border-inline: 0;
    padding: 0.4rem 0.8rem;
  }
}
</style>
