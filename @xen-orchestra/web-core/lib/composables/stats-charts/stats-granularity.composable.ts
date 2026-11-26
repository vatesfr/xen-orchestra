import type { XapiStatsGranularity } from '@vates/types/common'
import { useI18n } from 'vue-i18n'

export const STATS_GRANULARITIES = ['seconds', 'minutes', 'hours', 'days'] as const satisfies XapiStatsGranularity[]

export function useStatsGranularityLabel() {
  const { t } = useI18n()

  // XAPI keeps 10 minutes of 5-second samples, 2 hours of 1-minute samples, 1 week of hourly and 1 year of daily samples
  return (granularity: XapiStatsGranularity): string => {
    switch (granularity) {
      case 'seconds':
        return t('last-n-minutes', 10)
      case 'minutes':
        return t('last-n-hours', 2)
      case 'hours':
        return t('last-week')
      case 'days':
        return t('last-year')
    }
  }
}
