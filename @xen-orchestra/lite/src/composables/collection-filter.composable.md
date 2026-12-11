# useCollectionFilter composable

## Usage

```typescript
const { filters, addFilter, removeFilter, predicate } = useCollectionFilter(options)

const filteredCollection = computed(() => myCollection.filter(predicate))
addFilter('name:/^Foo/')
addFilter('count:>3')
```

## Options

### `queryStringParam`

This option allows to activate the URL Query String support.

```typescript
const { addFilter } = useCollectionFilter({ queryStringParam: 'filter' })
addFilter('name:/^foo/i') // Will update the URL with ?filter=name:/^foo/i
```

### Initial filters

This option allows to set some initial filters.

```typescript
const {
  /* ... */
} = useCollectionFilter({ initialFilters: ['!name_label:foobar'] })
```

When using the `initialFilters` option with the `queryStringParam` option,
`initialFilters` will only be applied if no query string parameter is defined in the URL.
