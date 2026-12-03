<template>
  <VtsTreeItem expanded :node-id="leaf.id">
    <UiTreeItemLabel icon="object:kubernetes-pod" :route="getKubernetesPodRoute(leaf.data.id)" no-indent>
      {{ leaf.data.name }}
    </UiTreeItemLabel>
  </VtsTreeItem>
</template>

<script lang="ts" setup>
import { getKubernetesPodRoute } from '@/modules/kubernetes/utils/kubernetes-routes.util.ts'
import type { KubernetesPodLeaf } from '@/modules/treeview/types/tree.type.ts'
import VtsTreeItem from '@core/components/tree/VtsTreeItem.vue'
import UiTreeItemLabel from '@core/components/ui/tree-item-label/UiTreeItemLabel.vue'

defineProps<{
  leaf: KubernetesPodLeaf
}>()
</script>
