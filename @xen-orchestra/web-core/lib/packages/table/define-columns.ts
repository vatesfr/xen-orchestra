import { provideColumnSortControl } from '@core/packages/table/column-sort-control.ts'
import type { AreAllPropertiesOptional, Columns, ColumnSort, ColumnSortValue } from '@core/packages/table/types.ts'
import { useColumnSort } from '@core/packages/table/use-column-sort.ts'
import { objectOmit, toReactive } from '@vueuse/shared'
import { type Component, computed, defineComponent, Fragment, h, onMounted, ref, type Ref, type VNode } from 'vue'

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
    TSortableId extends Extract<Exclude<keyof TColumns, TExcludedId>, string> = never,
  >(
    config: {
      exclude?: TExcludedId[]
      body: (item: TBodyItem) => Omit<TBodyRenderers, TExcludedId>
      sortBy?: { [K in TSortableId]: (item: TBodyItem) => ColumnSortValue }
      defaultSort?: ColumnSort<NoInfer<TSortableId>>
      sortQueryParam?: string
    } & (AreAllPropertiesOptional<Omit<THeadRenderers, TExcludedId>> extends true
      ? { head?: (item: THeadItem) => Omit<THeadRenderers, TExcludedId> }
      : { head: (item: THeadItem) => Omit<THeadRenderers, TExcludedId> }),
    ...args: TSetupArgs
  ) {
    type $TAvailableColumns = Omit<TColumns, TExcludedId>
    type $TAvailableColumnId = keyof $TAvailableColumns

    const allColumns = setup(...args)

    const availableColumns = objectOmit(allColumns, config.exclude ?? []) as $TAvailableColumns

    const hiddenColumnIds = ref(new Set()) as Ref<Set<$TAvailableColumnId>>

    const visibleColumnIds = computed(
      () =>
        Object.keys(availableColumns).filter(
          id => !hiddenColumnIds.value.has(id as $TAvailableColumnId)
        ) as $TAvailableColumnId[]
    )

    const colspan = computed(() => visibleColumnIds.value.length)

    const { activeSort, isSortable, setSort, sortItems } = useColumnSort({
      queryParam: config.sortQueryParam,
      sortBy: config.sortBy,
      defaultSort: config.defaultSort,
      isColumnVisible: columnId => visibleColumnIds.value.includes(columnId as $TAvailableColumnId),
    })

    const SortableHeadCell = defineComponent({
      props: {
        columnId: {
          type: String,
          required: true,
        },
      },
      setup(props, { slots }) {
        const { isRendered } = provideColumnSortControl({
          direction: computed(() =>
            activeSort.value?.columnId === props.columnId ? activeSort.value.direction : undefined
          ),
          sort: direction => {
            if (isSortable(props.columnId)) {
              setSort(props.columnId, direction)
            }
          },
        })

        if (import.meta.env.DEV) {
          onMounted(() => {
            if (!isRendered()) {
              console.warn(
                `defineColumns: the head of the sortable column "${props.columnId}" doesn't render a sort control (VtsHeaderCell), so its sort can't be changed`
              )
            }
          })
        }

        return () => slots.default?.()
      },
    })

    function toggle(columnId: $TAvailableColumnId, visible: boolean = hiddenColumnIds.value.has(columnId)) {
      if (visible) {
        hiddenColumnIds.value.delete(columnId)
      } else {
        hiddenColumnIds.value.add(columnId)
      }
    }

    const HeadCells = defineComponent({
      props: {
        item: {
          type: Object as () => THeadItem,
          required: false,
        },
      },
      setup(props) {
        const headCellRenderers = config.head?.(props.item as THeadItem) ?? ({} as THeadRenderers)

        return () =>
          visibleColumnIds.value.map(columnId => {
            const { renderHead } = availableColumns[columnId]

            const headCellRenderer = headCellRenderers[columnId as keyof typeof headCellRenderers]

            const renderHeadCell = () => (headCellRenderer ? headCellRenderer(renderHead) : renderHead())

            return h(Fragment, { key: columnId }, [
              isSortable(columnId as string)
                ? h(SortableHeadCell, { columnId: columnId as string }, renderHeadCell)
                : renderHeadCell(),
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
      activeSort,
      sortItems,
    }
  }

  return useColumns
}
