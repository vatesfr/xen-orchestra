<template>
  <VtsTableBulkActions :actions="bulkActions" />
</template>

<script lang="ts" setup>
import { useXoProxyDelete } from '@/modules/proxy/composables/use-xo-proxy-delete.composable.ts'
import { useXoProxyForceUpgrade } from '@/modules/proxy/composables/use-xo-proxy-force-upgrade.composable.ts'
import { useXoProxyUpgrade } from '@/modules/proxy/composables/use-xo-proxy-upgrade.composable.ts'
import type { FrontXoProxy } from '@/modules/proxy/remote-resources/use-xo-proxy-collection.ts'
import type { ActionItem } from '@core/components/menu/VtsActionsMenu.vue'
import VtsTableBulkActions from '@core/components/table/VtsTableBulkActions.vue'
import { computed } from 'vue'

const { proxies } = defineProps<{
  proxies: FrontXoProxy[]
}>()

const { upgradeAction } = useXoProxyUpgrade(() => proxies)

const { forceUpgradeAction } = useXoProxyForceUpgrade(() => proxies)

const { deleteAction } = useXoProxyDelete(() => proxies)

const bulkActions = computed<ActionItem[]>(() => [upgradeAction.value, forceUpgradeAction.value, deleteAction.value])
</script>
