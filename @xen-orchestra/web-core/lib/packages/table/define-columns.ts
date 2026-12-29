import { provideColumnSortControl } from '@core/packages/table/column-sort-control.ts'
import {
  createColumnVisibilityControl,
  provideColumnVisibilityControl,
} from '@core/packages/table/column-visibility-control.ts'
import type { AreAllPropertiesOptional, Columns, TableColumnVisibility, TableSort } from '@core/packages/table/types.ts'
import { createTableColumnVisibility } from '@core/packages/table/use-table-column-visibility.ts'
import { objectPick, toReactive } from '@vueuse/shared'
import { type Component, computed, defineComponent, Fragment, h, type VNode } from 'vue'

function createSortableHeadCellRenderer<TSortableId extends string>(sort: TableSort<TSortableId>) {
  const SortableHeadCell = defineComponent({
    props: {
      columnId: {
        type: String,
        required: true,
      },
    },
    setup(props, { slots }) {
      provideColumnSortControl({
        direction: computed(() =>
          sort.activeSort.value?.columnId === props.columnId ? sort.activeSort.value.direction : undefined
        ),
        // Only rendered for columns that passed `sort.isSortable`
        sort: direction => sort.setSort(props.columnId as TSortableId, direction),
      })

      return () => slots.default?.()
    },
  })

  return (columnId: string, renderHeadCell: () => VNode) =>
    sort.isSortable(columnId) ? h(SortableHeadCell, { columnId }, renderHeadCell) : renderHeadCell()
}

type HeadRenderers<
  TColumns extends Columns,
  TColumnId extends keyof TColumns,
  TWrittenKey extends PropertyKey = never,
> = {
  [K in TColumnId as [] extends Parameters<TColumns[K]['renderHead']> ? K : never]?: (
    renderer: TColumns[K]['renderHead']
  ) => VNode
} & {
  [K in TColumnId as [] extends Parameters<TColumns[K]['renderHead']> ? never : K]: (
    renderer: TColumns[K]['renderHead']
  ) => VNode
} & {
  [K in TWrittenKey]: K extends TColumnId ? unknown : never
}

type BodyRenderers<
  TColumns extends Columns,
  TColumnId extends keyof TColumns,
  TWrittenKey extends PropertyKey = never,
> = {
  [K in TColumnId]: (renderer: TColumns[K]['renderBody']) => VNode
} & {
  [K in TWrittenKey]: K extends TColumnId ? unknown : never
}

export function defineColumns<TSetupArgs extends any[], TColumns extends Columns>(
  setup: (...args: TSetupArgs) => TColumns
) {
  function useColumns<
    TColumnId extends keyof TColumns,
    THeadItem,
    TBodyItem,
    THeadKey extends PropertyKey,
    TBodyKey extends PropertyKey,
  >(
    config: {
      columns: TColumnId[]
      body: (item: TBodyItem) => BodyRenderers<TColumns, TColumnId, TBodyKey>
      sort?: TableSort<Extract<keyof TColumns, string>>
      columnVisibility?: TableColumnVisibility
    } & (AreAllPropertiesOptional<HeadRenderers<TColumns, TColumnId>> extends true
      ? { head?: (item: THeadItem) => HeadRenderers<TColumns, TColumnId, THeadKey> }
      : { head: (item: THeadItem) => HeadRenderers<TColumns, TColumnId, THeadKey> }),
    ...args: TSetupArgs
  ) {
    const availableColumns = objectPick(setup(...args), config.columns)

    const columnVisibility = config.columnVisibility ?? createTableColumnVisibility()

    const visibilityControl =
      config.columnVisibility === undefined
        ? undefined
        : createColumnVisibilityControl(availableColumns as Columns, config.columnVisibility)

    const visibleColumnIds = computed(
      () =>
        Object.keys(availableColumns).filter(
          columnId => !columnVisibility.hiddenColumnIds.value.has(columnId)
        ) as TColumnId[]
    )

    const colspan = computed(() => visibleColumnIds.value.length)

    const renderSortableHeadCell = config.sort === undefined ? undefined : createSortableHeadCellRenderer(config.sort)

    function toggle(
      columnId: TColumnId,
      visible: boolean = columnVisibility.hiddenColumnIds.value.has(columnId as string)
    ) {
      columnVisibility.setVisible(columnId as string, visible)
    }

    const HeadCells = defineComponent({
      props: {
        item: {
          type: Object as () => THeadItem,
          required: false,
        },
      },
      setup(props) {
        if (visibilityControl !== undefined) {
          provideColumnVisibilityControl(visibilityControl)
        }

        const headCellRenderers = config.head?.(props.item as THeadItem) ?? ({} as HeadRenderers<TColumns, TColumnId>)

        return () =>
          visibleColumnIds.value.map(columnId => {
            const { renderHead } = availableColumns[columnId]

            const headCellRenderer = headCellRenderers[columnId as keyof typeof headCellRenderers]

            const renderHeadCell = () => (headCellRenderer ? headCellRenderer(renderHead) : renderHead())

            return h(Fragment, { key: columnId }, [
              renderSortableHeadCell === undefined
                ? renderHeadCell()
                : renderSortableHeadCell(columnId as string, renderHeadCell),
            ])
          })
      },
    })

    const BodyCells = defineComponent({
      props: {
        item: {
          type: Object as () => TBodyItem,
          required: true,
        },
      },
      setup(props) {
        const bodyCellRenderers: BodyRenderers<TColumns, TColumnId> =
          config.body(toReactive(computed(() => props.item)) as TBodyItem) ?? ({} as BodyRenderers<TColumns, TColumnId>)

        return () =>
          visibleColumnIds.value.map(columnId => {
            const { renderBody } = availableColumns[columnId]

            const bodyCellRenderer = bodyCellRenderers[columnId as keyof typeof bodyCellRenderers]

            return h(Fragment, { key: columnId }, [bodyCellRenderer ? bodyCellRenderer(renderBody) : renderBody()])
          })
      },
    })

    return {
      HeadCells: HeadCells as Component<
        [THeadItem] extends [undefined]
          ? Record<string, never>
          : undefined extends THeadItem
            ? { item?: THeadItem }
            : { item: THeadItem }
      >,
      BodyCells: BodyCells as Component<{ item: TBodyItem }>,
      toggle,
      colspan,
      visibilityControl,
    }
  }

  return useColumns
}
