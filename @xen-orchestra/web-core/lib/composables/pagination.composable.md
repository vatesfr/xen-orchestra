# usePagination Composable

Handles record pagination with localStorage and route persistence.

The composable uses index-based pagination instead of page numbers, enabling URL sharing across users with different "Show by" settings. The index represents the first visible record.

## Storage

- Route query: `{id}.idx` stores start index
- LocalStorage: `{id}.per-page` stores "Show by" value (default: 24)

With `ignoreRoute: true`, the start index is kept in memory instead of the route query (e.g. for a table inside an overlay, which must not change the URL).

## Sorting

With `sort` (a `useTableSort`, see the [table package](../packages/table/README.md#sorting)), the records are sorted before being paginated, and the pagination goes back to the first page when the sort changes.

## Key Points

- `showBy = -1` displays all records
- `pageRecords` returns current page's records subset
- `seek(predicate)` finds and navigates to specific record's page
- All indices auto-align to page boundaries
- `paginationBindings` contains props and events for `UiTablePagination`

## Usage

```typescript
// Basic usage
const { pageRecords, paginationBindings } = usePagination('items', items)

// Start index kept in memory
const { pageRecords, paginationBindings } = usePagination('items', items, { ignoreRoute: true })

// Sorted records
const { pageRecords, paginationBindings } = usePagination('items', items, { sort: itemSort })

// Template
<div v-for="item in pageRecords" :key="item.id">
  {{ item.name }}
</div>

<UiTablePagination v-bind="paginationBindings" size="large" />
```
