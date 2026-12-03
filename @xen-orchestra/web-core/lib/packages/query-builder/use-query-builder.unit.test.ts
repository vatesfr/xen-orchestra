import { useQueryBuilder } from '@core/packages/query-builder/use-query-builder.ts'
import { mountComposable } from '@core-test/mount-composable.ts'
import { findPropertyLabels, getFirstFilter, useSchemaWithOptionalTag } from '@core-test/query-builder.ts'
import { nextTick, ref } from 'vue'

function mountQueryBuilder(initialFilter: string) {
  return mountComposable(() => {
    const filter = ref(initialFilter)

    const { hasTag, schema } = useSchemaWithOptionalTag()

    return { filter, hasTag, ...useQueryBuilder(filter, schema) }
  }).wrapper.vm
}

describe('rootGroup', () => {
  it('offers the properties of the schema to its filters', () => {
    const queryBuilder = mountQueryBuilder('')

    expect(findPropertyLabels(queryBuilder.rootGroup)).toEqual(['Any property', 'Name'])
  })

  it('offers a property added to the schema afterwards', async () => {
    const queryBuilder = mountQueryBuilder('')

    queryBuilder.hasTag = true
    await nextTick()

    expect(findPropertyLabels(queryBuilder.rootGroup)).toEqual(['Any property', 'Name', 'Tag'])
  })

  it('keeps its filter when the schema changes', async () => {
    const queryBuilder = mountQueryBuilder('name:web')

    queryBuilder.hasTag = true
    await nextTick()

    expect(queryBuilder.rootGroup.rawFilter).toBe('name:web')
  })
})

describe('updateFilter', () => {
  it('writes the edits of the root group to the filter', () => {
    const queryBuilder = mountQueryBuilder('name:web')

    getFirstFilter(queryBuilder.rootGroup).value = 'db'
    queryBuilder.updateFilter()

    expect(queryBuilder.filter).toBe('name:db')
  })
})
