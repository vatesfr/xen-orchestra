import {
  type BackupArchiveFileRow,
  useBackupArchiveFilesSelection,
} from '@/modules/backup-archive/composables/use-backup-archive-files-selection.composable.ts'
import type { BackupArchiveSelectedItem } from '@/modules/backup-archive/utils/xo-backup-archive-files.util.ts'
import { ref } from 'vue'

function createRow(path: string): BackupArchiveFileRow {
  return { name: path, path, isDirectory: path.endsWith('/'), size: undefined }
}

const ETC = createRow('/etc/')
const HOME = createRow('/home/')
const HOSTS = createRow('/etc/hosts')
const PASSWD = createRow('/etc/passwd')

function select(...rows: BackupArchiveFileRow[]) {
  return ref<BackupArchiveSelectedItem[]>(rows.map(({ path, size }) => ({ path, size })))
}

function getPaths(selection: { value: BackupArchiveSelectedItem[] }) {
  return selection.value.map(item => item.path)
}

describe('getState', () => {
  it('marks a folder as partial, with the number of items selected inside', () => {
    const rows = [ETC, HOME]
    const { getState } = useBackupArchiveFilesSelection(select(HOSTS, PASSWD), rows, rows)

    expect(getState(ETC)).toEqual({ checked: false, inherited: false, partial: true, insideCount: 2 })
    expect(getState(HOME)).toEqual({ checked: false, inherited: false, partial: false, insideCount: 0 })
  })

  it('does not mix up two folders whose names start the same', () => {
    const rows = [ETC, createRow('/etc-old/')]
    const { getState } = useBackupArchiveFilesSelection(select(createRow('/etc-old/hosts')), rows, rows)

    expect(getState(ETC).partial).toBe(false)
  })

  it('checks everything inside a selected folder', () => {
    const rows = [HOSTS]
    const { getState } = useBackupArchiveFilesSelection(select(ETC), rows, rows)

    expect(getState(HOSTS)).toMatchObject({ checked: true, inherited: true })
  })
})

describe('toggle', () => {
  it('replaces the items selected inside a folder with the folder itself', () => {
    const rows = [ETC, HOME]
    const selection = select(HOSTS, HOME)
    const { getState, toggle } = useBackupArchiveFilesSelection(selection, rows, rows)

    toggle(ETC)

    expect(getPaths(selection)).toEqual([HOME.path, ETC.path])
    expect(getState(ETC)).toMatchObject({ checked: true, partial: false })
  })

  it('unselects a selected item', () => {
    const rows = [HOSTS, PASSWD]
    const selection = select(HOSTS, PASSWD)
    const { toggle } = useBackupArchiveFilesSelection(selection, rows, rows)

    toggle(HOSTS)

    expect(getPaths(selection)).toEqual([PASSWD.path])
  })

  it('does nothing on an item selected with its folder', () => {
    const rows = [HOSTS]
    const selection = select(ETC)
    const { toggle } = useBackupArchiveFilesSelection(selection, rows, rows)

    toggle(HOSTS)

    expect(getPaths(selection)).toEqual([ETC.path])
  })
})

describe('pageSelectionModel', () => {
  it.each([
    { state: 'unchecked without selection', selected: [], expected: false },
    { state: 'half-checked when a folder is partial', selected: [HOSTS], expected: undefined },
    { state: 'half-checked when some rows are checked', selected: [HOME], expected: undefined },
    { state: 'checked when every row is checked', selected: [ETC, HOME], expected: true },
  ])('is $state', ({ selected, expected }) => {
    const rows = [ETC, HOME]
    const { pageSelectionModel } = useBackupArchiveFilesSelection(select(...selected), rows, rows)

    expect(pageSelectionModel.value).toBe(expected)
  })
})
