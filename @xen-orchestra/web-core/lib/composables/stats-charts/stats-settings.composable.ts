import type { StatsChartId, StatsChartView, StatsChartViews } from '@core/types/stats-chart.ts'
import { getStatsChartView } from '@core/utils/stats-chart.util.ts'
import type { XapiStatsGranularity } from '@vates/types/common'
import { computed, type ComputedRef, type MaybeRefOrGetter, ref, toValue } from 'vue'

export function useStatsSettings() {
  const granularity = ref<XapiStatsGranularity>('seconds')

  const views = ref<StatsChartViews>({})

  return { granularity, views }
}

export function useStatsChartView(
  views: MaybeRefOrGetter<StatsChartViews>,
  id: StatsChartId
): ComputedRef<StatsChartView> {
  return computed(() => getStatsChartView(toValue(views), id))
}
