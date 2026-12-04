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

# Sorting

Pass an optional `sortBy` object to make columns sortable:

- **Keys** are column ids. Columns without a key aren't sortable.
- **Values** are functions receiving a row item and returning the value it is sorted by in this column: a number (compared numerically) or a string (compared in the natural order of the browser locale, `vm-2` before `vm-10`). Map other values to one of them, such as a rank for statuses.

Annotate the row item type in `sortBy` as in `body` (`(user: User) => ...`): it is then inferred whatever the order of the properties.

A sortable column header opens a menu to sort ascending or descending, and shows the current direction. Only one column is sorted at a time. A hidden column (see `toggle`) doesn't sort the rows until it is shown again.

The sort menu is rendered by `VtsHeaderCell` (what `renderHeadCell` from `@core/tables/helpers/render-head-cell.ts` renders), which reads the sort of its column with `useColumnSortControl`. A head that doesn't render it, such as a plain `<th>`, gets no sort menu: a warning is logged in development.

`sortItems` returns a sorted copy of the rows (an unsorted copy without sort) and doesn't own them: apply it before pagination, if any.

`activeSort` is the sort applied to the rows (`{ columnId, direction }`, or `undefined`): watch it to go back to the first page, or read it to sort the rows on the server instead of calling `sortItems`.

```ts
const { HeadCells, BodyCells, sortItems, activeSort } = useUserTableColumns({
  body: (user: User) => ({
    // ...
  }),
  sortBy: {
    email: (user: User) => user.email,
    age: (user: User) => user.age,
  },
})

const sortedUsers = computed(() => sortItems(users.value))

watch(activeSort, () => goToFirstPage())
```

## Default sort

Pass `defaultSort` to sort the rows until the user chooses another sort. Its column must be sortable.

```ts
const { HeadCells, BodyCells, sortItems } = useUserTableColumns({
  body: (user: User) => ({
    // ...
  }),
  sortBy: {
    email: (user: User) => user.email,
  },
  defaultSort: { columnId: 'email', direction: 'asc' },
})
```

## Storing the sort in the URL

Pass a `sortQueryParam` to store the sort in this route query param, as `<columnId>,<asc|desc>` (e.g. `?users.sort=age,desc`), so it survives a reload and can be shared by link. Without `sortQueryParam`, the sort is only kept in memory.

- The `sortQueryParam` must be unique among the tables of a page. It can be prefixed with the `id` given to `usePagination`, which uses `<id>.idx`.
- The `defaultSort` isn't written to the URL: selecting it again removes the query param.
- A sort that can't be applied (column not sortable or hidden, malformed value) falls back to the `defaultSort` (no sort without one).

```ts
const { HeadCells, BodyCells, sortItems } = useUserTableColumns({
  body: (user: User) => ({
    // ...
  }),
  sortBy: {
    email: (user: User) => user.email,
  },
  defaultSort: { columnId: 'email', direction: 'asc' },
  sortQueryParam: 'users.sort',
})
```
