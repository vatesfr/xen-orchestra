import { useStatsChartBuilders } from '@core/composables/stats-charts/stats-chart-builders.composable.ts'
import { useStatsChartView } from '@core/composables/stats-charts/stats-settings.composable.ts'
import type { StatsChart, StatsChartViews } from '@core/types/stats-chart.ts'
import { getMaxSample } from '@core/utils/linear-chart-series.util.ts'
import { compactStatsCharts, toNamedSamples } from '@core/utils/stats-chart.util.ts'
import type { XapiVmStats } from '@vates/types/common'
import { computed, type ComputedRef, type MaybeRefOrGetter, toValue } from 'vue'
import { useI18n } from 'vue-i18n'

const getDiskName = (key: string) => `xvd${key}`

export function useVmStatsCharts(
  stats: MaybeRefOrGetter<XapiVmStats | null | undefined>,
  views: MaybeRefOrGetter<StatsChartViews>
): ComputedRef<StatsChart[]> {
  const { t } = useI18n()

  const {
    buildRamChart,
    buildThroughputChart,
    buildCoresChart,
    buildInterfacesChart,
    getThroughputSamples,
    getUsedRamSamples,
  } = useStatsChartBuilders()

  const getVifName = (key: string) => t('vif-device', { device: key })

  const vmStats = computed(() => toValue(stats) ?? undefined)

  const cpuView = useStatsChartView(views, 'cpu')

  const networkView = useStatsChartView(views, 'network')

  const diskView = useStatsChartView(views, 'disk')

  const cpuChart = computed(() => {
    if (vmStats.value === undefined) {
      return undefined
    }

    return buildCoresChart(vmStats.value, vmStats.value.stats.cpus, cpuView.value, 'vcpu')
  })

  const ramChart = computed(() => {
    if (vmStats.value === undefined) {
      return undefined
    }

    const { memory, memoryFree } = vmStats.value.stats

    return buildRamChart(vmStats.value, getUsedRamSamples(memory, memoryFree), {
      maxValue: getMaxSample(memory),
      noDataMessage: memory && !memoryFree ? t('ram-usage-requires-guest-tools') : undefined,
    })
  })

  const networkChart = computed(() => {
    if (vmStats.value === undefined) {
      return undefined
    }

    return buildInterfacesChart(vmStats.value, vmStats.value.stats.vifs, networkView.value, getVifName)
  })

  const diskChart = computed(() => {
    if (vmStats.value === undefined) {
      return undefined
    }

    const { xvds } = vmStats.value.stats

    return buildThroughputChart(
      'disk',
      vmStats.value,
      getThroughputSamples(
        diskView.value,
        [
          { label: t('read'), samples: toNamedSamples(xvds?.r, getDiskName) },
          { label: t('write'), samples: toNamedSamples(xvds?.w, getDiskName) },
        ],
        direction => t('series-total-all-disks', { direction })
      ),
      { viewLabels: { aggregated: t('total'), detailed: t('per-disk') } }
    )
  })

  return computed(() => compactStatsCharts([cpuChart.value, ramChart.value, networkChart.value, diskChart.value]))
}
