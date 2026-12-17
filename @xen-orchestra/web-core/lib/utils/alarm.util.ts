import { formatSize } from '@core/utils/size.util.ts'
import { formatSpeed } from '@core/utils/speed.util.ts'
import type { AlarmUnit } from '@vates/types'

export type AlarmValueFormatters = {
  formatPercent: (ratio: number) => string
  formatNumber: (value: number) => string
}

export function formatAlarmValue(
  unit: AlarmUnit | undefined,
  value: number,
  { formatPercent, formatNumber }: AlarmValueFormatters
): string | undefined {
  if (!Number.isFinite(value)) {
    return undefined
  }

  switch (unit) {
    case 'ratio':
      return formatPercent(value)
    case 'B/s':
      return formatSpeed(value)
    case 'KiB':
      return formatSize(value * 1024, 2)
    case 'MiB/s':
      return formatSpeed(value * 1024 * 1024)
    default:
      return formatNumber(value)
  }
}
