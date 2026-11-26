import type { XapiStatsGranularity } from '@vates/types/common'
import { useI18n } from 'vue-i18n'

export const STATS_GRANULARITIES = ['seconds', 'minutes', 'hours', 'days'] as const satisfies XapiStatsGranularity[]

export function useStatsGranularityLabel() {
  const { t } = useI18n()

  const labels: Record<XapiStatsGranularity, () => string> = {
    seconds: () => t('last-n-minutes', 10),
    minutes: () => t('last-n-hours', 2),
    hours: () => t('last-week'),
    days: () => t('last-year'),
  }

  return (granularity: XapiStatsGranularity): string => labels[granularity]()
}
