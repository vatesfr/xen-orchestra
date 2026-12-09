import { getNonEmptyTags } from '@core/utils/non-empty-tags.util.ts'

describe('getNonEmptyTags', () => {
  it('drops empty and whitespace-only tags', () => {
    expect(getNonEmptyTags(['alpha', '', '  ', 'beta'])).toEqual(['alpha', 'beta'])
  })

  it('keeps the tags order', () => {
    expect(getNonEmptyTags(['zeta', 'alpha'])).toEqual(['zeta', 'alpha'])
  })
})
