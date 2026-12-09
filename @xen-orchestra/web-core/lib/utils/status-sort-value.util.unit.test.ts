import type { Status } from '@core/components/status/VtsStatus.vue'
import { getStatusSortValue } from '@core/utils/status-sort-value.util.ts'

function sortStatuses(statuses: (Status | undefined)[]) {
  return [...statuses].sort((status1, status2) => {
    const value1 = getStatusSortValue(status1)
    const value2 = getStatusSortValue(status2)

    if (Number.isNaN(value1)) {
      return Number.isNaN(value2) ? 0 : 1
    }

    return Number.isNaN(value2) ? -1 : value1 - value2
  })
}

describe('getStatusSortValue', () => {
  it.each([
    {
      statuses: ['disconnected', 'partially-connected', 'connected'],
      expected: ['connected', 'partially-connected', 'disconnected'],
    },
    {
      statuses: ['failure', 'pending', 'skipped', 'success', 'interrupted'],
      expected: ['success', 'pending', 'skipped', 'interrupted', 'failure'],
    },
    { statuses: [false, true], expected: [true, false] },
    { statuses: ['disabled', 'enabled'], expected: ['enabled', 'disabled'] },
  ] as { statuses: Status[]; expected: Status[] }[])(
    'ranks $statuses from the best to the worst',
    ({ statuses, expected }) => {
      expect(sortStatuses(statuses)).toEqual(expected)
    }
  )

  it.each([
    { status: true, rankedAs: 'enabled' },
    { status: false, rankedAs: 'disabled' },
  ] as const)('ranks $status as $rankedAs', ({ status, rankedAs }) => {
    expect(getStatusSortValue(status)).toBe(getStatusSortValue(rankedAs))
  })

  it('gives NaN without a status', () => {
    expect(getStatusSortValue(undefined)).toBeNaN()
  })
})
