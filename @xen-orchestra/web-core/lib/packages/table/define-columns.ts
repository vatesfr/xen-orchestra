import { provideColumnSortControl } from '@core/packages/table/column-sort-control.ts'
import {
  type ColumnVisibilityControl,
  provideColumnVisibilityControl,
} from '@core/packages/table/column-visibility-control.ts'
import type { AreAllPropertiesOptional, Columns, TableColumnVisibility, TableSort } from '@core/packages/table/types.ts'
import { createTableColumnVisibility } from '@core/packages/table/use-table-column-visibility.ts'
import { objectOmit, toReactive } from '@vueuse/shared'
import { type Component, computed, defineComponent, Fragment, h, toValue, type VNode, watch } from 'vue'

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

export function defineColumns<TSetupArgs extends any[], TColumns extends Columns>(
  setup: (...args: TSetupArgs) => TColumns
) {
  function useColumns<
    THeadRenderers extends {
      [K in keyof TColumns as [] extends Parameters<TColumns[K]['renderHead']> ? K : never]?: (
        renderer: TColumns[K]['renderHead']
      ) => VNode
    } & {
      [K in keyof TColumns as [] extends Parameters<TColumns[K]['renderHead']> ? never : K]: (
        renderer: TColumns[K]['renderHead']
      ) => VNode
    },
    TBodyRenderers extends {
      [K in keyof TColumns]: (renderer: TColumns[K]['renderBody']) => VNode
    },
    THeadItem,
    TBodyItem,
    TExcludedId extends keyof TColumns = never,
  >(
    config: {
      exclude?: TExcludedId[]
      body: (item: TBodyItem) => Omit<TBodyRenderers, TExcludedId>
      sort?: TableSort<Extract<keyof TColumns, string>>
      columnVisibility?: TableColumnVisibility
    } & (AreAllPropertiesOptional<Omit<THeadRenderers, TExcludedId>> extends true
      ? { head?: (item: THeadItem) => Omit<THeadRenderers, TExcludedId> }
      : { head: (item: THeadItem) => Omit<THeadRenderers, TExcludedId> }),
    ...args: TSetupArgs
  ) {
    type $TAvailableColumns = Omit<TColumns, TExcludedId>
    type $TAvailableColumnId = keyof $TAvailableColumns

    const allColumns = setup(...args)

    const availableColumns = objectOmit(allColumns, config.exclude ?? []) as $TAvailableColumns

    const columnVisibility = config.columnVisibility ?? createTableColumnVisibility()

    const labelledColumns = computed(() =>
      Object.entries(availableColumns as Columns).flatMap(([id, column]) => {
        const label = toValue(column.label)

        return label ? [{ id, label }] : []
      })
    )

    const lockedColumnId = computed(() =>
      config.columnVisibility === undefined ? undefined : labelledColumns.value[0]?.id
    )

    watch(
      () => {
        const columnId = lockedColumnId.value

        return columnId !== undefined && columnVisibility.hiddenColumnIds.value.has(columnId) ? columnId : undefined
      },
      hiddenLockedColumnId => {
        if (hiddenLockedColumnId !== undefined) {
          columnVisibility.setVisible(hiddenLockedColumnId, true)
        }
      },
      { immediate: true, flush: 'sync' }
    )

    function isVisible(columnId: string) {
      return !columnVisibility.hiddenColumnIds.value.has(columnId)
    }

    const visibleColumnIds = computed(() => Object.keys(availableColumns).filter(isVisible) as $TAvailableColumnId[])

    const colspan = computed(() => visibleColumnIds.value.length)

    const renderSortableHeadCell = config.sort === undefined ? undefined : createSortableHeadCellRenderer(config.sort)

    function toggle(
      columnId: $TAvailableColumnId,
      visible: boolean = columnVisibility.hiddenColumnIds.value.has(columnId as string)
    ) {
      columnVisibility.setVisible(columnId as string, visible)
    }

    function createVisibilityControl(): ColumnVisibilityControl {
      const columns = computed(() =>
        labelledColumns.value.map(({ id, label }) => ({
          id,
          label,
          disabled: id === lockedColumnId.value,
          visible: isVisible(id),
        }))
      )

      return {
        columns,
        toggle: (columnId, visible) => {
          if (columns.value.some(column => column.id === columnId && !column.disabled)) {
            toggle(columnId as $TAvailableColumnId, visible)
          }
        },
        showAll: () => columns.value.forEach(column => toggle(column.id as $TAvailableColumnId, true)),
        hideAll: () =>
          columns.value.forEach(column => {
            if (!column.disabled) {
              toggle(column.id as $TAvailableColumnId, false)
            }
          }),
      }
    }

    const visibilityControl = config.columnVisibility === undefined ? undefined : createVisibilityControl()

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

        const headCellRenderers = config.head?.(props.item as THeadItem) ?? ({} as THeadRenderers)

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
        const bodyCellRenderers =
          config.body(toReactive(computed(() => props.item)) as TBodyItem) ?? ({} as TBodyRenderers)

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
