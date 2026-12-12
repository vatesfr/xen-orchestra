import {
  DAYS_BEFORE_MONTH,
  getLongTermRetentionKeep,
  type LongTermRetentionPeriod,
  toLongTermRetentionKeepSettings,
} from '@/modules/backup-job/utils/backup-job-long-term-retention.util.ts'

describe('toLongTermRetentionKeepSettings', () => {
  it.each<LongTermRetentionPeriod>(['daily', 'weekly', 'monthly', 'yearly'])(
    'has no setting when there is no backup to keep for the %s period',
    period => {
      expect(toLongTermRetentionKeepSettings(period, undefined)).toEqual({})
    }
  )

  it('starts a day on the hour to keep', () => {
    expect(toLongTermRetentionKeepSettings('daily', 7)).toEqual({ firstHourOfTheDay: 7 })
  })

  it('keeps the first hour of the day, 0', () => {
    expect(toLongTermRetentionKeepSettings('daily', 0)).toEqual({ firstHourOfTheDay: 0 })
  })

  it('starts a week on the day to keep', () => {
    expect(toLongTermRetentionKeepSettings('weekly', 1)).toEqual({ firstDayOfWeek: 1 })
  })

  it('starts a month on the day to keep, counted from 0', () => {
    expect(toLongTermRetentionKeepSettings('monthly', 1)).toEqual({ firstDayOfMonth: 0 })
    expect(toLongTermRetentionKeepSettings('monthly', 5)).toEqual({ firstDayOfMonth: 4 })
  })

  it('starts a year on the first day of the month to keep', () => {
    expect(toLongTermRetentionKeepSettings('yearly', 0)).toEqual({ firstDayOfYear: 0 })
    expect(toLongTermRetentionKeepSettings('yearly', 2)).toEqual({ firstDayOfYear: DAYS_BEFORE_MONTH[2] })
    expect(toLongTermRetentionKeepSettings('yearly', 11)).toEqual({ firstDayOfYear: DAYS_BEFORE_MONTH[11] })
  })
})

describe('getLongTermRetentionKeep', () => {
  it('keeps the hour a day starts on', () => {
    expect(getLongTermRetentionKeep('daily', { firstHourOfTheDay: 7 })).toBe(7)
    expect(getLongTermRetentionKeep('daily', { firstHourOfTheDay: 0 })).toBe(0)
  })

  it('keeps the day a week starts on', () => {
    expect(getLongTermRetentionKeep('weekly', { firstDayOfWeek: 1 })).toBe(1)
  })

  it('keeps the day a month starts on, counted from 1', () => {
    expect(getLongTermRetentionKeep('monthly', { firstDayOfMonth: 0 })).toBe(1)
    expect(getLongTermRetentionKeep('monthly', { firstDayOfMonth: 4 })).toBe(5)
  })

  it('keeps the month a year starts on', () => {
    expect(getLongTermRetentionKeep('yearly', { firstDayOfYear: 0 })).toBe(0)
    expect(getLongTermRetentionKeep('yearly', { firstDayOfYear: DAYS_BEFORE_MONTH[11] })).toBe(11)
  })

  it('has no month for a year starting in the middle of a month', () => {
    expect(getLongTermRetentionKeep('yearly', { firstDayOfYear: 10 })).toBeUndefined()
  })

  it.each<LongTermRetentionPeriod>(['daily', 'weekly', 'monthly', 'yearly'])(
    'has no backup to keep for the %s period without setting',
    period => {
      expect(getLongTermRetentionKeep(period, {})).toBeUndefined()
    }
  )

  it('has no backup to keep for a setting that is not a number', () => {
    expect(getLongTermRetentionKeep('daily', { firstHourOfTheDay: '7' })).toBeUndefined()
  })

  it.each<[LongTermRetentionPeriod, number]>([
    ['daily', 7],
    ['weekly', 3],
    ['monthly', 15],
    ['yearly', 6],
  ])('reads back what toLongTermRetentionKeepSettings wrote for the %s period', (period, keep) => {
    expect(getLongTermRetentionKeep(period, toLongTermRetentionKeepSettings(period, keep))).toBe(keep)
  })
})
