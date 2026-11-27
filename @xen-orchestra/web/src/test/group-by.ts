import { computed, type Ref } from 'vue'

/**
 * Groups `items` by the key `getKey` derives from each of them, preserving their order
 * inside each group. Meant to build the `xsByY` maps the remote-resource collections
 * expose (`hostsByPool`, `pifsByHost`, `pbdsBySr`…) from a flat fixture array, so a test
 * keeps a single source of truth for its objects.
 */
export function groupBy<TItem, TKey>(items: TItem[], getKey: (item: TItem) => TKey): Map<TKey, TItem[]> {
  const groups = new Map<TKey, TItem[]>()

  for (const item of items) {
    const key = getKey(item)
    const group = groups.get(key) ?? []

    group.push(item)
    groups.set(key, group)
  }

  return groups
}

// The `xsByY` map of a mocked collection: `groupBy` of its records, or of those `filter` keeps, kept in sync with them
export function computedGroupBy<TItem, TKey>(
  items: Readonly<Ref<TItem[]>>,
  getKey: (item: TItem) => TKey,
  filter?: (item: TItem) => boolean
) {
  return computed(() => groupBy(filter === undefined ? items.value : items.value.filter(filter), getKey))
}
