import VmBackupArchiveRestoreFilesTable from '@/modules/backup-archive/components/form/files/VmBackupArchiveRestoreFilesTable.vue'
import type { BackupArchiveFileRow } from '@/modules/backup-archive/composables/use-backup-archive-files-selection.composable.ts'
import { findTableColumnCells } from '@/test/find-table-cells.ts'
import { createGlobalTestConfig } from '@/test/global-test-config.ts'
import { t } from '@/test/i18n.ts'
import UiCheckbox from '@core/components/ui/checkbox/UiCheckbox.vue'
import { mount } from '@vue/test-utils'

function createRow(path: string): BackupArchiveFileRow {
  return { name: path, path, isDirectory: path.endsWith('/'), size: undefined }
}

function mountTable(rowPaths: string[], selectedPaths: string[]) {
  return mount(VmBackupArchiveRestoreFilesTable, {
    props: {
      rows: rowPaths.map(createRow),
      busy: false,
      error: false,
      modelValue: selectedPaths.map(path => ({ path, size: undefined })),
    },
    global: createGlobalTestConfig(),
  })
}

function findRowCheckboxes(wrapper: ReturnType<typeof mountTable>) {
  return findTableColumnCells(wrapper, '').map(cell => cell.getComponent(UiCheckbox))
}

describe('VmBackupArchiveRestoreFilesTable', () => {
  it('half-checks a folder with a file selected inside, and tells how many', () => {
    const wrapper = mountTable(['/etc/', '/home/', '/var/'], ['/etc/hosts', '/home/'])

    expect(findRowCheckboxes(wrapper).map(checkbox => checkbox.props('modelValue'))).toEqual([undefined, true, false])
    expect(findTableColumnCells(wrapper, t('name'))[0].text()).toContain(t('n-selected-inside', { n: 1 }))
  })

  it('checks and disables the files selected with their folder', () => {
    const [checkbox] = findRowCheckboxes(mountTable(['/etc/hosts'], ['/etc/']))

    expect(checkbox.props()).toMatchObject({ modelValue: true, disabled: true })
  })
})
