import { formatSize } from '@core/utils/size.util.ts'
import { formatSpeed } from '@core/utils/speed.util.ts'

export type AlarmUnit = 'ratio' | 'bytes-per-second' | 'kib' | 'mib-per-second'

const ALARM_UNITS: Record<string, AlarmUnit> = {
  cpu_usage: 'ratio',
  mem_usage: 'ratio',
  fs_usage: 'ratio',
  log_fs_usage: 'ratio',
  physical_utilisation: 'ratio',
  network_usage: 'bytes-per-second',
  disk_usage: 'bytes-per-second',
  memory_free_kib: 'kib',
  memory_internal_free: 'kib',
}

// Units of the default XAPI alarms (mail-alarm and perfmon)
export function getAlarmUnit(name: string): AlarmUnit | undefined {
  if (name.startsWith('sr_io_throughput_total_')) {
    return 'mib-per-second'
  }

  return ALARM_UNITS[name]
}

// `value` is the raw XAPI value: a ratio for ratio alarms (0.95 is 95%)
export function formatAlarmValue(
  name: string,
  value: number,
  formatPercent: (ratio: number) => string
): string | undefined {
  if (!Number.isFinite(value)) {
    return undefined
  }

  switch (getAlarmUnit(name)) {
    case 'ratio':
      return formatPercent(value)
    case 'bytes-per-second':
      return formatSpeed(value)
    case 'kib':
      return formatSize(value * 1024, 2)
    case 'mib-per-second':
      return formatSpeed(value * 1024 * 1024)
    default:
      return undefined
  }
}
