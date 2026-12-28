<template>
  <div class="pools-table">
    <UiTitle>
      {{ t('pools') }}
    </UiTitle>
    <VtsQueryBuilder v-bind="searchBindings" :schema />
    <div class="container">
      <VtsTable :state :pagination-bindings sticky="right">
        <thead>
          <tr>
            <HeadCells />
          </tr>
        </thead>
        <VtsTableBody v-slot="{ item: server }" :items="paginatedServers" :get-item-id="server => server.id">
          <VtsRow :selected="selectedServerId === server.id">
            <BodyCells :item="server" />
          </VtsRow>
        </VtsTableBody>
      </VtsTable>
    </div>
  </div>
</template>

<script setup lang="ts">
import { usePoolBugToolsDownload } from '@/modules/pool/composables/use-pool-bugtools-download.composable.ts'
import {
  type PoolDisplayData,
  type PoolFilterableData,
  usePoolEnhancedData,
} from '@/modules/pool/composables/use-pool-enhanced-data.composable.ts'
import { useServerDisconnect } from '@/modules/server/composables/use-server-disconnect.composable.ts'
import { useServerForget } from '@/modules/server/composables/use-server-forget.composable.ts'
import { useXoServerConnectJob } from '@/modules/server/jobs/xo-server-connect.job.ts'
import {
  type FrontXoServer,
  useXoServerCollection,
} from '@/modules/server/remote-resources/use-xo-server-collection.ts'
import VtsQueryBuilder from '@core/components/query-builder/VtsQueryBuilder.vue'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import VtsTableBody from '@core/components/table/VtsTableBody.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { usePagination } from '@core/composables/pagination.composable.ts'
import { useRouteQuery } from '@core/composables/route-query.composable.ts'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { useQueryBuilderSchema } from '@core/packages/query-builder/schema/use-query-builder-schema.ts'
import { useQueryBuilderFilter } from '@core/packages/query-builder/use-query-builder-filter.ts'
import { useTableColumnVisibility, useTableSort } from '@core/packages/table'
import { useServerColumns } from '@core/tables/column-sets/server-columns.ts'
import { useStringSchema } from '@core/utils/query-builder/use-string-schema.ts'
import { getStatusSortValue } from '@core/utils/status-sort-value.util.ts'
import { logicNot } from '@vueuse/math'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { servers: rawServers } = defineProps<{
  servers: FrontXoServer[]
}>()

const { t } = useI18n()

const { areServersReady, hasServerFetchError } = useXoServerCollection()

const selectedServerId = useRouteQuery('id')

const { filterableServers, getDisplayData } = usePoolEnhancedData(() => rawServers)

const { items: filteredServers, searchBindings } = useQueryBuilderFilter<PoolFilterableData>(
  'servers',
  () => filterableServers.value
)

const schema = useQueryBuilderSchema<PoolFilterableData>({
  '': useStringSchema(t('any-property')),
  poolName: useStringSchema(t('name')),
  masterHostIp: useStringSchema(t('ip-address')),
  poolStatus: useStringSchema(t('status'), {
    connected: t('connected'),
    connecting: t('connecting'),
    disconnecting: t('disconnecting'),
    disconnected: t('disconnected'),
    'unable-to-connect-to-the-pool': t('unable-to-connect-to-the-pool'),
  }),
  primaryHostName: useStringSchema(t('master')),
})

const state = useTableState({
  busy: logicNot(areServersReady),
  error: hasServerFetchError,
  empty: () =>
    rawServers.length === 0
      ? t('no-server-detected')
      : filteredServers.value.length === 0
        ? { type: 'no-result' }
        : false,
})

const displayServers = computed(() => filteredServers.value.map(server => getDisplayData(server)))

const serverColumnVisibility = useTableColumnVisibility('servers')

const serverSort = useTableSort({
  sortBy: {
    pool: (server: PoolDisplayData) => server.poolName,
    hostIp: (server: PoolDisplayData) => server.masterHostIp,
    status: (server: PoolDisplayData) => getStatusSortValue(server.poolStatus),
    primaryHost: (server: PoolDisplayData) => server.primaryHostName,
  },
  queryParam: 'servers.sort',
  columnVisibility: serverColumnVisibility,
})

const { pageRecords: paginatedServers, paginationBindings } = usePagination('servers', displayServers, {
  sort: serverSort,
})

const { HeadCells, BodyCells } = useServerColumns({
  columnVisibility: serverColumnVisibility,
  body: (server: PoolDisplayData) => {
    const poolInfo = computed(() => ({
      label: server.poolName,
      to: server.poolId
        ? {
            name: '/pool/[id]/dashboard',
            params: { id: server.poolId },
          }
        : undefined,
      icon: server.poolIcon,
    }))

    const serverIdArg = computed(() => server.id)

    const {
      run: connectServer,
      canRun: canConnectServer,
      isRunning: isConnectingServer,
      isRestricted: isConnectServerRestricted,
    } = useXoServerConnectJob([serverIdArg])

    const { disconnectServer, canDisconnectServer, isDisconnectingServer, isDisconnectServerRestricted } =
      useServerDisconnect(() => server.id)

    const {
      download: downloadBugTools,
      isBusy: isDownloadBusy,
      isDisabled: isDownloadDisabled,
    } = usePoolBugToolsDownload(() => server.poolId)

    async function handleConnect() {
      try {
        await connectServer()
      } catch (error) {
        console.error('Error when connecting server:', error)
      }
    }

    const { forgetServer, isForgettingServer, isForgetServerRestricted } = useServerForget(
      () => server.id,
      () => server.label
    )

    return {
      pool: r => r(poolInfo.value),
      hostIp: r => r(server.masterHostIp),
      status: r => r(server.poolStatus),
      primaryHost: r =>
        r({
          label: server.primaryHostName,
          to: server.master ? `/host/${server.master}/dashboard` : undefined,
          icon: server.primaryHostIcon,
          iconTooltip: server.primaryHostIconTooltip,
          rightIcon: server.primaryHostRightIcon
            ? {
                icon: server.primaryHostRightIcon,
                tooltip: t('master'),
              }
            : undefined,
        }),
      actions: r =>
        r({
          onClick: () => (selectedServerId.value = server.id),
          actions: [
            server.status === 'connected' || server.status === 'connecting'
              ? {
                  label: t('action:disconnect-pool'),
                  icon: 'action:disconnect',
                  busy: isDisconnectingServer.value,
                  disabled: !canDisconnectServer.value,
                  restricted: isDisconnectServerRestricted.value,
                  onClick: () => disconnectServer(),
                  accent: 'danger',
                }
              : {
                  label: t('action:connect-pool'),
                  icon: 'action:connect',
                  busy: isConnectingServer.value,
                  disabled: !canConnectServer.value,
                  restricted: isConnectServerRestricted.value,
                  onClick: () => handleConnect(),
                },
            {
              label: t('action:download-bugtools-archive'),
              icon: 'action:download',
              busy: isDownloadBusy.value,
              disabled: isDownloadDisabled.value,
              onClick: () => downloadBugTools(),
            },
            {
              label: t('action:forget'),
              icon: 'action:forget',
              busy: isForgettingServer.value,
              restricted: isForgetServerRestricted.value,
              onClick: () => forgetServer(),
              accent: 'danger',
            },
          ],
        }),
    }
  },
  sort: serverSort,
})
</script>

<style scoped lang="postcss">
.pools-table,
.container {
  display: flex;
  flex-direction: column;
}

.pools-table {
  gap: 2.4rem;
}

.container {
  gap: 0.8rem;
}
</style>
