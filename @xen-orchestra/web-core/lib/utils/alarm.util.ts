import { formatSize } from '@core/utils/size.util.ts'
import { formatSpeed } from '@core/utils/speed.util.ts'
import type { AlarmUnit } from '@vates/types'

// `value` is the raw XAPI value, in `unit`
export function formatAlarmValue(
  unit: AlarmUnit | undefined,
  value: number,
  formatPercent: (ratio: number) => string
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
      return undefined
  }
}
