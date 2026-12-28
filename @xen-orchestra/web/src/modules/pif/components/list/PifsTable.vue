<template>
  <div class="pifs-table">
    <UiTitle>
      {{ t('pifs') }}
      <template #action>
        <slot name="title-actions" />
      </template>
    </UiTitle>
    <VtsQueryBuilder v-bind="searchBindings" :schema />
    <div class="container">
      <VtsTable :state :pagination-bindings sticky="right">
        <thead>
          <tr>
            <HeadCells />
          </tr>
        </thead>
        <VtsTableBody v-slot="{ item: pif }" :items="paginatedPifs" :get-item-id="pif => pif.id">
          <VtsRow :selected="selectedPifId === pif.id">
            <BodyCells :item="pif" />
          </VtsRow>
        </VtsTableBody>
      </VtsTable>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useXoNetworkCollection } from '@/modules/network/remote-resources/use-xo-network-collection.ts'
import { getPoolNetworkRoute } from '@/modules/network/utils/xo-network.util.ts'
import { usePifForget } from '@/modules/pif/composables/use-pif-forget.composable.ts'
import { usePifManagementReconfigureModal } from '@/modules/pif/composables/use-pif-management-reconfigure-modal.composable.ts'
import { usePifMoveManagementModal } from '@/modules/pif/composables/use-pif-move-management-modal.composable.ts'
import { type FrontXoPif, useXoPifCollection } from '@/modules/pif/remote-resources/use-xo-pif-collection.ts'
import { getPifStatus } from '@/modules/pif/utils/xo-pif.util.ts'
import VtsQueryBuilder from '@core/components/query-builder/VtsQueryBuilder.vue'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import VtsTableBody from '@core/components/table/VtsTableBody.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { usePagination } from '@core/composables/pagination.composable.ts'
import { useRouteQuery } from '@core/composables/route-query.composable.ts'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { icon } from '@core/icons'
import { useQueryBuilderSchema } from '@core/packages/query-builder/schema/use-query-builder-schema.ts'
import { useQueryBuilderFilter } from '@core/packages/query-builder/use-query-builder-filter.ts'
import { useTableSort } from '@core/packages/table'
import { usePifColumns } from '@core/tables/column-sets/pif-columns.ts'
import { renderBodyCell } from '@core/tables/helpers/render-body-cell.ts'
import { useBooleanSchema } from '@core/utils/query-builder/use-boolean-schema.ts'
import { useNumberSchema } from '@core/utils/query-builder/use-number-schema.ts'
import { useStringSchema } from '@core/utils/query-builder/use-string-schema.ts'
import { getStatusSortValue } from '@core/utils/status-sort-value.util.ts'
import { IP_CONFIGURATION_MODE } from '@vates/types'
import { logicAnd, logicNot, logicOr } from '@vueuse/math'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const { pifs: rawPifs } = defineProps<{
  pifs: FrontXoPif[]
}>()

defineSlots<{
  'title-actions'(): any
}>()

const { arePifsReady, hasPifFetchError } = useXoPifCollection()
const { getNetworkById, areNetworksReady, hasNetworkFetchError } = useXoNetworkCollection()

const isReady = logicAnd(arePifsReady, areNetworksReady)

const hasError = logicOr(hasPifFetchError, hasNetworkFetchError)

const { t } = useI18n()

const selectedPifId = useRouteQuery('id')

const { items: filteredPifs, searchBindings } = useQueryBuilderFilter('pifs', () => rawPifs)

const schema = useQueryBuilderSchema<FrontXoPif>({
  '': useStringSchema(t('any-property')),
  device: useStringSchema(t('device')),
  attached: useBooleanSchema(t('status'), {
    true: t('connected'),
    false: t('disconnected'),
  }),
  vlan: useNumberSchema(t('vlan')),
  ip: useStringSchema(t('ip-address')),
  mac: useStringSchema(t('mac-address')),
  mode: useStringSchema(t('ip-mode'), {
    [IP_CONFIGURATION_MODE.STATIC]: t('static'),
    [IP_CONFIGURATION_MODE.DHCP]: t('dhcp'),
    [IP_CONFIGURATION_MODE.NONE]: t('none'),
  }),
})

const state = useTableState({
  busy: logicNot(isReady),
  error: hasError,
  empty: () =>
    rawPifs.length === 0 ? t('no-pif-detected') : filteredPifs.value.length === 0 ? { type: 'no-result' } : false,
})

const getVlanData = (vlan: number) => (vlan !== -1 ? vlan : t('none'))

const getIpAddresses = (pif: FrontXoPif) => [pif.ip, ...pif.ipv6].filter(ip => ip)

const getIpConfigurationMode = (ipMode: IP_CONFIGURATION_MODE) => {
  switch (ipMode) {
    case 'Static':
      return t('static')
    case 'DHCP':
      return t('dhcp')
    default:
      return t('none')
  }
}

const getNetwork = (pif: FrontXoPif) => getNetworkById(pif.$network)

function getManagementIcon(pif: FrontXoPif) {
  if (!pif.management) {
    return undefined
  }

  return {
    icon: icon('status:primary-circle'),
    tooltip: t('management'),
  }
}

const pifSort = useTableSort({
  sortBy: {
    network: (pif: FrontXoPif) => getNetwork(pif)?.name_label,
    device: (pif: FrontXoPif) => pif.device,
    status: (pif: FrontXoPif) => getStatusSortValue(getPifStatus(pif)),
    vlan: (pif: FrontXoPif) => pif.vlan,
    ip: (pif: FrontXoPif) => getIpAddresses(pif)[0],
    mac: (pif: FrontXoPif) => pif.mac,
    mode: (pif: FrontXoPif) => getIpConfigurationMode(pif.mode),
  },
  defaultSort: { columnId: 'network', direction: 'asc' },
  queryParam: 'pifs.sort',
})

const { pageRecords: paginatedPifs, paginationBindings } = usePagination('pifs', filteredPifs, { sort: pifSort })

const { HeadCells, BodyCells } = usePifColumns({
  exclude: ['selectItem'],
  body: (pif: FrontXoPif) => {
    const status = computed(() => getPifStatus(pif))
    const vlan = computed(() => getVlanData(pif.vlan))
    const ip = computed(() => getIpAddresses(pif))
    const mode = computed(() => getIpConfigurationMode(pif.mode))
    const rightIcon = computed(() => getManagementIcon(pif))

    const network = computed(() => getNetwork(pif))

    const poolNetworkRoute = computed(() =>
      network.value ? getPoolNetworkRoute(network.value.$pool, network.value.id) : undefined
    )

    const {
      openModal: openManagementReconfigureModal,
      canRun: canReconfigureManagement,
      isRunning: isReconfiguringManagement,
      errorMessage: reconfigureManagementErrorMessage,
      isRestricted: isReconfigureManagementRestricted,
    } = usePifManagementReconfigureModal(() => pif)

    const {
      openModal: openMoveManagementModal,
      canRun: canMoveManagement,
      isRunning: isMovingManagement,
      errorMessage: moveManagementErrorMessage,
      isRestricted: isMoveManagementRestricted,
    } = usePifMoveManagementModal(() => pif)

    const { forgetPifs, canForgetPifs, isForgettingPifs, forgetPifsErrorMessage, isForgetPifsRestricted } =
      usePifForget(() => [pif])

    return {
      network: r =>
        network.value
          ? r({
              label: network.value.name_label,
              to: poolNetworkRoute.value,
              icon: 'object:network',
            })
          : renderBodyCell(),
      device: r => r(pif.device, { rightIcon: rightIcon.value }),
      status: r => r(status.value),
      vlan: r => r(vlan.value),
      ip: r => r(ip.value),
      mac: r => r(pif.mac),
      mode: r => r(mode.value),
      actions: r =>
        r({
          onClick: () => (selectedPifId.value = pif.id),
          actions: [
            {
              label: t('action:set-pif-management'),
              hint: reconfigureManagementErrorMessage.value,
              icon: canReconfigureManagement.value ? 'status:primary-circle' : 'status:primary-circle-disabled',
              onClick: () => openManagementReconfigureModal(),
              disabled: !canReconfigureManagement.value,
              restricted: isReconfigureManagementRestricted.value,
              busy: isReconfiguringManagement.value,
            },
            {
              label: t('action:move-pif-management'),
              hint: moveManagementErrorMessage.value,
              icon: canMoveManagement.value ? 'status:primary-circle' : 'status:primary-circle-disabled',
              onClick: () => openMoveManagementModal(),
              disabled: !canMoveManagement.value,
              restricted: isMoveManagementRestricted.value,
              busy: isMovingManagement.value,
            },
            {
              label: t('action:forget'),
              icon: 'action:forget',
              onClick: () => forgetPifs(),
              busy: isForgettingPifs.value,
              disabled: !canForgetPifs.value,
              hint: forgetPifsErrorMessage.value,
              restricted: isForgetPifsRestricted.value,
              accent: 'danger',
            },
          ],
        }),
    }
  },
  sort: pifSort,
})
</script>

<style scoped lang="postcss">
.pifs-table,
.table-actions,
.container {
  display: flex;
  flex-direction: column;
}

.pifs-table {
  gap: 2.4rem;

  .container,
  .table-actions {
    gap: 0.8rem;
  }
}
</style>
