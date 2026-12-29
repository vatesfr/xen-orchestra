<template>
  <VtsActionItems :actions="moreActions" />
</template>

<script lang="ts" setup>
import { useXoProxyActions } from '@/modules/proxy/composables/use-xo-proxy-actions.composable.ts'
import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import VtsActionItems from '@core/components/menu/VtsActionItems.vue'

const { proxy } = defineProps<{
  proxy: FrontXoProxy
}>()

const { moreActions } = useXoProxyActions(() => proxy)
</script>
