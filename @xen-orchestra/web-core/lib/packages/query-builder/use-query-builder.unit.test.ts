import type { QueryBuilderGroup } from '@core/packages/query-builder/types.ts'
import { useQueryBuilder } from '@core/packages/query-builder/use-query-builder.ts'
import { mountComposable } from '@core-test/mount-composable.ts'
import { useSchemaWithOptionalTag } from '@core-test/query-builder.ts'
import { nextTick, ref } from 'vue'

function mountQueryBuilder(initialFilter: string) {
  return mountComposable(() => {
    const filter = ref(initialFilter)

    const { hasTag, schema } = useSchemaWithOptionalTag()

    return { filter, hasTag, ...useQueryBuilder(filter, schema) }
  }).wrapper.vm
}

function getFirstFilter(rootGroup: QueryBuilderGroup) {
  const [firstChild] = rootGroup.children

  if (firstChild === undefined || firstChild.isGroup) {
    throw new Error('The root group does not start with a filter')
  }

  return firstChild
}

function findPropertyLabels(rootGroup: QueryBuilderGroup) {
  return getFirstFilter(rootGroup).propertyOptions.map(option => option.label)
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

  it('takes back a group edited before a schema change, for updateFilter to apply it', async () => {
    const queryBuilder = mountQueryBuilder('name:web')
    const editedGroup = queryBuilder.rootGroup

    getFirstFilter(editedGroup).value = 'db'
    queryBuilder.hasTag = true
    await nextTick()

    queryBuilder.rootGroup = editedGroup
    queryBuilder.updateFilter()

    expect(queryBuilder.filter).toBe('name:db')
  })
})
