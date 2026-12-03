<template>
  <UiPanelCard class="cluster-info-card">
    <UiPanelCardTitle
      :id="cluster.id"
      size="medium"
      :label="cluster.name"
      :to="clusterRoute"
      :icon="clusterIcon"
      :icon-tooltip="currentOperation"
    />
    <div class="content">
      <VtsCardRowKeyValue>
        <template #key>{{ t('status') }}</template>
        <template #value>
          <KubernetesStatus :status />
        </template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue align-top>
        <template #key>{{ t('tags') }}</template>
        <template #value>
          <UiTagsList v-if="displayTags.length > 0">
            <VtsTag v-for="tag in displayTags" :key="tag" :value="tag" />
          </UiTagsList>
        </template>
        <template v-if="displayTags.length > 0" #addons>
          <VtsCopyButton :value="displayTags.join(', ')" />
        </template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue>
        <template #key>{{ t('version') }}</template>
        <template #value>{{ version }}</template>
        <template v-if="version" #addons>
          <VtsCopyButton :value="version" />
        </template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue>
        <template #key>{{ t('created-on') }}</template>
        <template #value>
          <span v-tooltip="createdAtTooltip">{{ createdAtFormatted }}</span>
        </template>
        <template v-if="cluster.created_at" #addons>
          <VtsCopyButton :value="cluster.created_at" />
        </template>
      </VtsCardRowKeyValue>
      <VtsCardRowKeyValue>
        <template #key>{{ t('created-by') }}</template>
        <template #value>{{ creatorLabel }}</template>
        <template v-if="creatorLabel" #addons>
          <VtsCopyButton :value="creatorLabel" />
        </template>
      </VtsCardRowKeyValue>
    </div>
  </UiPanelCard>
</template>

<script setup lang="ts">
import KubernetesStatus from '@/modules/kubernetes/components/KubernetesStatus.vue'
import { useKubernetesClusterCreator } from '@/modules/kubernetes/composables/use-kubernetes-cluster-creator.composable.ts'
import { useXoKubernetesClusterUtils } from '@/modules/kubernetes/composables/xo-kubernetes-cluster-utils.composable.ts'
import type { XoKubernetesCluster } from '@/modules/kubernetes/types/xo-kubernetes.type.ts'
import {
  clusterStatus,
  clusterVersion,
  getKubernetesClusterIcon,
} from '@/modules/kubernetes/utils/kubernetes-cluster.util.ts'
import { getKubernetesClusterRoute } from '@/modules/kubernetes/utils/kubernetes-routes.util.ts'
import { kubernetesTagsToStrings } from '@/modules/kubernetes/utils/kubernetes-tags.util.ts'
import VtsCardRowKeyValue from '@core/components/card/VtsCardRowKeyValue.vue'
import VtsCopyButton from '@core/components/copy-button/VtsCopyButton.vue'
import VtsTag from '@core/components/tag/VtsTag.vue'
import UiPanelCard from '@core/components/ui/panel-card/UiPanelCard.vue'
import UiPanelCardTitle from '@core/components/ui/panel-card-title/UiPanelCardTitle.vue'
import UiTagsList from '@core/components/ui/tag/UiTagsList.vue'
import { vTooltip } from '@core/directives/tooltip.directive.ts'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { cluster } = defineProps<{
  cluster: XoKubernetesCluster
}>()

const { t } = useI18n()

const { createdAtFormatted, createdAtTooltip, currentOperation } = useXoKubernetesClusterUtils(() => cluster)

const clusterIcon = computed(() => getKubernetesClusterIcon(cluster))

const { creatorLabel } = useKubernetesClusterCreator(() => cluster)

const clusterRoute = computed(() => getKubernetesClusterRoute(cluster.id))

const displayTags = computed(() => kubernetesTagsToStrings(cluster.tags))

const version = computed(() => clusterVersion(cluster))

const status = computed(() => clusterStatus(cluster))
</script>

<style scoped lang="postcss">
.cluster-info-card {
  .content {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }
}
</style>
