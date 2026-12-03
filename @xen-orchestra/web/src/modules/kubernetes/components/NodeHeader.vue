<template>
  <UiHeadBar>
    {{ node.name }}
    <template #icon>
      <VtsIcon :name="nodeIcon" :tooltip="currentOperation" size="medium" />
    </template>
    <template v-if="isChangingState || isControlPlaneNode(node)" #status>
      <UiLoader
        v-if="isChangingState"
        v-tooltip="{
          placement: 'top',
          content: currentOperation,
        }"
      />
      <VtsIcon
        v-if="isControlPlaneNode(node)"
        v-tooltip="t('control-plane')"
        name="status:primary-circle"
        size="medium"
      />
    </template>
    <template #actions>
      <MenuList placement="bottom-end">
        <template #trigger="{ open }">
          <UiButtonIcon
            v-tooltip="{
              placement: 'left',
              content: t('more-actions'),
            }"
            icon="action:more-actions"
            accent="brand"
            size="medium"
            @click="open($event)"
          />
        </template>
        <NodeActions :node />
      </MenuList>
    </template>
  </UiHeadBar>
  <TabList>
    <RouterLink
      v-slot="{ isActive, href }"
      :to="{ name: '/kubernetes/node/[id]/dashboard', params: { id: node.id } }"
      custom
    >
      <UiTabItem :active="isActive" :href tag="a">
        {{ t('dashboard') }}
      </UiTabItem>
    </RouterLink>
    <RouterLink
      v-slot="{ isActive, href }"
      :to="{ name: '/kubernetes/node/[id]/system', params: { id: node.id } }"
      custom
    >
      <UiTabItem :active="isActive" :href tag="a">
        {{ t('system') }}
      </UiTabItem>
    </RouterLink>
  </TabList>
</template>

<script setup lang="ts">
import NodeActions from '@/modules/kubernetes/components/actions/node/NodeActions.vue'
import { useXoKubernetesNodeCluster } from '@/modules/kubernetes/composables/xo-kubernetes-node-cluster.composable.ts'
import type { XoKubernetesNode } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { getKubernetesNodeIcon, isControlPlaneNode } from '@/modules/kubernetes/utils/kubernetes-node.util.ts'
import VtsIcon from '@core/components/icon/VtsIcon.vue'
import MenuList from '@core/components/menu/MenuList.vue'
import TabList from '@core/components/tab-list/TabList.vue'
import UiButtonIcon from '@core/components/ui/button-icon/UiButtonIcon.vue'
import UiHeadBar from '@core/components/ui/head-bar/UiHeadBar.vue'
import UiLoader from '@core/components/ui/loader/UiLoader.vue'
import UiTabItem from '@core/components/ui/tab-item/UiTabItem.vue'
import { vTooltip } from '@core/directives/tooltip.directive.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { node } = defineProps<{
  node: XoKubernetesNode
}>()

const { t } = useI18n()

const { cluster, isChangingState, currentOperation } = useXoKubernetesNodeCluster(() => node)

const nodeIcon = computed(() => getKubernetesNodeIcon(node, cluster.value))
</script>
