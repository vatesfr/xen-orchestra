import { getImportVdiFormat, isImportableVhd } from '@/modules/vdi/utils/import-vdi-file.util.ts'
import { createVhdFile, VHD_DISK_TYPE } from '@/test/create-vhd-file.ts'
import { createFile } from '@core-test/create-file.ts'

function makeUnreadable(file: File) {
  vi.spyOn(file, 'slice').mockReturnValue({
    arrayBuffer: () => Promise.reject(new DOMException('The file can no longer be read', 'NotReadableError')),
  } as Blob)

  return file
}

describe('getImportVdiFormat', () => {
  it.each([
    ['disk.raw', 'raw'],
    ['disk.vhd', 'vhd'],
    ['DISK.VHD', 'vhd'],
  ])('returns the format of %s', (name, format) => {
    expect(getImportVdiFormat(createFile(name))).toBe(format)
  })

  it.each(['disk.qcow2', 'disk', 'disk.vhd.gz'])('returns undefined for %s', name => {
    expect(getImportVdiFormat(createFile(name))).toBeUndefined()
  })
})

describe('isImportableVhd', () => {
  it.each([
    ['dynamic', VHD_DISK_TYPE.DYNAMIC],
    ['differencing', VHD_DISK_TYPE.DIFFERENCING],
  ])('accepts a %s VHD', async (_, diskType) => {
    expect(await isImportableVhd(createVhdFile(diskType))).toBe(true)
  })

  it('rejects a VHD footer of the fixed disk type', async () => {
    expect(await isImportableVhd(createVhdFile(VHD_DISK_TYPE.FIXED))).toBe(false)
  })

  it('rejects a file without the VHD cookie at its start, as a fixed VHD or a non-VHD file', async () => {
    expect(await isImportableVhd(createVhdFile(VHD_DISK_TYPE.DYNAMIC, { withCookie: false }))).toBe(false)
  })

  it('rejects a file shorter than a VHD footer', async () => {
    expect(await isImportableVhd(createFile('disk.vhd'))).toBe(false)
  })

  it('rejects a VHD it can no longer read, as one moved since it was picked', async () => {
    expect(await isImportableVhd(makeUnreadable(createVhdFile()))).toBe(false)
  })
})
