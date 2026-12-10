import { useQueryBuilderSchema } from '@core/packages/query-builder/schema/use-query-builder-schema.ts'
import type { PropertyOperator, QueryBuilderGroup } from '@core/packages/query-builder/types.ts'
import { useQueryBuilder } from '@core/packages/query-builder/use-query-builder.ts'
import { useNumberSchema } from '@core/utils/query-builder/use-number-schema.ts'
import { useStringSchema } from '@core/utils/query-builder/use-string-schema.ts'
import { mountComposable } from '@core-test/mount-composable.ts'
import { findPropertyLabels, getFirstFilter, useSchemaWithOptionalTag } from '@core-test/query-builder.ts'
import { computed, nextTick, ref } from 'vue'

function mountQueryBuilder(initialFilter: string) {
  return mountComposable(() => {
    const filter = ref(initialFilter)

    const { hasTag, schema } = useSchemaWithOptionalTag()

    return { filter, hasTag, ...useQueryBuilder(filter, schema) }
  }).wrapper.vm
}

function mountNumberQueryBuilder(initialFilter: string) {
  return mountComposable(() => {
    const filter = ref(initialFilter)

    const schema = computed(() =>
      useQueryBuilderSchema<{ name: string; vlan: number }>({
        '': useStringSchema('Any property'),
        name: useStringSchema('Name'),
        vlan: useNumberSchema('VLAN'),
      })
    )

    return { filter, ...useQueryBuilder(filter, schema) }
  }).wrapper.vm
}

function readFirstFilter(rootGroup: QueryBuilderGroup) {
  const { operator, value } = getFirstFilter(rootGroup)

  return { operator, value }
}

type NumberQueryBuilder = ReturnType<typeof mountNumberQueryBuilder>

function writeFirstFilter(queryBuilder: NumberQueryBuilder, operator: PropertyOperator, value: string) {
  const filter = getFirstFilter(queryBuilder.rootGroup)

  filter.operator = operator
  filter.value = value
  queryBuilder.updateFilter()

  return queryBuilder.filter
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

  it('reads a bare value on a number property as "is", negative numbers included', () => {
    const queryBuilder = mountNumberQueryBuilder('vlan:-1')

    expect(readFirstFilter(queryBuilder.rootGroup)).toEqual({ operator: 'is', value: '-1' })
  })

  it('reads a negated bare value on a number property as "is not"', () => {
    const queryBuilder = mountNumberQueryBuilder('!vlan:-1')

    expect(readFirstFilter(queryBuilder.rootGroup)).toEqual({ operator: 'isNot', value: '-1' })
  })

  it('reads a bare numeric value on a string property as "contains"', () => {
    const queryBuilder = mountNumberQueryBuilder('name:123')

    expect(readFirstFilter(queryBuilder.rootGroup)).toEqual({ operator: 'contains', value: '123' })
  })

  it('reads an exact regex on a string property as "is"', () => {
    const queryBuilder = mountNumberQueryBuilder('name:/^123$/')

    expect(readFirstFilter(queryBuilder.rootGroup)).toEqual({ operator: 'is', value: '123' })
  })
})

describe('updateFilter', () => {
  it('writes the edits of the root group to the filter', () => {
    const queryBuilder = mountQueryBuilder('name:web')

    getFirstFilter(queryBuilder.rootGroup).value = 'db'
    queryBuilder.updateFilter()

    expect(queryBuilder.filter).toBe('name:db')
  })

  it('writes "is" on a string property as an exact regex, even for a numeric value', () => {
    const queryBuilder = mountNumberQueryBuilder('name:web')

    expect(writeFirstFilter(queryBuilder, 'is', '123')).toBe('name:/^123$/')
  })

  it('writes "is" on a number property as a bare number, negative numbers included', () => {
    const queryBuilder = mountNumberQueryBuilder('vlan:>0')

    expect(writeFirstFilter(queryBuilder, 'is', '-1')).toBe('vlan:-1')
  })

  it('writes "is not" on a number property as a negated bare number', () => {
    const queryBuilder = mountNumberQueryBuilder('vlan:>0')

    expect(writeFirstFilter(queryBuilder, 'isNot', '-1')).toBe('!vlan:-1')
  })

  it('writes no filter for "is" on a number property without a value', () => {
    const queryBuilder = mountNumberQueryBuilder('vlan:>0')

    expect(writeFirstFilter(queryBuilder, 'is', '')).toBe('')
  })
})
