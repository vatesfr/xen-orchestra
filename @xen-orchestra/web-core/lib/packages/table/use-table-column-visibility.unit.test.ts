import { useTableColumnVisibility } from '@core/packages/table/use-table-column-visibility.ts'
import { mountWithSetupResult } from '@core-test/mount-with-setup.ts'
import { nextTick } from 'vue'

const STORAGE_KEY = 'vms.hidden-columns'

function mountVmColumnVisibility({ savedColumns }: { savedColumns?: string[] } = {}) {
  if (savedColumns === undefined) {
    localStorage.removeItem(STORAGE_KEY)
  } else {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(savedColumns))
  }

  const { result } = mountWithSetupResult(() => ({
    result: useTableColumnVisibility('vms'),
    render: () => null,
  }))

  return {
    columnVisibility: result,
    readHiddenColumns: () => [...result.hiddenColumnIds.value],
  }
}

function readSavedColumns() {
  return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
}

it('hides no column when none is saved', () => {
  expect(mountVmColumnVisibility().readHiddenColumns()).toEqual([])
})

it('hides the columns saved under the id', () => {
  expect(mountVmColumnVisibility({ savedColumns: ['ram', 'tags'] }).readHiddenColumns()).toEqual(['ram', 'tags'])
})

it('saves the columns it hides and shows', async () => {
  const { columnVisibility, readHiddenColumns } = mountVmColumnVisibility({ savedColumns: ['ram'] })

  columnVisibility.setVisible('tags', false)
  columnVisibility.setVisible('ram', true)
  await nextTick()

  expect(readHiddenColumns()).toEqual(['tags'])
  expect(readSavedColumns()).toEqual(['tags'])
})
