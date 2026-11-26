import {
  type StatsChart,
  toNamedSamples,
  useStatsChartBuilders,
} from '@core/composables/stats-charts/stats-chart-builders.composable.ts'
import { getMaxSample } from '@core/utils/linear-chart-series.util.ts'
import type { XapiVmStats } from '@vates/types/common'
import { computed, type ComputedRef, type MaybeRefOrGetter, toValue } from 'vue'
import { useI18n } from 'vue-i18n'

// XAPI names VM disk metrics after the device letter (vbd_xvda_read → key `a`)
const getDiskName = (key: string) => `xvd${key}`

export function useVmStatsCharts(
  stats: MaybeRefOrGetter<XapiVmStats | undefined>,
  showTotals: MaybeRefOrGetter<boolean>
): ComputedRef<StatsChart[]> {
  const { t } = useI18n()

  const { buildCpuChart, buildRamChart, buildThroughputChart, getCpuSamples, getUsedRamSamples } =
    useStatsChartBuilders()

  const getVifName = (key: string) => t('vif-device', { device: key })

  return computed(() => {
    const vmStats = toValue(stats)

    if (vmStats === undefined) {
      return []
    }

    const withTotal = toValue(showTotals)

    const { cpus, memory, memoryFree, vifs, xvds } = vmStats.stats

    return [
      buildCpuChart(vmStats, getCpuSamples(cpus), { withTotal }),
      buildRamChart(vmStats, getUsedRamSamples(memory, memoryFree), {
        maxValue: getMaxSample(memory),
        // Free memory is reported by the guest tools only
        noDataMessage: memory && !memoryFree ? t('ram-usage-requires-guest-tools') : undefined,
      }),
      buildThroughputChart(
        'network',
        vmStats,
        [
          { direction: 'upload', samples: toNamedSamples(vifs?.tx, getVifName) },
          { direction: 'download', samples: toNamedSamples(vifs?.rx, getVifName) },
        ],
        { withTotal }
      ),
      buildThroughputChart(
        'disk',
        vmStats,
        [
          { direction: 'read', samples: toNamedSamples(xvds?.r, getDiskName) },
          { direction: 'write', samples: toNamedSamples(xvds?.w, getDiskName) },
        ],
        { withTotal }
      ),
    ]
  })
}
