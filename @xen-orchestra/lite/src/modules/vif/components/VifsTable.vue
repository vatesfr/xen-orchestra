<template>
  <div class="vifs-table">
    <UiTitle>
      {{ t('vifs') }}
      <template #action>
        <slot name="title-actions" />
      </template>
    </UiTitle>
    <UiQuerySearchBar v-bind="searchBindings" />
    <VtsTable :state :pagination-bindings sticky="right">
      <thead>
        <tr>
          <HeadCells />
        </tr>
      </thead>
      <tbody>
        <VtsRow v-for="vif of paginatedVifs" :key="vif.uuid" :selected="selectedVifId === vif.uuid">
          <BodyCells :item="vif" />
        </VtsRow>
      </tbody>
    </VtsTable>
  </div>
</template>

<script setup lang="ts">
import type { XenApiVif, XenApiVm } from '@/libs/xen-api/xen-api.types.ts'
import { getPoolNetworkRoute } from '@/modules/network/utils/network.util.ts'
import { useVifConnection } from '@/modules/vif/composables/use-vif-connection.composable.ts'
import { useVifDelete } from '@/modules/vif/composables/use-vif-delete.composable.ts'
import { useVifEdit } from '@/modules/vif/composables/use-vif-edit.composable.ts'
import { useVifUtils } from '@/modules/vif/composables/vif-utils.composable.ts'
import { getVifRoute } from '@/modules/vif/utils/vif.util.ts'
import { useNetworkStore } from '@/stores/xen-api/network.store.ts'
import { usePoolStore } from '@/stores/xen-api/pool.store.ts'
import { useVifStore } from '@/stores/xen-api/vif.store.ts'
import { useVmGuestMetricsStore } from '@/stores/xen-api/vm-guest-metrics.store.ts'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import UiQuerySearchBar from '@core/components/ui/query-search-bar/UiQuerySearchBar.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { usePagination } from '@core/composables/pagination.composable.ts'
import { useRouteQuery } from '@core/composables/route-query.composable.ts'
import { useSearchFilter } from '@core/composables/search-filter.composable.ts'
import { useStatusLabel } from '@core/composables/status-label.composable.ts'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { useVifLockingModeLabels } from '@core/composables/vif-locking-mode-label.composable.ts'
import { icon } from '@core/icons'
import { useMapper } from '@core/packages/mapper'
import { type ActionItem } from '@core/tables/column-definitions/action-column.ts'
import { useVifNetworkColumns } from '@core/tables/column-sets/vif-network-columns.ts'
import { renderBodyCell } from '@core/tables/helpers/render-body-cell.ts'
import { CONNECTION_ACTION, CONNECTION_STATUS } from '@core/types/connection.ts'
import { compareFirstStrings, compareStrings } from '@core/utils/compare-strings.util.ts'
import { getUniqueIpAddressesForDevice } from '@core/utils/ip-address.utils.ts'
import { logicNot } from '@vueuse/math'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { vifs: rawVifs, vm } = defineProps<{
  vifs: XenApiVif[]
  vm: XenApiVm
}>()

defineSlots<{
  'title-actions'(): any
}>()

const { getByOpaqueRef: getNetworkByOpaqueRef } = useNetworkStore().subscribe()
const { getByOpaqueRef: getGuestMetricsByOpaqueRef } = useVmGuestMetricsStore().subscribe()
const { isReady, hasError } = useVifStore().subscribe()
const { pool } = usePoolStore().subscribe()
const { t } = useI18n()

const { goToVifEdit } = useVifEdit()

const selectedVifId = useRouteQuery('id')

const getNetworkName = (vif: XenApiVif) => getNetworkByOpaqueRef(vif.network)?.name_label ?? ''

const { items: filteredVifs, searchBindings } = useSearchFilter(
  () => rawVifs,
  vif => [...Object.values(vif), getNetworkName(vif)]
)

const state = useTableState({
  busy: logicNot(isReady),
  error: hasError,
  empty: () =>
    rawVifs.length === 0 ? t('no-vif-detected') : filteredVifs.value.length === 0 ? { type: 'no-result' } : false,
})

const getIpAddresses = (vif: XenApiVif) => {
  const networks = getGuestMetricsByOpaqueRef(vm.guest_metrics)?.networks

  return getUniqueIpAddressesForDevice(networks, vif.device)
}

// Computed once per VIF, so that a sort doesn't look up the guest metrics on each comparison
const ipAddressesByVif = computed(() => new Map(filteredVifs.value.map(vif => [vif, getIpAddresses(vif)])))

const getStatus = (vif: XenApiVif) =>
  vif.currently_attached ? CONNECTION_STATUS.CONNECTED : CONNECTION_STATUS.DISCONNECTED

const compareDevices = (vif1: XenApiVif, vif2: XenApiVif) => compareStrings(vif1.device, vif2.device)

const { compareStatuses } = useStatusLabel()

const { compareLockingModes } = useVifLockingModeLabels()

const { HeadCells, BodyCells, sortItems } = useVifNetworkColumns({
  id: 'vifs',
  body: (vif: XenApiVif) => {
    const ipAddresses = computed(() => getIpAddresses(vif))

    const network = computed(() => getNetworkByOpaqueRef(vif.network))

    const poolNetworkRoute = computed(() =>
      pool.value && network.value ? getPoolNetworkRoute(pool.value.uuid, network.value.uuid) : undefined
    )

    const { lockingModeLabel } = useVifUtils(() => vif)

    const {
      connectVifs,
      disconnectVifs,
      canConnectVifs,
      canDisconnectVifs,
      isConnectingVifs,
      isDisconnectingVifs,
      connectVifsErrorMessage,
      disconnectVifsErrorMessage,
    } = useVifConnection({
      vifs: () => [vif],
      vm: () => vm,
    })

    const { deleteVifs, canDeleteVifs, isDeletingVifs, deleteVifsErrorMessage } = useVifDelete(() => [vif])

    const connectionAction = useMapper(
      () => (vif.currently_attached ? CONNECTION_ACTION.DISCONNECT : CONNECTION_ACTION.CONNECT),
      () => ({
        connect: {
          label: t('action:connect'),
          icon: 'action:connect',
          onClick: () => connectVifs(),
          disabled: !canConnectVifs.value,
          busy: isConnectingVifs.value,
          hint: canConnectVifs.value ? undefined : connectVifsErrorMessage.value,
        } satisfies ActionItem,
        disconnect: {
          label: t('action:disconnect'),
          icon: 'action:disconnect',
          onClick: () => disconnectVifs(),
          disabled: !canDisconnectVifs.value,
          busy: isDisconnectingVifs.value,
          hint: canDisconnectVifs.value ? undefined : disconnectVifsErrorMessage.value,
        } satisfies ActionItem,
      }),
      'connect'
    )

    return {
      vif: r =>
        r({
          label: t('vif'),
          to: getVifRoute(vif.uuid),
          icon: icon('object:vif'),
        }),
      network: r =>
        network.value
          ? r({
              label: network.value.name_label,
              to: poolNetworkRoute.value,
              icon: icon('object:network'),
            })
          : renderBodyCell(),
      device: r => r(t('vif-device', { device: vif.device })),
      status: r => r(getStatus(vif)),
      ipsAddresses: r => r(ipAddresses.value),
      macAddresses: r => r(vif.MAC),
      mtu: r => r(vif.MTU),
      lockingMode: r => r(lockingModeLabel.value),
      actions: r =>
        r({
          onClick: () => (selectedVifId.value = vif.uuid),
          actions: [
            { label: t('action:edit'), icon: 'action:edit', onClick: () => goToVifEdit(vif) } satisfies ActionItem,
            connectionAction.value,
            {
              label: t('action:delete'),
              icon: 'action:delete',
              onClick: () => deleteVifs(),
              disabled: !canDeleteVifs.value,
              busy: isDeletingVifs.value,
              hint: canDeleteVifs.value ? undefined : deleteVifsErrorMessage.value,
              accent: 'danger',
            } satisfies ActionItem,
          ],
        }),
    }
  },
  sort: {
    // Every VIF row is labelled "VIF", they are told apart by their device
    vif: compareDevices,
    network: (vif1, vif2) => compareStrings(getNetworkName(vif1), getNetworkName(vif2)),
    device: compareDevices,
    status: (vif1, vif2) => compareStatuses(getStatus(vif1), getStatus(vif2)),
    ipsAddresses: (vif1, vif2) =>
      compareFirstStrings(ipAddressesByVif.value.get(vif1) ?? [], ipAddressesByVif.value.get(vif2) ?? []),
    macAddresses: (vif1, vif2) => compareStrings(vif1.MAC, vif2.MAC),
    mtu: (vif1, vif2) => vif1.MTU - vif2.MTU,
    lockingMode: (vif1, vif2) => compareLockingModes(vif1.locking_mode, vif2.locking_mode),
  },
})

const sortedVifs = computed(() => sortItems(filteredVifs.value))

const { pageRecords: paginatedVifs, paginationBindings } = usePagination('vifs', sortedVifs)
</script>

<style scoped lang="postcss">
.vifs-table {
  display: flex;
  flex-direction: column;
  gap: 2.4rem;
}
</style>
