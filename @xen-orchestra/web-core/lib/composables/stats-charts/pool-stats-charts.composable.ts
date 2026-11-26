import {
  averageLine,
  getStatsChartView,
  type NamedSamples,
  type StatsChart,
  type StatsChartViews,
  sumLine,
  useStatsChartBuilders,
} from '@core/composables/stats-charts/stats-chart-builders.composable.ts'
import { compareStrings } from '@core/utils/compare-strings.util.ts'
import {
  averageSamples,
  getMaxSample,
  type SampleValues,
  type SamplesWindow,
  subtractSamples,
  sumSamples,
} from '@core/utils/linear-chart-series.util.ts'
import type { XapiHostStats } from '@vates/types/common'
import { sum } from 'lodash-es'
import { computed, type ComputedRef, type MaybeRefOrGetter, toValue } from 'vue'
import { useI18n } from 'vue-i18n'

export type PoolHostStats = { id: string; name: string; stats: XapiHostStats }

// A host whose last sample is older than this is lagging (stopped polling, clock behind…) and doesn't shrink the window
const MAX_LAG_INTERVALS = 2

// Hosts are not polled at the same instant: the window ends with the oldest last sample of the up-to-date hosts, so that
// they all have a sample at each point and the totals don't drop at the end
function getCommonWindow(hosts: PoolHostStats[]): SamplesWindow {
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

// Shifts the samples of a host onto the window, keeping their count: samples past its end are dropped, and a lagging
// host gets `null` samples where it has none yet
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
  hosts: PoolHostStats[],
  window: SamplesWindow,
  getValues: (stats: XapiHostStats['stats']) => SampleValues | undefined
): NamedSamples[] {
  return hosts.flatMap(({ id, name, stats }) => {
    const values = getValues(stats.stats)

    return values === undefined ? [] : [{ name, key: id, values: alignToWindow(values, stats, window) }]
  })
}

// A host without any record (e.g. no network interface) has no line, rather than an empty one
function sumRecords(records: Record<string, SampleValues> | undefined): SampleValues | undefined {
  const valuesList = Object.values(records ?? {})

  return valuesList.length === 0 ? undefined : sumSamples(valuesList)
}

function averageRecords(records: Record<string, SampleValues> | undefined): SampleValues | undefined {
  const valuesList = Object.values(records ?? {})

  return valuesList.length === 0 ? undefined : averageSamples(valuesList)
}

export function usePoolStatsCharts(
  hostsStats: MaybeRefOrGetter<PoolHostStats[]>,
  views: MaybeRefOrGetter<StatsChartViews>
): ComputedRef<StatsChart[]> {
  const { t } = useI18n()

  const { buildCpuChart, buildRamChart, buildThroughputChart, buildLoadChart, getThroughputSamples } =
    useStatsChartBuilders()

  return computed(() => {
    // Sorted so that each host keeps its line style from one refresh to the next
    const hosts = [...toValue(hostsStats)].sort(
      (host1, host2) => compareStrings(host1.name, host2.name) || compareStrings(host1.id, host2.id)
    )

    if (hosts.length === 0) {
      return []
    }

    const getView = (id: StatsChart['id']) => getStatsChartView(toValue(views), id)

    const window = getCommonWindow(hosts)

    // Aggregated, the pool average weighs each CPU the same, so that a host with more CPUs counts more
    const getCpuSamples = (): NamedSamples[] => {
      if (getView('cpu') === 'detailed') {
        return toHostSamples(hosts, window, ({ cpus }) => averageRecords(cpus))
      }

      const cpuValuesList = hosts.flatMap(({ stats }) =>
        Object.values(stats.stats.cpus ?? {}).map(values => alignToWindow(values, stats, window))
      )

      return cpuValuesList.length === 0
        ? []
        : [{ name: t('average-of-n-cpus', cpuValuesList.length), values: averageSamples(cpuValuesList) }]
    }

    const ramSamples = toHostSamples(hosts, window, ({ memory, memoryFree }) =>
      memory && memoryFree ? subtractSamples(memory, memoryFree) : undefined
    )

    const totalMemories = hosts.map(({ stats }) => getMaxSample(stats.stats.memory))

    const isRamAggregated = getView('ram') === 'aggregated'

    const loadSamples = toHostSamples(hosts, window, ({ load }) => load)

    return [
      buildCpuChart(window, getCpuSamples(), { viewLabels: { aggregated: t('average'), detailed: t('per-host') } }),
      // Aggregated, the scale covers the whole pool, otherwise the biggest host
      buildRamChart(window, isRamAggregated ? sumLine(t('used'), ramSamples) : ramSamples, {
        maxValue: isRamAggregated ? sum(totalMemories) : Math.max(0, ...totalMemories),
        viewLabels: { aggregated: t('total'), detailed: t('per-host') },
      }),
      buildThroughputChart(
        'network',
        window,
        getThroughputSamples(
          getView('network'),
          [
            { label: t('download'), samples: toHostSamples(hosts, window, ({ pifs }) => sumRecords(pifs?.rx)) },
            { label: t('upload'), samples: toHostSamples(hosts, window, ({ pifs }) => sumRecords(pifs?.tx)) },
          ],
          t('all-hosts')
        ),
        { viewLabels: { aggregated: t('total'), detailed: t('per-host') } }
      ),
      buildLoadChart(
        window,
        getView('load') === 'aggregated'
          ? averageLine(t('average-of-n-hosts', loadSamples.length), loadSamples)
          : loadSamples,
        { viewLabels: { aggregated: t('average'), detailed: t('per-host') } }
      ),
    ]
  })
}
