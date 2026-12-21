<template>
  <VtsTreeItem :expanded="!branch.isCollapsed" :node-id="branch.id" :has-children="branch.hasChildren">
    <UiTreeItemLabel :route="getKubernetesClusterRoute(branch.data.id)" @toggle="branch.toggleCollapse()">
      {{ branch.data.name }}
      <template #icon>
        <VtsIcon :name="clusterIcon" :tooltip="clusterIconTooltip" size="medium" />
      </template>
      <template #addons>
        <UiLoader
          v-if="isChangingState"
          v-tooltip="{
            placement: 'top',
            content: currentOperation,
          }"
        />
        <VtsActionsMenu :key="branch.data.id" placement="bottom-start">
          <ClusterActions :cluster="branch.data" />
        </VtsActionsMenu>
      </template>
    </UiTreeItemLabel>
  </VtsTreeItem>
</template>

<script lang="ts" setup>
import ClusterActions from '@/modules/kubernetes/components/actions/ClusterActions.vue'
import { useXoKubernetesClusterUtils } from '@/modules/kubernetes/composables/xo-kubernetes-cluster-utils.composable.ts'
import { getKubernetesClusterIcon } from '@/modules/kubernetes/utils/kubernetes-cluster.util.ts'
import { getKubernetesClusterRoute } from '@/modules/kubernetes/utils/kubernetes-routes.util.ts'
import type { KubernetesClusterBranch } from '@/modules/treeview/types/tree.type.ts'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import VtsActionsMenu from '@core/components/menu/VtsActionsMenu.vue'
import VtsTreeItem from '@core/components/tree/VtsTreeItem.vue'
import UiLoader from '@core/components/ui/loader/UiLoader.vue'
import UiTreeItemLabel from '@core/components/ui/tree-item-label/UiTreeItemLabel.vue'
import { vTooltip } from '@core/directives/tooltip.directive.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { branch } = defineProps<{
  branch: KubernetesClusterBranch
}>()

const { t } = useI18n()

const { isChangingState, currentOperation } = useXoKubernetesClusterUtils(() => branch.data)

const clusterIcon = computed(() => getKubernetesClusterIcon(branch.data))

const clusterIconTooltip = computed(
  () => currentOperation.value || (branch.data.is_reconciliation_paused ? t('reconciliation-paused') : '')
)
</script>
