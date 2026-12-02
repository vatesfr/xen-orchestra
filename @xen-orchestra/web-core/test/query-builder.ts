import { useQueryBuilderSchema } from '@core/packages/query-builder/schema/use-query-builder-schema.ts'
import type { QueryBuilderSchema } from '@core/packages/query-builder/types.ts'
import { useStringSchema } from '@core/utils/query-builder/use-string-schema.ts'
import { mapValues } from 'lodash-es'
import { computed, ref } from 'vue'

// The label of each property of a query builder schema, or of each value of an operator, by its key
export function getLabels(entries: Record<string, { label: string }> | undefined) {
  return mapValues(entries, entry => entry.label)
}

// A schema of a name and a tag, the tag offered only once `hasTag` is set; called in a setup, as it translates
export function useSchemaWithOptionalTag() {
  const hasTag = ref(false)

  const { tag, ...staticSchema } = useQueryBuilderSchema<{ name: string; tag: string }>({
    '': useStringSchema('Any property'),
    name: useStringSchema('Name'),
    tag: useStringSchema('Tag'),
  })

  const schema = computed<QueryBuilderSchema>(() => (hasTag.value ? { ...staticSchema, tag } : staticSchema))

  return { hasTag, schema }
}
