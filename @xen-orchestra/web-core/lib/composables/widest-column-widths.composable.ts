import { keepIfEqual } from '@core/utils/keep-if-equal.util.ts'
import { toComputed } from '@core/utils/to-computed.util.ts'
import { useMutationObserver, useResizeObserver } from '@vueuse/core'
import { type MaybeRefOrGetter, nextTick, shallowRef, watch } from 'vue'

function isFlexibleCell(cell: Element) {
  return cell.matches('.ui-table-cell.flexible')
}

function getColumnWidth(cell: Element | undefined) {
  return cell?.getBoundingClientRect().width ?? 0
}

export function useWidestColumnWidths(
  rawBody: MaybeRefOrGetter<HTMLElement | null | undefined>,
  rawSizerRow: MaybeRefOrGetter<HTMLTableRowElement | null | undefined>,
  getItemRows: () => Element[],
  rawAvailableWidth: MaybeRefOrGetter<number>
) {
  const body = toComputed(rawBody)

  const sizerRow = toComputed(rawSizerRow)

  const availableWidth = toComputed(rawAvailableWidth)

  const flexibleColumns = shallowRef<boolean[]>([])

  const columnWidths = shallowRef<number[]>([])

  function setColumnWidths(newColumnWidths: number[]) {
    columnWidths.value = keepIfEqual(columnWidths.value, newColumnWidths)
  }

  function findFlexibleColumns() {
    const cells = body.value ? Array.from(getItemRows()[0]?.children ?? []) : []

    flexibleColumns.value = keepIfEqual(
      flexibleColumns.value,
      cells.some(isFlexibleCell) ? cells.map(isFlexibleCell) : []
    )
  }

  function forgetColumnWidths() {
    setColumnWidths(flexibleColumns.value.map(() => 0))
  }

  function keepWidestColumnWidths() {
    setColumnWidths(
      flexibleColumns.value.map((isFlexible, index) => {
        const columnWidth = getColumnWidth(sizerRow.value?.cells[index])

        return isFlexible ? columnWidth : Math.max(columnWidth, columnWidths.value[index] ?? 0)
      })
    )
  }

  watch(body, findFlexibleColumns, { flush: 'post' })

  useMutationObserver(body, findFlexibleColumns, { childList: true, subtree: true })

  watch(flexibleColumns, forgetColumnWidths)

  watch(availableWidth, async (width, previousWidth) => {
    if (width >= previousWidth) {
      return
    }

    forgetColumnWidths()

    await nextTick()

    keepWidestColumnWidths()
  })

  useResizeObserver(() => flexibleColumns.value.map((_, index) => sizerRow.value?.cells[index]), keepWidestColumnWidths)

  return { columnWidths, flexibleColumns }
}
