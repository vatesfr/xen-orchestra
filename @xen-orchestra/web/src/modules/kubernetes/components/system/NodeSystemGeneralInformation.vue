<template>
  <UiCard>
    <UiTitle>
      {{ t('general-information') }}
    </UiTitle>
    <VtsTabularKeyValueList>
      <VtsTabularKeyValueRow :label="t('name')" :value="node.name" copy />
      <VtsTabularKeyValueRow :label="t('uuid')" :value="node.id" copy />
      <VtsTabularKeyValueRow :label="t('role')" :value="roleLabel" />
      <VtsTabularKeyValueRow :label="t('cluster')">
        <template #value>
          <UiLink size="medium" :to="clusterRoute" :icon="clusterIcon" :icon-tooltip="clusterIconTooltip">
            {{ clusterLabel }}
          </UiLink>
        </template>
      </VtsTabularKeyValueRow>
      <VtsTabularKeyValueRow :label="t('vm')" :value="node.vm_id">
        <template v-if="vm" #value>
          <UiLink
            size="medium"
            :to="{ name: '/vm/[id]/dashboard', params: { id: vm.id } }"
            :icon="vmIcon"
            :icon-tooltip="vmIconTooltip"
          >
            {{ vm.name_label }}
          </UiLink>
        </template>
      </VtsTabularKeyValueRow>
      <VtsTabularKeyValueRow :label="t('kubernetes-version')" :value="node.version" />
    </VtsTabularKeyValueList>
  </UiCard>
</template>

<script setup lang="ts">
import { useXoKubernetesClusterOperationLabel } from '@/modules/kubernetes/composables/xo-kubernetes-cluster-operation-label.composable.ts'
import { useXoKubernetesNodeCluster } from '@/modules/kubernetes/composables/xo-kubernetes-node-cluster.composable.ts'
import { useXoKubernetesNodeUtils } from '@/modules/kubernetes/composables/xo-kubernetes-node-utils.composable.ts'
import type { XoKubernetesNode } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import { getKubernetesClusterIcon } from '@/modules/kubernetes/utils/kubernetes-cluster.util.ts'
import { useXoVmOperationLabel } from '@/modules/vm/composables/xo-vm-operation-label.composable.ts'
import { useXoVmCollection } from '@/modules/vm/remote-resources/use-xo-vm-collection.ts'
import { getVmIcon } from '@/modules/vm/utils/xo-vm.util.ts'
import VtsTabularKeyValueList from '@core/components/tabular-key-value-list/VtsTabularKeyValueList.vue'
import VtsTabularKeyValueRow from '@core/components/tabular-key-value-row/VtsTabularKeyValueRow.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { node } = defineProps<{
  node: XoKubernetesNode
}>()

const { t } = useI18n()

const { roleLabels } = useXoKubernetesNodeUtils()

const roleLabel = computed(() => roleLabels.value[node.role])

const { cluster, clusterRoute, clusterLabel } = useXoKubernetesNodeCluster(() => node)

const { getClusterIconTooltip } = useXoKubernetesClusterOperationLabel()

const clusterIcon = computed(() => getKubernetesClusterIcon(cluster.value))

const clusterIconTooltip = computed(() => getClusterIconTooltip(cluster.value))

const { getVmById } = useXoVmCollection()

const vm = computed(() => getVmById(node.vm_id))

const { getVmIconTooltip } = useXoVmOperationLabel()

const vmIcon = computed(() => getVmIcon(vm.value))

const vmIconTooltip = computed(() => getVmIconTooltip(vm.value))
</script>
