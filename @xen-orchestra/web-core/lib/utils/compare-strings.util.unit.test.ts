import { compareStrings } from '@core/utils/compare-strings.util.ts'

describe('compareStrings', () => {
  it('orders the numbers inside the strings by their value', () => {
    expect(['VM 10', 'VM 2', 'VM 1'].sort(compareStrings)).toEqual(['VM 1', 'VM 2', 'VM 10'])
  })
})
