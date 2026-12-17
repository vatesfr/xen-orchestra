import { toNumber } from '@/modules/backup-job/utils/backup-job-settings.util.ts'

describe('toNumber', () => {
  it('keeps a number', () => {
    expect(toNumber(3)).toBe(3)
    expect(toNumber(0)).toBe(0)
  })

  it('has no number for another value', () => {
    expect(toNumber('3')).toBeUndefined()
    expect(toNumber(undefined)).toBeUndefined()
    expect(toNumber(null)).toBeUndefined()
  })
})
