import { sortByNameDescription } from '@core/utils/sort-by-name-description.util.ts'

describe('sortByNameDescription', () => {
  it('orders the objects by their description', () => {
    const objects = [
      { name_label: 'A', name_description: 'Storage 10' },
      { name_label: 'B', name_description: 'Storage 2' },
      { name_label: 'C', name_description: '' },
    ]

    expect(objects.sort(sortByNameDescription).map(({ name_label }) => name_label)).toEqual(['C', 'B', 'A'])
  })
})
