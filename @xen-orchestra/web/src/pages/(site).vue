<template>
  <VtsStateHero v-if="!arePoolsReady" format="page" type="busy" size="large" />
  <RouterView v-else v-slot="{ Component }">
    <SiteHeader />
    <component :is="Component" />
  </RouterView>
</template>

<script lang="ts" setup>
import { useXoPoolCollection } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import SiteHeader from '@/modules/site/components/SiteHeader.vue'
import { useSiteDefaultTab } from '@/modules/site/composables/use-site-default-tab.composable.ts'
import VtsStateHero from '@core/components/state-hero/VtsStateHero.vue'
import { useDefaultTab } from '@core/composables/default-tab.composable.ts'

useDefaultTab('/(site)', useSiteDefaultTab().value)

const { arePoolsReady } = useXoPoolCollection()
</script>
