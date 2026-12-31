import { createMapper } from '@core/packages/mapper'
import type { XapiStatsGranularity } from '@vates/types/common'
import { useI18n } from 'vue-i18n'

export function useStatsGranularityLabel() {
  const { t } = useI18n()

  const getGranularityLabel = createMapper<XapiStatsGranularity, string>(
    () => ({
      seconds: t('last-n-minutes', 10),
      minutes: t('last-n-hours', 2),
      hours: t('last-week'),
      days: t('last-year'),
    }),
    'seconds'
  )

  return { getGranularityLabel }
}
