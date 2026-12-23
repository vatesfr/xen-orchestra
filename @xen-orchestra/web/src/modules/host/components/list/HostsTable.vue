<template>
  <div class="hosts-table">
    <UiTitle>{{ t('hosts') }}</UiTitle>
    <VtsQueryBuilder v-bind="searchBindings" :schema />
    <div class="container">
      <VtsTable :pagination-bindings :state sticky="right">
        <thead>
          <HeadCells />
        </thead>
        <VtsTableBody v-slot="{ item: host }" :items="paginatedHosts" :get-item-id="host => host.id">
          <VtsRow :selected="selectedHostId === host.id">
            <BodyCells :item="host" />
          </VtsRow>
        </VtsTableBody>
      </VtsTable>
    </div>
  </div>
</template>

<script lang="ts" setup>
import HostMoreActions from '@/modules/host/components/HostMoreActions.vue'
import { useHostQueryBuilder } from '@/modules/host/composables/use-host-query-builder.composable.ts'
import { useXoHostOperationLabel } from '@/modules/host/composables/xo-host-operation-label.composable.ts'
import { type FrontXoHost, useXoHostCollection } from '@/modules/host/remote-resources/use-xo-host-collection.ts'
import { getHostIcon } from '@/modules/host/utils/xo-host.util.ts'
import { getPbdsConnectionStatus } from '@/modules/pbd/utils/xo-pbd.util.ts'
import { useXoPifCollection } from '@/modules/pif/remote-resources/use-xo-pif-collection.ts'
import { getHostIpAddresses } from '@/modules/pif/utils/xo-pif.util.ts'
import { useGetPbdsInScope } from '@/modules/storage-repository/composables/xo-sr-utils.composable.ts'
import type { FrontXoSr } from '@/modules/storage-repository/remote-resources/use-xo-sr-collection.ts'
import VtsQueryBuilder from '@core/components/query-builder/VtsQueryBuilder.vue'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import VtsTableBody from '@core/components/table/VtsTableBody.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { usePagination } from '@core/composables/pagination.composable.ts'
import { useRouteQuery } from '@core/composables/route-query.composable.ts'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { icon } from '@core/icons'
import { useTableColumnVisibility, useTableSort } from '@core/packages/table'
import { useHostColumns } from '@core/tables/column-sets/host-columns.ts'
import { CONNECTION_STATUS } from '@core/types/connection.ts'
import { SR_SCOPE_TYPE, type SrScope } from '@core/types/storage-repository.type.ts'
import { getNonEmptyTags } from '@core/utils/non-empty-tags.util.ts'
import { getStatusSortValue } from '@core/utils/status-sort-value.util.ts'
import { logicAnd, logicNot, logicOr } from '@vueuse/math'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const {
  busy,
  hosts: rawHosts,
  error,
  sr,
} = defineProps<{
  hosts: FrontXoHost[]
  busy?: boolean
  error?: boolean
  sr?: FrontXoSr
}>()

const { t } = useI18n()

const selectedHostId = useRouteQuery('id')

const { pifsByHost, arePifsReady, hasPifFetchError } = useXoPifCollection()

const { isMasterHost } = useXoHostCollection()

const { getHostIconTooltip } = useXoHostOperationLabel()

const isReady = logicAnd(() => !busy, arePifsReady)

const hasError = logicOr(() => error, hasPifFetchError)

const { items: filteredHosts, searchBindings, schema } = useHostQueryBuilder('hosts', () => rawHosts)

const state = useTableState({
  busy: logicNot(isReady),
  error: hasError,
  empty: () =>
    rawHosts.length === 0 ? t('no-host-detected') : filteredHosts.value.length === 0 ? { type: 'no-result' } : false,
})

const { getPbdsInScope } = useGetPbdsInScope()

function getSrConnectionStatus(sr: FrontXoSr, host: FrontXoHost) {
  const scope: SrScope = { type: SR_SCOPE_TYPE.HOST, hostId: host.id }

  return getPbdsConnectionStatus(getPbdsInScope(sr, scope))
}

function getIpAddresses(host: FrontXoHost) {
  return getHostIpAddresses(host.address, pifsByHost.value.get(host.id))
}

function getHostSrConnectionStatus(host: FrontXoHost) {
  return sr === undefined ? CONNECTION_STATUS.DISCONNECTED : getSrConnectionStatus(sr, host)
}

function getMasterIcon(host: FrontXoHost) {
  if (!isMasterHost(host.id)) {
    return undefined
  }

  return {
    icon: icon('status:primary-circle'),
    tooltip: t('master'),
  }
}

const hostColumnVisibility = useTableColumnVisibility('hosts')

const hostSort = useTableSort({
  sortBy: {
    host: (host: FrontXoHost) => host.name_label,
    description: (host: FrontXoHost) => host.name_description,
    ipAddresses: (host: FrontXoHost) => getIpAddresses(host)[0],
    tags: (host: FrontXoHost) => getNonEmptyTags(host.tags)[0],
    srStatus: (host: FrontXoHost) => getStatusSortValue(getHostSrConnectionStatus(host)),
  },
  defaultSort: { columnId: 'host', direction: 'asc' },
  queryParam: 'hosts.sort',
  columnVisibility: hostColumnVisibility,
})

const { pageRecords: paginatedHosts, paginationBindings } = usePagination('hosts', filteredHosts, { sort: hostSort })

const { HeadCells, BodyCells } = useHostColumns({
  exclude: sr === undefined ? ['checkbox', 'srStatus', 'selectItem'] : ['checkbox', 'selectItem'],
  columnVisibility: hostColumnVisibility,
  body: (host: FrontXoHost) => {
    const ipAddresses = computed(() => getIpAddresses(host))
    const hostIcon = computed(() => getHostIcon(host))
    const rightIcon = computed(() => getMasterIcon(host))
    const srConnectionStatus = computed(() => getHostSrConnectionStatus(host))

    return {
      host: r =>
        r({
          label: host.name_label,
          to: { name: '/host/[id]/dashboard', params: { id: host.id } },
          icon: hostIcon.value,
          iconTooltip: getHostIconTooltip(host),
          rightIcon: rightIcon.value,
        }),
      description: r => r(host.name_description),
      ipAddresses: r => r(ipAddresses.value),
      tags: r => r(host.tags),
      srStatus: r => r(srConnectionStatus.value),
      actions: r =>
        r({
          onClick: () => (selectedHostId.value = host.id),
          component: HostMoreActions,
          props: { host, layout: 'change-state-submenu' },
        }),
    }
  },
  sort: hostSort,
})
</script>

<style lang="postcss" scoped>
.hosts-table {
  display: flex;
  flex-direction: column;
  gap: 2.4rem;

  .container {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
  }
}
</style>
