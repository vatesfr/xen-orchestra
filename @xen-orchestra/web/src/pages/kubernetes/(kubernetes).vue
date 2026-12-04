<template>
  <RouterView v-slot="{ Component }">
    <KubernetesHeader />
    <component :is="Component" />
  </RouterView>
</template>

<script lang="ts" setup>
import KubernetesHeader from '@/modules/kubernetes/components/KubernetesHeader.vue'
import { useDefaultTab } from '@core/composables/default-tab.composable.ts'

useDefaultTab('/kubernetes/(kubernetes)', 'clusters')
</script>
