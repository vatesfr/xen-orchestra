<template>
  <div class="traffic-rules-table">
    <UiTitle>
      {{ t('traffic-rules') }}
      <template #action>
        <slot name="title-action" />
      </template>
    </UiTitle>
    <UiAlert v-if="showRulesFormatWarning" accent="warning">
      <I18nT keypath="traffic-rules:format-warning" scope="global">
        <template #check-doc>
          <UiLink :href="XO_LINKS.DOC_SDN_CONTROLLER_MIGRATION" size="small">
            {{ t('traffic-rules:format-warning:check-doc') }}
          </UiLink>
        </template>
      </I18nT>
    </UiAlert>
    <UiAlert v-if="showXapiPluginRequiredError" accent="danger">
      <I18nT keypath="traffic-rules:error-plugin" scope="global">
        <template #check-doc>
          <UiLink :href="XO_LINKS.DOC_SDN_CONTROLLER_XAPI_PLUGIN" size="small">
            {{ t('traffic-rules:error-plugin:check-doc') }}
          </UiLink>
        </template>
      </I18nT>
    </UiAlert>
    <VtsQueryBuilder v-bind="searchBindings" :schema />
    <div class="container">
      <VtsTable :pagination-bindings :state sticky="right">
        <thead>
          <tr>
            <HeadCells />
          </tr>
        </thead>
        <VtsTableBody v-slot="{ item: rule }" :items="paginatedRules" :get-item-id="rule => rule.id">
          <VtsRow :selected="selectedRuleId === rule.id">
            <BodyCells :item="rule" />
          </VtsRow>
        </VtsTableBody>
      </VtsTable>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { useXoNetworkCollection } from '@/modules/network/remote-resources/use-xo-network-collection.ts'
import { getPoolNetworkRoute } from '@/modules/network/utils/xo-network.util.ts'
import type { FrontXoPool } from '@/modules/pool/remote-resources/use-xo-pool-collection.ts'
import TrafficRuleTableActions from '@/modules/traffic-rules/components/actions/TrafficRuleTableActions.vue'
import { useDirectionLabels } from '@/modules/traffic-rules/composables/direction-labels.composable.ts'
import { useTrafficRulePolicy } from '@/modules/traffic-rules/composables/traffic-rule-policy.composable.ts'
import { useTrafficRuleTarget } from '@/modules/traffic-rules/composables/traffic-rule-target.composable.ts'
import type { EnrichedTrafficRule, RankedTrafficRule } from '@/modules/traffic-rules/types.ts'
import { getNetworkRules, getTrafficRuleProtocolLabel } from '@/modules/traffic-rules/utils/xo-traffic-rule.util.ts'
import { XO_LINKS } from '@/shared/constants.ts'
import type { InfoAccent } from '@core/components/ui/info/UiInfo.vue'
import VtsQueryBuilder from '@core/components/query-builder/VtsQueryBuilder.vue'
import VtsRow from '@core/components/table/VtsRow.vue'
import VtsTable from '@core/components/table/VtsTable.vue'
import VtsTableBody from '@core/components/table/VtsTableBody.vue'
import UiAlert from '@core/components/ui/alert/UiAlert.vue'
import UiLink from '@core/components/ui/link/UiLink.vue'
import UiTitle from '@core/components/ui/title/UiTitle.vue'
import { usePagination } from '@core/composables/pagination.composable.ts'
import { useRouteQuery } from '@core/composables/route-query.composable.ts'
import { useTableState } from '@core/composables/table-state.composable.ts'
import { useQueryBuilderSchema } from '@core/packages/query-builder/schema/use-query-builder-schema.ts'
import { useQueryBuilderFilter } from '@core/packages/query-builder/use-query-builder-filter.ts'
import { useTableSort } from '@core/packages/table'
import { useTrafficRulesColumns } from '@core/tables/column-sets/traffic-rules-columns.ts'
import { renderBodyCell } from '@core/tables/helpers/render-body-cell.ts'
import { useBooleanSchema } from '@core/utils/query-builder/use-boolean-schema.ts'
import { useNumberSchema } from '@core/utils/query-builder/use-number-schema.ts'
import { useStringSchema } from '@core/utils/query-builder/use-string-schema.ts'
import { SDN_CONTROLLER_OF_FORMAT_KEY, SDN_CONTROLLER_OF_METHOD_KEY } from '@vates/types'

import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'

const {
  rules: rawRules,
  pool,
  busy,
  error,
  showXapiPluginRequiredError,
  showPriority,
  firewallLabels = {},
} = defineProps<{
  rules: RankedTrafficRule[]
  pool?: FrontXoPool
  busy?: boolean
  error?: boolean
  showXapiPluginRequiredError?: boolean
  showPriority?: boolean
  // what the pool's firewall (VDF) does with each rule, by rule id: a column
  // shown only when some rule has one
  firewallLabels?: Record<string, { label: string; tooltip?: string; accent: InfoAccent }>
}>()

defineSlots<{
  'title-action'(): any
}>()

const { t } = useI18n()

const selectedRuleId = useRouteQuery('id')

const getTarget = useTrafficRuleTarget()

const getDirectionLabels = useDirectionLabels()

const getPolicy = useTrafficRulePolicy()

const { getNetworkById, useGetNetworkById } = useXoNetworkCollection()

const showRulesFormatWarning = computed(() => {
  const ofMethod = pool?.otherConfig[SDN_CONTROLLER_OF_METHOD_KEY]
  const ofFormat = pool?.otherConfig[SDN_CONTROLLER_OF_FORMAT_KEY]
  return ofMethod !== undefined && ofFormat !== undefined && ofMethod !== ofFormat
})

const enrichedRules = computed(() =>
  rawRules.map(rule => {
    const target = getTarget(rule)
    const [directionA, directionB] = getDirectionLabels(rule)
    const network = getNetworkById(rule.networkId)
    const networkRules = getNetworkRules(rawRules, rule.networkId)

    return {
      ...rule,
      networkLabel: network?.name_label ?? '',
      networkRuleCount: networkRules.length,
      directionA,
      directionB,
      directionLabel: `${directionA} ${directionB}`,
      objectLabel: target.suffix ? `${target.label} ${target.suffix.label}` : target.label,
    }
  })
)
const { searchBindings, items: filteredRules } = useQueryBuilderFilter('trafficRule', () => enrichedRules.value)

const schema = useQueryBuilderSchema<EnrichedTrafficRule>({
  '': useStringSchema(t('any-property')),
  networkLabel: useStringSchema(t('network')),
  rank: showPriority ? useNumberSchema(t('priority')) : undefined,
  allow: useBooleanSchema(t('policy'), {
    true: t('allow'),
    false: t('drop'),
  }),
  protocol: useStringSchema(t('protocol')),
  port: useNumberSchema(t('port')),
  directionLabel: useStringSchema(t('direction')),
  ipRange: useStringSchema(t('target')),
  objectLabel: useStringSchema(t('object')),
})

const state = useTableState({
  busy: () => busy,
  error: () => error,
  empty: () =>
    rawRules?.length === 0
      ? t('traffic-rules:no-traffic-rules-detected')
      : filteredRules.value.length === 0
        ? { type: 'no-result' }
        : false,
})

const trafficRulesSort = useTableSort({
  sortBy: {
    network: (rule: EnrichedTrafficRule) => rule.networkLabel,
    priority: (rule: EnrichedTrafficRule) => rule.rank,
    policy: (rule: EnrichedTrafficRule) => getPolicy(rule).label,
    protocol: (rule: EnrichedTrafficRule) => getTrafficRuleProtocolLabel(rule),
    directionA: (rule: EnrichedTrafficRule) => rule.directionA,
    target: (rule: EnrichedTrafficRule) => rule.ipRange,
    directionB: (rule: EnrichedTrafficRule) => rule.directionB,
    object: (rule: EnrichedTrafficRule) => rule.objectLabel,
  },
  queryParam: 'trafficRules.sort',
})

const { pageRecords: paginatedRules, paginationBindings } = usePagination('trafficRules', filteredRules, {
  sort: trafficRulesSort,
})

const { HeadCells, BodyCells, toggle } = useTrafficRulesColumns({
  exclude: showPriority ? [] : ['priority'],
  body: (rule: EnrichedTrafficRule) => {
    const network = useGetNetworkById(() => rule.networkId)

    const networkTo = computed(() =>
      network.value ? getPoolNetworkRoute(network.value.$pool, network.value.id) : undefined
    )

    return {
      network: r =>
        r({
          label: rule.networkLabel,
          icon: 'object:network',
          to: networkTo.value,
        }),
      priority: r => r(`${rule.rank}/${rule.networkRuleCount}`),
      policy: r => {
        const policy = getPolicy(rule)

        return r(policy.label, policy.accent)
      },
      protocol: r => r(getTrafficRuleProtocolLabel(rule)),
      directionA: r => r(rule.directionA),
      target: r => r(rule.ipRange),
      directionB: r => r(rule.directionB),
      object: r => r(getTarget(rule)),
      firewall: r =>
        firewallLabels[rule.id] === undefined
          ? renderBodyCell()
          : r(firewallLabels[rule.id].label, firewallLabels[rule.id].accent),
      actions: r =>
        r({
          onClick: () => (selectedRuleId.value = rule.id),
          component: TrafficRuleTableActions,
          props: { rule, rules: rawRules, showEditOrder: showPriority },
        }),
    }
  },
  sort: trafficRulesSort,
})

watch(
  () => Object.keys(firewallLabels).length > 0,
  hasLabels => toggle('firewall', hasLabels),
  { immediate: true }
)
</script>

<style lang="postcss" scoped>
.traffic-rules-table,
.container {
  display: flex;
  flex-direction: column;
}

.traffic-rules-table {
  gap: 2.4rem;

  .container {
    gap: 0.8rem;
  }
}
</style>
