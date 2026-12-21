<template>
  <VtsTreeItem :expanded="!branch.isCollapsed" :node-id="branch.id" :has-children="branch.hasChildren">
    <UiTreeItemLabel
      icon="object:kubernetes"
      :route="{ name: '/kubernetes/(kubernetes)/clusters' }"
      :active="isKubernetesRootRoute(route)"
      @toggle="branch.toggleCollapse()"
    >
      {{ branch.data.name }}
      <template #addons>
        <UiCounter v-tooltip="t('clusters')" :value="clustersCount" accent="brand" variant="secondary" size="small" />
        <VtsActionsMenu placement="bottom-start">
          <KubernetesTreeActions />
        </VtsActionsMenu>
      </template>
    </UiTreeItemLabel>
  </VtsTreeItem>
</template>

<script lang="ts" setup>
import KubernetesTreeActions from '@/modules/kubernetes/components/actions/KubernetesTreeActions.vue'
import { useXoKubernetesClusterCollection } from '@/modules/kubernetes/remote-resources/use-xo-kubernetes-cluster-collection.ts'
import { isKubernetesRootRoute } from '@/modules/kubernetes/utils/kubernetes-routes.util.ts'
import type { KubernetesBranch } from '@/modules/treeview/types/tree.type.ts'
import VtsActionsMenu from '@core/components/menu/VtsActionsMenu.vue'
import VtsTreeItem from '@core/components/tree/VtsTreeItem.vue'
import UiCounter from '@core/components/ui/counter/UiCounter.vue'
import UiTreeItemLabel from '@core/components/ui/tree-item-label/UiTreeItemLabel.vue'
import { vTooltip } from '@core/directives/tooltip.directive.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'

defineProps<{
  branch: KubernetesBranch
}>()

const { t } = useI18n()

const route = useRoute()

const { clusters } = useXoKubernetesClusterCollection()

const clustersCount = computed(() => clusters.value.length)
</script>
