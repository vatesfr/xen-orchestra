import { compareFirstStrings, compareStrings } from '@core/utils/compare-strings.util.ts'

describe('compareStrings', () => {
  it('orders the numbers inside the strings by their value', () => {
    expect(['VM 10', 'VM 2', 'VM 1'].sort(compareStrings)).toEqual(['VM 1', 'VM 2', 'VM 10'])
  })
})

describe('compareFirstStrings', () => {
  it('orders the lists by their first string', () => {
    const lists = [['Mirror', 'Delta'], ['Full'], ['Delta', 'Mirror']]

    expect(lists.sort(compareFirstStrings)).toEqual([['Delta', 'Mirror'], ['Full'], ['Mirror', 'Delta']])
  })

  it('orders an empty list first', () => {
    expect([['Full'], []].sort(compareFirstStrings)).toEqual([[], ['Full']])
  })
})
