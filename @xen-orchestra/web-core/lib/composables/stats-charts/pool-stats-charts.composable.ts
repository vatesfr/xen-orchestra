import { useStatsChartBuilders } from '@core/composables/stats-charts/stats-chart-builders.composable.ts'
import { useStatsChartView } from '@core/composables/stats-charts/stats-settings.composable.ts'
import type { SampleValues, SamplesWindow } from '@core/types/chart.ts'
import type {
  NamedSamples,
  PoolHostStats,
  StatsChart,
  StatsChartView,
  StatsChartViews,
} from '@core/types/stats-chart.ts'
import { compareStrings } from '@core/utils/compare-strings.util.ts'
import { keepIfEqual } from '@core/utils/keep-if-equal.util.ts'
import { averageSamples, getMaxSample, subtractSamples, sumSamples } from '@core/utils/linear-chart-series.util.ts'
import { averageLine, compactStatsCharts, sumLine } from '@core/utils/stats-chart.util.ts'
import type { XapiHostStats } from '@vates/types/common'
import { sum } from 'lodash-es'
import { computed, type ComputedRef, type MaybeRefOrGetter, toValue } from 'vue'
import { useI18n } from 'vue-i18n'

type NamedPoolHostStats = PoolHostStats & { name: string }

const MAX_LAG_INTERVALS = 2

function getCommonWindow(hosts: NamedPoolHostStats[]): SamplesWindow {
  const interval = hosts[0].stats.interval

  const endTimestamps = hosts.map(({ stats }) => stats.endTimestamp)

  const newestEndTimestamp = Math.max(...endTimestamps)

  return {
    endTimestamp: Math.min(
      ...endTimestamps.filter(endTimestamp => newestEndTimestamp - endTimestamp <= MAX_LAG_INTERVALS * interval)
    ),
    interval,
  }
}

function alignToWindow(values: SampleValues, hostStats: XapiHostStats, window: SamplesWindow): SampleValues {
  const offset = Math.round((hostStats.endTimestamp - window.endTimestamp) / window.interval)

  if (offset > 0) {
    return values.slice(0, -offset)
  }

  if (offset < 0) {
    return [...values.slice(-offset), ...Array.from({ length: Math.min(-offset, values.length) }, () => null)]
  }

  return values
}

function toHostSamples(
  hosts: NamedPoolHostStats[],
  window: SamplesWindow,
  getValues: (stats: XapiHostStats['stats']) => SampleValues | undefined
): NamedSamples[] {
  return hosts.flatMap(({ id, name, stats }) => {
    const values = getValues(stats.stats)

    return values === undefined ? [] : [{ name, key: id, values: alignToWindow(values, stats, window) }]
  })
}

function sumRecords(records: Record<string, SampleValues> | undefined): SampleValues | undefined {
  const valuesList = Object.values(records ?? {})

  return valuesList.length === 0 ? undefined : sumSamples(valuesList)
}

function averageRecords(records: Record<string, SampleValues> | undefined): SampleValues | undefined {
  const valuesList = Object.values(records ?? {})

  return valuesList.length === 0 ? undefined : averageSamples(valuesList)
}

export function usePoolStatsCharts<TId extends string>(
  hostsStats: MaybeRefOrGetter<PoolHostStats<TId>[]>,
  getHostName: (id: TId) => string,
  views: MaybeRefOrGetter<StatsChartViews>
): ComputedRef<StatsChart[]> {
  const { t } = useI18n()

  const { buildCpuChart, buildRamChart, buildThroughputChart, buildLoadChart, getThroughputSamples } =
    useStatsChartBuilders()

  const hostNames = computed<Record<string, string>>(previousNames =>
    keepIfEqual(previousNames, Object.fromEntries(toValue(hostsStats).map(({ id }) => [id, getHostName(id)])))
  )

  const hosts = computed(() =>
    toValue(hostsStats)
      .map(host => ({ ...host, name: hostNames.value[host.id] }))
      .sort((host1, host2) => compareStrings(host1.name, host2.name) || compareStrings(host1.id, host2.id))
  )

  const commonWindow = computed(() => (hosts.value.length === 0 ? undefined : getCommonWindow(hosts.value)))

  const upToDateHosts = computed(() => {
    const endTimestamp = commonWindow.value?.endTimestamp

    return endTimestamp === undefined ? [] : hosts.value.filter(({ stats }) => stats.endTimestamp >= endTimestamp)
  })

  const cpuView = useStatsChartView(views, 'cpu')

  const ramView = useStatsChartView(views, 'ram')

  const networkView = useStatsChartView(views, 'network')

  const loadView = useStatsChartView(views, 'load')

  const getHosts = (view: StatsChartView) => (view === 'aggregated' ? upToDateHosts.value : hosts.value)

  const cpuChart = computed(() => {
    const window = commonWindow.value

    if (window === undefined) {
      return undefined
    }

    const getCpuSamples = (): NamedSamples[] => {
      if (cpuView.value === 'detailed') {
        return toHostSamples(hosts.value, window, ({ cpus }) => averageRecords(cpus))
      }

      const cpuValuesList = upToDateHosts.value.flatMap(({ stats }) =>
        Object.values(stats.stats.cpus ?? {}).map(values => alignToWindow(values, stats, window))
      )

      return cpuValuesList.length === 0
        ? []
        : [{ name: t('average-of-n-cpus', cpuValuesList.length), values: averageSamples(cpuValuesList) }]
    }

    return buildCpuChart(window, getCpuSamples(), {
      viewLabels: { aggregated: t('average'), detailed: t('per-host') },
    })
  })

  const ramChart = computed(() => {
    const window = commonWindow.value

    if (window === undefined) {
      return undefined
    }

    const ramHosts = getHosts(ramView.value)

    const ramSamples = toHostSamples(ramHosts, window, ({ memory, memoryFree }) =>
      memory && memoryFree ? subtractSamples(memory, memoryFree) : undefined
    )

    const totalMemories = ramHosts.map(({ stats }) => getMaxSample(stats.stats.memory))

    const isRamAggregated = ramView.value === 'aggregated'

    return buildRamChart(window, isRamAggregated ? sumLine(t('used'), ramSamples) : ramSamples, {
      maxValue: isRamAggregated ? sum(totalMemories) : Math.max(0, ...totalMemories),
      viewLabels: { aggregated: t('total'), detailed: t('per-host') },
    })
  })

  const networkChart = computed(() => {
    const window = commonWindow.value

    if (window === undefined) {
      return undefined
    }

    const networkHosts = getHosts(networkView.value)

    return buildThroughputChart(
      'network',
      window,
      getThroughputSamples(
        networkView.value,
        [
          {
            label: t('network-download'),
            samples: toHostSamples(networkHosts, window, ({ pifs }) => sumRecords(pifs?.rx)),
          },
          {
            label: t('network-upload'),
            samples: toHostSamples(networkHosts, window, ({ pifs }) => sumRecords(pifs?.tx)),
          },
        ],
        direction => t('series-total-all-hosts', { direction })
      ),
      { viewLabels: { aggregated: t('total'), detailed: t('per-host') } }
    )
  })

  const loadChart = computed(() => {
    const window = commonWindow.value

    if (window === undefined) {
      return undefined
    }

    const loadSamples = toHostSamples(getHosts(loadView.value), window, ({ load }) => load)

    return buildLoadChart(
      window,
      loadView.value === 'aggregated'
        ? averageLine(t('average-of-n-hosts', loadSamples.length), loadSamples)
        : loadSamples,
      { viewLabels: { aggregated: t('average'), detailed: t('per-host') } }
    )
  })

  return computed(() => compactStatsCharts([cpuChart.value, ramChart.value, networkChart.value, loadChart.value]))
}
