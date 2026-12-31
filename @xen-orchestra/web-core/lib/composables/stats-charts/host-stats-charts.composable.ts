import { useStatsChartBuilders } from '@core/composables/stats-charts/stats-chart-builders.composable.ts'
import { useStatsChartView } from '@core/composables/stats-charts/stats-settings.composable.ts'
import type { StatsChart, StatsChartViews } from '@core/types/stats-chart.ts'
import { getMaxSample } from '@core/utils/linear-chart-series.util.ts'
import { compactStatsCharts } from '@core/utils/stats-chart.util.ts'
import type { XapiHostStats } from '@vates/types/common'
import { computed, type ComputedRef, type MaybeRefOrGetter, toValue } from 'vue'
import { useI18n } from 'vue-i18n'

const getPifName = (key: string) => `eth${key}`

export function useHostStatsCharts(
  stats: MaybeRefOrGetter<XapiHostStats | null | undefined>,
  views: MaybeRefOrGetter<StatsChartViews>
): ComputedRef<StatsChart[]> {
  const { t } = useI18n()

  const { buildRamChart, buildLoadChart, buildCoresChart, buildInterfacesChart, getUsedRamSamples } =
    useStatsChartBuilders()

  const hostStats = computed(() => toValue(stats) ?? undefined)

  const cpuView = useStatsChartView(views, 'cpu')

  const networkView = useStatsChartView(views, 'network')

  const cpuChart = computed(() => {
    if (hostStats.value === undefined) {
      return undefined
    }

    return buildCoresChart(hostStats.value, hostStats.value.stats.cpus, cpuView.value, 'cpu')
  })

  const ramChart = computed(() => {
    if (hostStats.value === undefined) {
      return undefined
    }

    const { memory, memoryFree } = hostStats.value.stats

    return buildRamChart(hostStats.value, getUsedRamSamples(memory, memoryFree), { maxValue: getMaxSample(memory) })
  })

  const networkChart = computed(() => {
    if (hostStats.value === undefined) {
      return undefined
    }

    return buildInterfacesChart(hostStats.value, hostStats.value.stats.pifs, networkView.value, getPifName)
  })

  const loadChart = computed(() => {
    if (hostStats.value === undefined) {
      return undefined
    }

    const { load } = hostStats.value.stats

    return buildLoadChart(hostStats.value, load ? [{ name: t('load-average'), values: load }] : [])
  })

  return computed(() => compactStatsCharts([cpuChart.value, ramChart.value, networkChart.value, loadChart.value]))
}
