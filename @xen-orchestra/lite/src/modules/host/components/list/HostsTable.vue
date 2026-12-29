<template>
  <div class="hosts-table">
    <UiTitle>
      {{ t('hosts') }}
    </UiTitle>
    <UiQuerySearchBar v-bind="searchBindings" />
    <div class="container">
      <VtsTable :pagination-bindings :state sticky="right">
        <thead>
          <tr>
            <HeadCells />
          </tr>
        </thead>
        <VtsTableBody v-slot="{ item: host }" :items="paginatedHosts" :get-item-id="host => host.$ref">
          <VtsRow :selected="selectedHostId === host.uuid">
            <BodyCells :item="host" />
          </VtsRow>
        </VtsTableBody>
      </VtsTable>
    </div>
  </div>
</template>

<script lang="ts" setup>
import type { XenApiHost } from '@/libs/xen-api/xen-api.types.ts'
import { getHostIcon } from '@/modules/host/utils/host.util.ts'
import { getHostIpAddresses } from '@/modules/pif/utils/pif.util.ts'
import { useHostMetricsStore } from '@/stores/xen-api/host-metrics.store.ts'
import { usePifStore } from '@/stores/xen-api/pif.store.ts'
import { usePoolStore } from '@/stores/xen-api/pool.store.ts'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import VtsTableBody from '@core/components/table/VtsTableBody.vue'
import UiQuerySearchBar from '@core/components/ui/query-search-bar/UiQuerySearchBar.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { usePagination } from '@core/composables/pagination.composable.ts'
import { useRouteQuery } from '@core/composables/route-query.composable.ts'
import { useSearchFilter } from '@core/composables/search-filter.composable.ts'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { icon } from '@core/icons'
import { useTableSort } from '@core/packages/table'
import { useHostColumns } from '@core/tables/column-sets/host-columns.ts'
import { getNonEmptyTags } from '@core/utils/non-empty-tags.util.ts'
import { logicAnd, logicNot, logicOr } from '@vueuse/math'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const {
  hosts: rawHosts,
  busy,
  error,
} = defineProps<{
  hosts: XenApiHost[]
  busy?: boolean
  error?: boolean
}>()

const { t } = useI18n()

const { getHostPowerState } = useHostMetricsStore().subscribe()
const { isMasterHost } = usePoolStore().subscribe()
const { pifsByHost, isReady: arePifsReady, hasError: hasPifError } = usePifStore().subscribe()

const isReady = logicAnd(() => !busy, arePifsReady)

const hasError = logicOr(() => error, hasPifError)

const selectedHostId = useRouteQuery('id')

const { items: filteredHosts, searchBindings } = useSearchFilter(() => rawHosts)

const state = useTableState({
  busy: logicNot(isReady),
  error: hasError,
  empty: () => {
    if (rawHosts.length === 0) {
      return t('no-host-detected')
    }

    if (filteredHosts.value.length === 0) {
      return { type: 'no-result' }
    }

    return false
  },
})

function getMasterIcon(host: XenApiHost) {
  if (!isMasterHost(host.$ref)) {
    return undefined
  }

  return {
    icon: icon('status:primary-circle'),
    tooltip: t('master'),
  }
}

const getIpAddresses = (host: XenApiHost) => getHostIpAddresses(host.address, pifsByHost.value.get(host.$ref))

const hostSort = useTableSort({
  sortBy: {
    host: (host: XenApiHost) => host.name_label,
    description: (host: XenApiHost) => host.name_description,
    ipAddresses: (host: XenApiHost) => getIpAddresses(host)[0],
    tags: (host: XenApiHost) => getNonEmptyTags(host.tags)[0],
  },
  defaultSort: { columnId: 'host', direction: 'asc' },
  queryParam: 'hosts.sort',
})

const { pageRecords: paginatedHosts, paginationBindings } = usePagination('hosts', filteredHosts, { sort: hostSort })

const { HeadCells, BodyCells } = useHostColumns({
  columns: ['host', 'description', 'ipAddresses', 'tags', 'selectItem'],
  body: (host: XenApiHost) => {
    const ipAddresses = computed(() => getIpAddresses(host))
    const hostIcon = computed(() => getHostIcon(host, getHostPowerState(host)))
    const rightIcon = computed(() => getMasterIcon(host))

    return {
      host: r =>
        r({
          label: host.name_label,
          to: { name: '/host/[uuid]/dashboard', params: { uuid: host.uuid } },
          icon: hostIcon.value,
          rightIcon: rightIcon.value,
        }),
      description: r => r(host.name_description),
      ipAddresses: r => r(ipAddresses.value),
      tags: r => r(host.tags),
      selectItem: r => r(() => (selectedHostId.value = host.uuid)),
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
