import { formatAlarmValue } from '@core/utils/alarm.util.ts'
import type { AlarmUnit } from '@vates/types'
import { useI18n } from 'vue-i18n'

export function useAlarmValueFormatter() {
  const { n } = useI18n()

  const formatters = {
    formatPercent: (ratio: number) => n(ratio, 'percent'),
    formatNumber: (value: number) => n(value),
  }

  return (unit: AlarmUnit | undefined, value: number) => formatAlarmValue(unit, value, formatters)
}
