<template>
  <VtsContentSidePanel>
    <div class="container">
      <UiCard>
        <ProxiesTable :proxies :busy="!areProxiesReady" :error="hasProxyFetchError" />
      </UiCard>
    </div>

    <template #panel>
      <ProxySidePanel :proxy="selectedProxy" @close="selectedProxy = undefined" />
    </template>
  </VtsContentSidePanel>
</template>

<script setup lang="ts">
import ProxySidePanel from '@/modules/proxy/components/list/panel/ProxySidePanel.vue'
import ProxiesTable from '@/modules/proxy/components/list/ProxiesTable.vue'
import { type FrontXoProxy, useXoProxyCollection } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import VtsContentSidePanel from '@core/components/layout/VtsContentSidePanel.vue'
import UiCard from '@core/components/ui/card/UiCard.vue'
import { useRouteQuery } from '@core/composables/route-query.composable.ts'

const { proxies, getProxyById, areProxiesReady, hasProxyFetchError } = useXoProxyCollection()

const selectedProxy = useRouteQuery<FrontXoProxy | undefined>('id', {
  toData: id => getProxyById(id as FrontXoProxy['id']),
  toQuery: proxy => proxy?.id ?? '',
})
</script>

<style scoped lang="postcss">
.container {
  height: fit-content;
  gap: 0.8rem;
  margin: 0.8rem;
  display: flex;
  flex-direction: column;
}
</style>
