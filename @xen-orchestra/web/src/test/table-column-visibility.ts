import { createTestRouter } from '@/test/create-test-router.ts'
import { findTableColumn, findTableHeaders } from '@/test/find-table-cells.ts'
import { readLocalStorageJson } from '@/test/local-storage.ts'
import VtsTableProperties from '@core/components/table/VtsTableProperties.vue'
import type { VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import type { Router } from 'vue-router'

type ColumnVisibilityCase = {
  // Mounts the table with at least one row, without which it renders no header
  mountTable: (router: Router) => VueWrapper
  // Prefixes the name the hidden columns are saved under, as well as the query parameter of the sort
  tableId: string
  // The column the user hides
  column: { id: string; label: string }
  // For a table which can be sorted by that column: what the column headed `rowLabel` reads while the rows are sorted by
  // it, in ascending order, then once it is hidden. Both orders must differ
  sort?: { rowLabel: string; whileShown: string[]; onceHidden: string[] }
}

async function hideTableColumn(wrapper: VueWrapper, columnId: string) {
  wrapper.getComponent(VtsTableProperties).vm.$emit('toggle', columnId, false)
  await nextTick()
}

/**
 * Registers the tests every table letting the user choose its columns shares: it hides a column and remembers it under
 * its own id, and no longer sorts its rows by that column.
 */
export function describeColumnVisibility({ mountTable, tableId, column, sort }: ColumnVisibilityCase) {
  describe('column visibility', () => {
    it('hides a column, and remembers it', async () => {
      const wrapper = mountTable(createTestRouter())

      expect(findTableHeaders(wrapper)).toContain(column.label)

      await hideTableColumn(wrapper, column.id)

      expect(findTableHeaders(wrapper)).not.toContain(column.label)
      expect(readLocalStorageJson(`${tableId}.hidden-columns`)).toEqual([column.id])
    })

    if (sort !== undefined) {
      it('no longer sorts the rows by a hidden column', async () => {
        const router = createTestRouter()
        await router.push({ path: '/', query: { [`${tableId}.sort`]: `${column.id},asc` } })

        const wrapper = mountTable(router)

        expect(findTableColumn(wrapper, sort.rowLabel)).toEqual(sort.whileShown)

        await hideTableColumn(wrapper, column.id)

        expect(findTableColumn(wrapper, sort.rowLabel)).toEqual(sort.onceHidden)
      })
    }
  })
}
