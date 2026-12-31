<template>
  <VtsLayoutSidebar class="pool-tree-sidebar">
    <template #subheader>
      <VtsTreeSearch ref="treeSearch" v-model="filter" />
    </template>
    <VtsTreeList v-if="hasError">
      <VtsTreeItemError>{{ t('error-no-data') }}</VtsTreeItemError>
    </VtsTreeList>
    <VtsTreeList v-else-if="!isReady">
      <VtsTreeLoadingItem icon="object:pool" />
    </VtsTreeList>
    <VtsStateHero v-else-if="isSearching" class="loader" format="card" size="medium" type="busy" />
    <VtsStateHero v-else-if="treeItems.length === 0" format="card" size="medium" type="no-result">
      {{ t('no-result') }}
    </VtsStateHero>
    <PoolTreeList v-else ref="poolTreeList" :items="treeItems" />
  </VtsLayoutSidebar>
</template>

<script lang="ts" setup>
import { usePoolTree } from '@/modules/pool/composables/pool-tree.composable.ts'
import PoolTreeList from '@/modules/treeview/components/PoolTreeList.vue'
import VtsLayoutSidebar from '@core/components/layout/VtsLayoutSidebar.vue'
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import VtsTreeItemError from '@core/components/tree/VtsTreeItemError.vue'
import VtsTreeList from '@core/components/tree/VtsTreeList.vue'
import VtsTreeLoadingItem from '@core/components/tree/VtsTreeLoadingItem.vue'
import VtsTreeSearch from '@core/components/tree/VtsTreeSearch.vue'
import { useTreeFreeze } from '@core/composables/tree-freeze.composable.ts'
import { useTreeSearchShortcut } from '@core/composables/tree-search-shortcut.composable.ts'
import { computed, nextTick, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'

const { t } = useI18n()

const poolTreeList = useTemplateRef('poolTreeList')

const isTreeFrozen = useTreeFreeze(poolTreeList)

const { treeItems, treeItemIndexById, isReady, hasError, filter, isSearching, expandToNode } = usePoolTree({
  frozen: isTreeFrozen,
})

const route = useRoute<'/pool/[uuid]' | '/host/[uuid]' | '/vm/[uuid]'>()

const treeSearch = useTemplateRef('treeSearch')

useTreeSearchShortcut(treeSearch)

const currentNodeId = computed(() => {
  const uuid = Array.isArray(route.params.uuid) ? route.params.uuid[0] : route.params.uuid

  if (uuid === undefined) {
    return undefined
  }

  const prefix = (['pool', 'host', 'vm'] as const).find(type => route.path.startsWith(`/${type}/`))

  return prefix === undefined ? undefined : `${prefix}:${uuid}`
})

let scrolledToId: string | undefined

async function scrollToCurrentNode() {
  const nodeId = currentNodeId.value

  if (nodeId === undefined) {
    scrolledToId = undefined
    return
  }

  if (nodeId === scrolledToId) {
    return
  }

  const node = expandToNode(nodeId)

  if (node === undefined) {
    return
  }

  const index = treeItemIndexById.value.get(node.id)

  if (index === undefined) {
    return
  }

  scrolledToId = nodeId

  await nextTick()

  poolTreeList.value?.scrollToItem(index)
}

watch(
  [currentNodeId, isReady, treeItems],
  () => {
    if (isReady.value) {
      scrollToCurrentNode()
    }
  },
  { immediate: true }
)
</script>

<style lang="postcss" scoped>
.pool-tree-sidebar {
  .loader {
    padding-block-start: 4rem;
  }
}
</style>
