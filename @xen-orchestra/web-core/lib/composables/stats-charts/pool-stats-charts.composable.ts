import { useStatsChartBuilders } from '@core/composables/stats-charts/stats-chart-builders.composable.ts'
import type { NamedSamples, StatsChart, StatsChartViews } from '@core/types/stats-chart.ts'
import { compareStrings } from '@core/utils/compare-strings.util.ts'
import { keepIfEqual } from '@core/utils/keep-if-equal.util.ts'
import {
  averageSamples,
  getMaxSample,
  type SampleValues,
  type SamplesWindow,
  subtractSamples,
  sumSamples,
} from '@core/utils/linear-chart-series.util.ts'
import { averageLine, getStatsChartView, sumLine } from '@core/utils/stats-chart.util.ts'
import type { XapiHostStats } from '@vates/types/common'
import { sum } from 'lodash-es'
import { computed, type ComputedRef, type MaybeRefOrGetter, toValue } from 'vue'
import { useI18n } from 'vue-i18n'

export type PoolHostStats = { id: string; stats: XapiHostStats }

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

export function usePoolStatsCharts(
  hostsStats: MaybeRefOrGetter<PoolHostStats[]>,
  getHostName: (id: string) => string,
  views: MaybeRefOrGetter<StatsChartViews>
): ComputedRef<StatsChart[]> {
  const { t } = useI18n()

  const { buildCpuChart, buildRamChart, buildThroughputChart, buildLoadChart, getThroughputSamples } =
    useStatsChartBuilders()

  // Kept as the same object while no name changes, so that an update of the hosts doesn't recompute the charts
  const hostNames = computed<Record<string, string>>(previousNames =>
    keepIfEqual(previousNames, Object.fromEntries(toValue(hostsStats).map(({ id }) => [id, getHostName(id)])))
  )

  return computed(() => {
    const hosts = toValue(hostsStats)
      .map(host => ({ ...host, name: hostNames.value[host.id] }))
      .sort((host1, host2) => compareStrings(host1.name, host2.name) || compareStrings(host1.id, host2.id))

    if (hosts.length === 0) {
      return []
    }

    const getView = (id: StatsChart['id']) => getStatsChartView(toValue(views), id)

    const window = getCommonWindow(hosts)

    // A host whose samples stop before the window end would drop out of the last samples of a total or an
    // average, so the aggregated views only keep the hosts that cover the whole window
    const upToDateHosts = hosts.filter(({ stats }) => stats.endTimestamp >= window.endTimestamp)

    const getHosts = (id: StatsChart['id']) => (getView(id) === 'aggregated' ? upToDateHosts : hosts)

    const getCpuSamples = (): NamedSamples[] => {
      if (getView('cpu') === 'detailed') {
        return toHostSamples(hosts, window, ({ cpus }) => averageRecords(cpus))
      }

      const cpuValuesList = upToDateHosts.flatMap(({ stats }) =>
        Object.values(stats.stats.cpus ?? {}).map(values => alignToWindow(values, stats, window))
      )

      return cpuValuesList.length === 0
        ? []
        : [{ name: t('average-of-n-cpus', cpuValuesList.length), values: averageSamples(cpuValuesList) }]
    }

    const ramHosts = getHosts('ram')

    const ramSamples = toHostSamples(ramHosts, window, ({ memory, memoryFree }) =>
      memory && memoryFree ? subtractSamples(memory, memoryFree) : undefined
    )

    const totalMemories = ramHosts.map(({ stats }) => getMaxSample(stats.stats.memory))

    const isRamAggregated = getView('ram') === 'aggregated'

    const networkHosts = getHosts('network')

    const loadSamples = toHostSamples(getHosts('load'), window, ({ load }) => load)

    return [
      buildCpuChart(window, getCpuSamples(), { viewLabels: { aggregated: t('average'), detailed: t('per-host') } }),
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
