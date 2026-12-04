<template>
  <VtsStateHero v-if="!areClustersReady" format="page" type="busy" size="large" />
  <VtsStateHero v-else-if="!cluster" format="page" type="not-found" size="large">
    {{ t('object-not-found', { id: route.params.id }) }}
  </VtsStateHero>
  <RouterView v-else v-slot="{ Component }">
    <ClusterHeader v-if="uiStore.hasUi" :cluster />
    <component :is="Component" :cluster />
  </RouterView>
</template>

<script setup lang="ts">
import ClusterHeader from '@/modules/kubernetes/components/ClusterHeader.vue'
import { useXoKubernetesClusterCollection } from '@/modules/kubernetes/remote-resources/use-xo-kubernetes-cluster-collection.ts'
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import { useDefaultTab } from '@core/composables/default-tab.composable.ts'
import { useUiStore } from '@core/stores/ui.store.ts'
import { watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'

useDefaultTab('/kubernetes/cluster/[id]', 'dashboard')

const route = useRoute<'/kubernetes/cluster/[id]'>()

const router = useRouter()

const { t } = useI18n()

const uiStore = useUiStore()

const { areClustersReady, useGetClusterById } = useXoKubernetesClusterCollection()

const cluster = useGetClusterById(() => route.params.id)

watch(cluster, (newCluster, oldCluster) => {
  if (newCluster === undefined && oldCluster?.id === route.params.id) {
    void router.replace({ name: '/kubernetes/(kubernetes)/clusters' })
  }
})
</script>
