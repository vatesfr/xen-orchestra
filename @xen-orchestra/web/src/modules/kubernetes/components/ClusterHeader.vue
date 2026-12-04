<template>
  <UiHeadBar>
    {{ cluster.name }}
    <template #icon>
      <VtsIcon :name="clusterIcon" :tooltip="currentOperation" size="medium" />
    </template>
    <template v-if="isChangingState" #status>
      <UiLoader
        v-tooltip="{
          placement: 'top',
          content: currentOperation,
        }"
      />
    </template>
    <template #actions>
      <ClusterHeaderActions :cluster />
    </template>
  </UiHeadBar>
  <TabList :label="cluster.name">
    <RouterLink
      v-slot="{ isActive, href }"
      :to="{ name: '/kubernetes/cluster/[id]/dashboard', params: { id: cluster.id } }"
      custom
    >
      <UiTabItem :active="isActive" :href tag="a">
        {{ t('dashboard') }}
      </UiTabItem>
    </RouterLink>
    <RouterLink
      v-slot="{ isActive, href }"
      :to="{ name: '/kubernetes/cluster/[id]/system', params: { id: cluster.id } }"
      custom
    >
      <UiTabItem :active="isActive" :href tag="a">
        {{ t('system') }}
      </UiTabItem>
    </RouterLink>
    <RouterLink
      v-slot="{ isActive, href }"
      :to="{ name: '/kubernetes/cluster/[id]/nodes', params: { id: cluster.id } }"
      custom
    >
      <UiTabItem :active="isActive" :href tag="a">
        {{ t('nodes') }}
      </UiTabItem>
    </RouterLink>
  </TabList>
</template>

<script setup lang="ts">
import ClusterHeaderActions from '@/modules/kubernetes/components/actions/ClusterHeaderActions.vue'
import { useXoKubernetesClusterUtils } from '@/modules/kubernetes/composables/xo-kubernetes-cluster-utils.composable.ts'
import type { XoKubernetesCluster } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { getKubernetesClusterIcon } from '@/modules/kubernetes/utils/kubernetes-cluster.util.ts'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import TabList from '@core/components/tab-list/TabList.vue'
import UiHeadBar from '@core/components/ui/head-bar/UiHeadBar.vue'
import UiLoader from '@core/components/ui/loader/UiLoader.vue'
import UiTabItem from '@core/components/ui/tab-item/UiTabItem.vue'
import { vTooltip } from '@core/directives/tooltip.directive.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { cluster } = defineProps<{
  cluster: XoKubernetesCluster
}>()

const { t } = useI18n()

const { isChangingState, currentOperation } = useXoKubernetesClusterUtils(() => cluster)

const clusterIcon = computed(() => getKubernetesClusterIcon(cluster))
</script>
