import { useStatsChartBuilders } from '@core/composables/stats-charts/stats-chart-builders.composable.ts'
import type { StatsChart, StatsChartViews } from '@core/types/stats-chart.ts'
import { getMaxSample } from '@core/utils/linear-chart-series.util.ts'
import { averageLine, getStatsChartView, toNamedSamples } from '@core/utils/stats-chart.util.ts'
import type { XapiVmStats } from '@vates/types/common'
import { computed, type ComputedRef, type MaybeRefOrGetter, toValue } from 'vue'
import { useI18n } from 'vue-i18n'

const getDiskName = (key: string) => `xvd${key}`

export function useVmStatsCharts(
  stats: MaybeRefOrGetter<XapiVmStats | undefined>,
  views: MaybeRefOrGetter<StatsChartViews>
): ComputedRef<StatsChart[]> {
  const { t } = useI18n()

  const { buildCpuChart, buildRamChart, buildThroughputChart, getThroughputSamples, getUsedRamSamples } =
    useStatsChartBuilders()

  const getVifName = (key: string) => t('vif-device', { device: key })

  return computed(() => {
    const vmStats = toValue(stats)

    if (vmStats === undefined) {
      return []
    }

    const getView = (id: StatsChart['id']) => getStatsChartView(toValue(views), id)

    const { cpus, memory, memoryFree, vifs, xvds } = vmStats.stats

    const cpuSamples = toNamedSamples(cpus, key => t('vcpu-n', { n: key }))

    return [
      buildCpuChart(
        vmStats,
        getView('cpu') === 'aggregated'
          ? averageLine(t('average-of-n-vcpus', cpuSamples.length), cpuSamples)
          : cpuSamples,
        { viewLabels: { aggregated: t('average'), detailed: t('per-vcpu') } }
      ),
      buildRamChart(vmStats, getUsedRamSamples(memory, memoryFree), {
        maxValue: getMaxSample(memory),
        noDataMessage: memory && !memoryFree ? t('ram-usage-requires-guest-tools') : undefined,
      }),
      buildThroughputChart(
        'network',
        vmStats,
        getThroughputSamples(
          getView('network'),
          [
            { label: t('network-download'), samples: toNamedSamples(vifs?.rx, getVifName) },
            { label: t('network-upload'), samples: toNamedSamples(vifs?.tx, getVifName) },
          ],
          direction => t('series-total-all-interfaces', { direction })
        ),
        { viewLabels: { aggregated: t('total'), detailed: t('per-interface') } }
      ),
      buildThroughputChart(
        'disk',
        vmStats,
        getThroughputSamples(
          getView('disk'),
          [
            { label: t('read'), samples: toNamedSamples(xvds?.r, getDiskName) },
            { label: t('write'), samples: toNamedSamples(xvds?.w, getDiskName) },
          ],
          direction => t('series-total-all-disks', { direction })
        ),
        { viewLabels: { aggregated: t('total'), detailed: t('per-disk') } }
      ),
    ]
  })
}
