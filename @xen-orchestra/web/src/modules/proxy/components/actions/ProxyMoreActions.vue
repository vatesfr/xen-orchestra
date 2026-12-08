<template>
  <VtsActionItems :actions="moreActions" />
</template>

<script lang="ts" setup>
import { useXoProxyDelete } from '@/modules/proxy/composables/use-xo-proxy-delete.composable.ts'
import { useXoProxyForceUpgrade } from '@/modules/proxy/composables/use-xo-proxy-force-upgrade.composable.ts'
import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import VtsActionItems from '@core/components/menu/VtsActionItems.vue'
import { computed } from 'vue'

const { proxy } = defineProps<{
  proxy: FrontXoProxy
}>()

const { forceUpgradeAction } = useXoProxyForceUpgrade(() => [proxy])

const { deleteAction } = useXoProxyDelete(() => [proxy])

const moreActions = computed(() => [forceUpgradeAction.value, deleteAction.value])
</script>
