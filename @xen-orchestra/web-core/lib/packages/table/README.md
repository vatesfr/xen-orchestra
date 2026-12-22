# `defineColumn`

Define the head and body renderers for a column.

The render functions can receive arguments and must return a VNode.

## Example 1 - A simple text column

```ts
const useTextColumn = defineColumn((config?: { headLabel?: string }) => ({
  renderHead: () => h('th', { class: 'table-head-cell' }, config?.headLabel),
  renderBody: (text: string) => h('td', { class: 'table-text-cell' }, text),
}))
```

## Example 2 - A "number with unit" column

```ts
const useNumberWithUnitColumn = defineColumn((config?: { headLabel?: string; defaultUnit?: string }) => ({
  renderHead: () => h('th', config?.headLabel ?? 'User'),
  renderBody: (value: number, unit?: string) =>
    h(NumberCell, {
      value,
      suffix: unit ?? config?.defaultUnit,
    }),
}))
```

# `defineColumns`

Define a set of columns.

## Example

```ts
const useUserTableColumns = defineColumns(() => ({
  fullName: useTextColumn({ headLabel: 'Full name' }),
  email: useTextColumn({ headLabel: 'Email' }),
  age: useNumberWithUnitColumn({ headLabel: 'Age', defaultUnit: 'years' }),
}))
```

# Using the columns set

When using the columns set, you could have to provide `head` and/or `body` arguments based on whether any `renderHead` and/or `renderBody` used in the columns set expect arguments.

## Example

The `body` function receives the row item (here, a `User`) and returns an object where:

- **Keys** are column names (`fullName`, `email`, `age`)
- **Values** are functions that receive the column's original renderer (`r`) and must return a VNode

You can either use the original renderer by calling `r(data)`, or ignore it and return your own VNode.

```ts
const { HeadCells, BodyCells } = useUserTableColumns({
  body: (user: User) => ({
    fullName: r => r(`${user.firstName} ${user.lastName}`),
    email: r => r(user.email),
    age: r => r(user.age < 2 ? { value: toMonths(user.age), unit: 'months' } : { value: user.age }),
  }),
})
```

```html
<template>
  <table>
    <thead>
      <tr>
        <HeadCells />
      </tr>
    </thead>
    <tbody>
      <tr v-for="user in users" :key="user.id">
        <BodyCells :item="user" />
      </tr>
    </tbody>
  </table>
</template>
```

## In a `VtsTable`

In a `VtsTable`, render the rows with `VtsTableBody` instead of a `<tbody>` with a `v-for`. Its slot renders the row of one item, and `getItemId` gives the key of each row. On a long list, such as "All" in the pagination, it only renders the rows on screen, so the page doesn't freeze.

```html
<template>
  <VtsTable :pagination-bindings>
    <thead>
      <tr>
        <HeadCells />
      </tr>
    </thead>
    <VtsTableBody v-slot="{ item: user }" :items="paginatedUsers" :get-item-id="user => user.id">
      <VtsRow>
        <BodyCells :item="user" />
      </VtsRow>
    </VtsTableBody>
  </VtsTable>
</template>
```

# Sorting

Create a sort with `useTableSort` and pass it to the columns set as `sort` to make columns sortable. Its `sortBy` object tells how:

- **Keys** are column ids. Columns without a key aren't sortable. A key that isn't a column of the set is a type error.
- **Values** are functions receiving a row item and returning the value it is sorted by in this column: a number (compared numerically) or a string (compared in the natural order of the browser locale, `vm-2` before `vm-10`). Map other values to one of them, such as a rank for statuses. A missing value (`undefined`, `null`, `NaN`, or a blank string such as an empty description) is sorted last, in both directions.

Annotate the row item type in `sortBy` (`(user: User) => ...`): `sortItems` takes and returns rows of this type.

A sortable column header opens a menu to sort ascending or descending, and shows the current direction. Only one column is sorted at a time.

The sort menu is rendered by `VtsHeaderCell` (what `renderHeadCell` from `@core/tables/helpers/render-head-cell.ts` renders), which reads the sort of its column with `useColumnSortControl`. A head that doesn't render it, such as a plain `<th>`, gets no sort menu.

`sortItems` returns a sorted copy of the rows (an unsorted copy without sort) and doesn't own them. To paginate the rows, pass the sort to `usePagination` instead: it sorts the rows before paginating them, and goes back to the first page when the sort changes.

`activeSort` is the sort applied to the rows (`{ columnId, direction }`, or `undefined`). It only changes when the sorted column or the direction changes: read it to sort the rows on the server instead of calling `sortItems`.

As the sort doesn't depend on the columns set, the rows can be sorted and paginated before the columns set is created, for instance when its head needs the selection of the current page.

```ts
const userSort = useTableSort({
  sortBy: {
    email: (user: User) => user.email,
    age: (user: User) => user.age,
  },
})

const { pageRecords: paginatedUsers } = usePagination('users', users, { sort: userSort })

const { HeadCells, BodyCells } = useUserTableColumns({
  body: (user: User) => ({
    // ...
  }),
  sort: userSort,
})
```

## Default sort

Pass `defaultSort` to sort the rows until the user chooses another sort. Its column must be in `sortBy`.

```ts
const userSort = useTableSort({
  sortBy: {
    email: (user: User) => user.email,
  },
  defaultSort: { columnId: 'email', direction: 'asc' },
})
```

## Storing the sort in the URL

Pass a `queryParam` to store the sort in this route query param, as `<columnId>,<asc|desc>` (e.g. `?users.sort=age,desc`), so it survives a reload and can be shared by link. Without `queryParam`, the sort is only kept in memory.

- The `queryParam` must be unique among the tables of a page. It can be prefixed with the `id` given to `usePagination`, which uses `<id>.idx`.
- The `defaultSort` isn't written to the URL: selecting it again removes the query param.
- A sort that can't be applied (column not in `sortBy`, malformed value) falls back to the `defaultSort` (no sort without one).

```ts
const userSort = useTableSort({
  sortBy: {
    email: (user: User) => user.email,
  },
  defaultSort: { columnId: 'email', direction: 'asc' },
  queryParam: 'users.sort',
})
```

# Column visibility

Create the columns visibility with `useTableColumnVisibility(id)` and pass it to the columns set as `columnVisibility` to let the user show and hide its columns. Like the sort, it is created before the columns set: it can be read or changed from outside (`hiddenColumnIds`, `setVisible`). Its column ids are plain strings, not typed after the columns set: the `toggle` returned by the columns set takes typed ids.

## When to add it

Add it to every table that lists objects and has an actions column: the "Properties" button is in the head of this column.

Leave it out of a table used to fill in a form, such as a selection table in a drawer or the mapping table of the V2V import.

## Adding it to a table

1. Call `useTableColumnVisibility` with the `id` given to `usePagination`. It must be unique among all the tables of the app: two tables with the same `id` share their hidden columns.
2. Pass the result to the columns set and, if the table can be sorted, to `useTableSort`.
3. Check that the first column with a `label` is the one that identifies the row, such as its name: this is the one the user can't hide. If another column must stay too, add it to `alwaysVisible`.
4. [Test it](#testing-the-column-visibility).

```ts
const userColumnVisibility = useTableColumnVisibility('users')

const userSort = useTableSort({
  sortBy: {
    email: (user: User) => user.email,
  },
  columnVisibility: userColumnVisibility,
})

const { HeadCells, BodyCells } = useUserTableColumns({
  sort: userSort,
  columnVisibility: userColumnVisibility,
  body: (user: User) => ({
    // ...
  }),
})
```

## How it works

- Only the columns with a `label` can be hidden: a column definition sets it, usually to its `headerLabel` (`label: config?.headerLabel`). The others (checkbox, actions, buttons, inputs) always stay visible: `setVisible` and `toggle` ignore them.
- The first column with a `label` is locked: it can't be hidden, so a table never ends up without a data column. Pass `alwaysVisible` to the columns set to lock other columns too (`alwaysVisible: ['creationDate']`). The "Properties" panel doesn't list the locked columns, and `setVisible` and `toggle` ignore them.
- The hidden columns are saved in the local storage under `<id>.hidden-columns` (`users.hidden-columns` here), like the page size of `usePagination` (`<id>.per-page`). A column added to the set later is shown, since only the hidden ones are saved.
- The columns set tells the `columnVisibility` which columns can be hidden, so `hiddenColumnIds` only lists the columns actually hidden: a saved id is ignored while its column is locked, excluded or removed. Two columns sets can't share the same `columnVisibility`.
- If the table can be sorted, pass the same `columnVisibility` to `useTableSort`: while the column chosen by the user is hidden, the rows go back to the `defaultSort` (no sort without one), so they are never sorted by a column that the head doesn't show. The chosen sort applies again once its column is shown. The `defaultSort` applies even if its own column is hidden: when that column isn't the first one, lock it with `alwaysVisible`.

The "Properties" button (`VtsTableProperties`) is rendered in the head of the actions column (`useActionColumn`), by `VtsActionHeaderCell`, which reads the columns with `useColumnVisibilityControl`. It isn't rendered when the user has no column to hide. A columns set without an actions column gets no button: render `VtsTableProperties` yourself with the `visibilityControl` returned by the columns set (`undefined` without `columnVisibility`).

## Testing the column visibility

In XO 6, call `describeColumnVisibility` in the test file of the table. It checks that a column can be hidden, that the choice is saved under the `id` of the table and, with `sort`, that the rows are no longer sorted by a hidden column.

```ts
describeColumnVisibility({
  mountTable: router =>
    mount(GroupsTable, {
      props: { groups: [createGroup()] },
      global: createGlobalTestConfig({ router }),
    }),
  tableId: 'groups',
  column: { id: 'users', label: t('users') },
})
```

See [Factories](../../../../web/docs/tests/factories.md) for `describeColumnVisibility` and its `sort` option.
