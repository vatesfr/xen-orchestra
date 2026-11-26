import {
  type NamedSamples,
  type StatsChart,
  useStatsChartBuilders,
} from '@core/composables/stats-charts/stats-chart-builders.composable.ts'
import { compareStrings } from '@core/utils/compare-strings.util.ts'
import {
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

export type PoolHostStats = { name: string; stats: XapiHostStats }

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
  return hosts.flatMap(({ name, stats }) => {
    const values = getValues(stats.stats)

    return values === undefined ? [] : [{ name, values: alignToWindow(values, stats, window) }]
  })
}

function sumRecords(records: Record<string, SampleValues> | undefined): SampleValues | undefined {
  return records === undefined ? undefined : sumSamples(Object.values(records))
}

export function usePoolStatsCharts(
  hostsStats: MaybeRefOrGetter<PoolHostStats[]>,
  showTotals: MaybeRefOrGetter<boolean>
): ComputedRef<StatsChart[]> {
  const { t } = useI18n()

  const { buildCpuChart, buildRamChart, buildThroughputChart, buildLoadChart } = useStatsChartBuilders()

  return computed(() => {
    // Sorted so that each host keeps its line color from one refresh to the next
    const hosts = [...toValue(hostsStats)].sort((host1, host2) => compareStrings(host1.name, host2.name))

    if (hosts.length === 0) {
      return []
    }

    const window = getCommonWindow(hosts)

    const withTotal = toValue(showTotals)

    // With the totals, the scale covers the whole pool, otherwise the biggest host
    const scaleTo = (values: number[]) => (withTotal ? sum(values) : Math.max(0, ...values))

    // As in XO 5, the line of a host is the sum of its CPUs
    const cpuSamples = toHostSamples(hosts, window, ({ cpus }) => sumRecords(cpus))

    const cpuCounts = hosts.map(({ stats }) => Object.keys(stats.stats.cpus ?? {}).length)

    const ramSamples = toHostSamples(hosts, window, ({ memory, memoryFree }) =>
      memory && memoryFree ? subtractSamples(memory, memoryFree) : undefined
    )

    const totalMemories = hosts.map(({ stats }) => getMaxSample(stats.stats.memory))

    // As in XO 5, the network totals replace the lines of the hosts instead of being added to them
    const getPifSamples = (getValues: (stats: XapiHostStats['stats']) => SampleValues | undefined) => {
      const samples = toHostSamples(hosts, window, getValues)

      return withTotal && samples.length > 0
        ? [{ name: t('all'), values: sumSamples(samples.map(({ values }) => values)) }]
        : samples
    }

    return [
      buildCpuChart(window, cpuSamples, { withTotal, maxValue: 100 * scaleTo(cpuCounts) }),
      buildRamChart(window, ramSamples, { withTotal, maxValue: scaleTo(totalMemories) }),
      buildThroughputChart(
        'network',
        window,
        [
          { direction: 'upload', samples: getPifSamples(({ pifs }) => sumRecords(pifs?.tx)) },
          { direction: 'download', samples: getPifSamples(({ pifs }) => sumRecords(pifs?.rx)) },
        ],
        { withTotal: false }
      ),
      buildLoadChart(
        window,
        toHostSamples(hosts, window, ({ load }) => load),
        { withTotal }
      ),
    ]
  })
}
