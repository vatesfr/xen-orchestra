<template>
  <MenuItem
    accent="danger"
    icon="action:disconnect"
    :busy="isDisconnectingServer"
    :disabled="!canDisconnectServer"
    :restricted="isDisconnectServerRestricted"
    @click="disconnectServer()"
  >
    {{ t('action:disconnect-pool') }}
  </MenuItem>
</template>

<script lang="ts" setup>
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import { useServerDisconnect } from '@/modules/server/composables/use-server-disconnect.composable.ts'
import { useXoServerCollection } from '@/modules/server/remote-resources/use-xo-server-collection.ts'
import MenuItem from '@core/components/menu/MenuItem.vue'
import type { XoServer } from '@vates/types'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { poolId } = defineProps<{ poolId: FrontXoPool['id'] }>()

const { t } = useI18n()

const { serverByPool } = useXoServerCollection()

const serverId = computed(() => serverByPool.value.get(poolId)?.[0]?.id ?? ('' as XoServer['id']))

const { disconnectServer, canDisconnectServer, isDisconnectingServer, isDisconnectServerRestricted } =
  useServerDisconnect(serverId)
</script>
