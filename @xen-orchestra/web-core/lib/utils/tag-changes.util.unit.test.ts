import { applyTagChanges, getTagChanges, hasTagChanges } from '@core/utils/tag-changes.util.ts'

describe('getTagChanges', () => {
  it('lists the tags added and the tags removed', () => {
    expect(getTagChanges(['web', 'production'], ['production', 'db'])).toEqual({ added: ['db'], removed: ['web'] })
  })

  it('ignores the order of the tags', () => {
    expect(getTagChanges(['web', 'production'], ['production', 'web'])).toEqual({ added: [], removed: [] })
  })
})

describe('hasTagChanges', () => {
  it.each([
    { added: ['db'], removed: [] },
    { added: [], removed: ['web'] },
  ])('is true with tags added or removed', changes => {
    expect(hasTagChanges(changes)).toBe(true)
  })

  it('is false with no tag added nor removed', () => {
    expect(hasTagChanges({ added: [], removed: [] })).toBe(false)
  })
})

describe('applyTagChanges', () => {
  it('removes the removed tags and adds the added ones', () => {
    expect(applyTagChanges(['web', 'production'], { added: ['db'], removed: ['web'] })).toEqual(['production', 'db'])
  })

  it('keeps the tags it is not given changes for', () => {
    expect(applyTagChanges(['web', 'backup'], { added: ['db'], removed: [] })).toEqual(['web', 'backup', 'db'])
  })

  it('does not add a tag twice', () => {
    expect(applyTagChanges(['web'], { added: ['web'], removed: [] })).toEqual(['web'])
  })
})
