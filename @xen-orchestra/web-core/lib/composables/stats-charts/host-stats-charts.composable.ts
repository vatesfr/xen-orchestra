import {
  type StatsChart,
  toNamedSamples,
  useStatsChartBuilders,
} from '@core/composables/stats-charts/stats-chart-builders.composable.ts'
import { getMaxSample } from '@core/utils/linear-chart-series.util.ts'
import type { XapiHostStats } from '@vates/types/common'
import { computed, type ComputedRef, type MaybeRefOrGetter, toValue } from 'vue'
import { useI18n } from 'vue-i18n'

// XAPI names host network metrics after the PIF device (pif_eth0_rx → key `0`)
const getPifName = (key: string) => `eth${key}`

export function useHostStatsCharts(
  stats: MaybeRefOrGetter<XapiHostStats | undefined>,
  showTotals: MaybeRefOrGetter<boolean>
): ComputedRef<StatsChart[]> {
  const { t } = useI18n()

  const { buildCpuChart, buildRamChart, buildThroughputChart, buildLoadChart, getCpuSamples, getUsedRamSamples } =
    useStatsChartBuilders()

  return computed(() => {
    const hostStats = toValue(stats)

    if (hostStats === undefined) {
      return []
    }

    const withTotal = toValue(showTotals)

    const { cpus, memory, memoryFree, pifs, load } = hostStats.stats

    return [
      buildCpuChart(hostStats, getCpuSamples(cpus), { withTotal }),
      buildRamChart(hostStats, getUsedRamSamples(memory, memoryFree), { maxValue: getMaxSample(memory) }),
      buildThroughputChart(
        'network',
        hostStats,
        [
          { direction: 'upload', samples: toNamedSamples(pifs?.tx, getPifName) },
          { direction: 'download', samples: toNamedSamples(pifs?.rx, getPifName) },
        ],
        { withTotal }
      ),
      buildLoadChart(hostStats, load ? [{ name: t('load-average'), values: load }] : []),
    ]
  })
}
