import { useStatsChartBuilders } from '@core/composables/stats-charts/stats-chart-builders.composable.ts'
import type { StatsChart, StatsChartViews } from '@core/types/stats-chart.ts'
import { getMaxSample } from '@core/utils/linear-chart-series.util.ts'
import { averageLine, getStatsChartView, toNamedSamples } from '@core/utils/stats-chart.util.ts'
import type { XapiHostStats } from '@vates/types/common'
import { computed, type ComputedRef, type MaybeRefOrGetter, toValue } from 'vue'
import { useI18n } from 'vue-i18n'

const getPifName = (key: string) => `eth${key}`

export function useHostStatsCharts(
  stats: MaybeRefOrGetter<XapiHostStats | undefined>,
  views: MaybeRefOrGetter<StatsChartViews>
): ComputedRef<StatsChart[]> {
  const { t } = useI18n()

  const {
    buildCpuChart,
    buildRamChart,
    buildThroughputChart,
    buildLoadChart,
    getThroughputSamples,
    getUsedRamSamples,
  } = useStatsChartBuilders()

  return computed(() => {
    const hostStats = toValue(stats)

    if (hostStats === undefined) {
      return []
    }

    const getView = (id: StatsChart['id']) => getStatsChartView(toValue(views), id)

    const { cpus, memory, memoryFree, pifs, load } = hostStats.stats

    const cpuSamples = toNamedSamples(cpus, key => t('cpu-n', { n: key }))

    return [
      buildCpuChart(
        hostStats,
        getView('cpu') === 'aggregated'
          ? averageLine(t('average-of-n-cpus', cpuSamples.length), cpuSamples)
          : cpuSamples,
        { viewLabels: { aggregated: t('average'), detailed: t('per-cpu') } }
      ),
      buildRamChart(hostStats, getUsedRamSamples(memory, memoryFree), { maxValue: getMaxSample(memory) }),
      buildThroughputChart(
        'network',
        hostStats,
        getThroughputSamples(
          getView('network'),
          [
            { label: t('network-download'), samples: toNamedSamples(pifs?.rx, getPifName) },
            { label: t('network-upload'), samples: toNamedSamples(pifs?.tx, getPifName) },
          ],
          direction => t('series-total-all-interfaces', { direction })
        ),
        { viewLabels: { aggregated: t('total'), detailed: t('per-interface') } }
      ),
      buildLoadChart(hostStats, load ? [{ name: t('load-average'), values: load }] : []),
    ]
  })
}
