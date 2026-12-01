export type LongTermRetentionPeriod = 'daily' | 'weekly' | 'monthly' | 'yearly'

export const LONG_TERM_RETENTION_FIELDS = [
  { period: 'daily', retention: 'ltrDailyRetention', keep: 'ltrDailyKeep' },
  { period: 'weekly', retention: 'ltrWeeklyRetention', keep: 'ltrWeeklyKeep' },
  { period: 'monthly', retention: 'ltrMonthlyRetention', keep: 'ltrMonthlyKeep' },
  { period: 'yearly', retention: 'ltrYearlyRetention', keep: 'ltrYearlyKeep' },
] as const satisfies readonly { period: LongTermRetentionPeriod; retention: string; keep: string }[]

export const DAYS_BEFORE_MONTH = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334]

const KEEP_SETTINGS: Record<LongTermRetentionPeriod, (keep: number) => Record<string, unknown>> = {
  daily: hour => ({ firstHourOfTheDay: hour }),
  weekly: weekDay => ({ firstDayOfWeek: weekDay }),
  monthly: monthDay => ({ firstDayOfMonth: monthDay - 1 }),
  yearly: month => ({ firstDayOfYear: DAYS_BEFORE_MONTH[month] }),
}

export function toLongTermRetentionKeepSettings(
  period: LongTermRetentionPeriod,
  keep: number | undefined
): Record<string, unknown> {
  return keep === undefined ? {} : KEEP_SETTINGS[period](keep)
}

const KEEP_FROM_SETTINGS: Record<LongTermRetentionPeriod, { key: string; toKeep: (value: number) => number | undefined }> =
  {
    daily: { key: 'firstHourOfTheDay', toKeep: hour => hour },
    weekly: { key: 'firstDayOfWeek', toKeep: weekDay => weekDay },
    monthly: { key: 'firstDayOfMonth', toKeep: firstDayOfMonth => firstDayOfMonth + 1 },
    yearly: {
      key: 'firstDayOfYear',
      toKeep: firstDayOfYear => {
        const month = DAYS_BEFORE_MONTH.indexOf(firstDayOfYear)

        return month === -1 ? undefined : month
      },
    },
  }

export function getLongTermRetentionKeep(
  period: LongTermRetentionPeriod,
  settings: Record<string, unknown>
): number | undefined {
  const { key, toKeep } = KEEP_FROM_SETTINGS[period]
  const value = settings[key]

  return typeof value === 'number' ? toKeep(value) : undefined
}
