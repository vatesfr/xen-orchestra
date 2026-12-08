import { getImportVdiFormat, isImportableVhd } from '@/modules/vdi/utils/import-vdi-file.util.ts'
import { createVhdFile, VHD_DISK_TYPE } from '@/test/create-vhd-file.ts'
import { createFile } from '@core-test/create-file.ts'

describe('getImportVdiFormat', () => {
  it.each([
    ['disk.raw', 'raw'],
    ['disk.vhd', 'vhd'],
    ['DISK.VHD', 'vhd'],
    ['my.disk.Raw', 'raw'],
  ])('returns the format of %s', (name, format) => {
    expect(getImportVdiFormat(createFile(name))).toBe(format)
  })

  it.each(['disk.qcow2', 'disk', 'disk.vhd.gz'])('returns undefined for %s', name => {
    expect(getImportVdiFormat(createFile(name))).toBeUndefined()
  })
})

describe('isImportableVhd', () => {
  it('accepts a dynamic VHD', async () => {
    expect(await isImportableVhd(createVhdFile(VHD_DISK_TYPE.DYNAMIC))).toBe(true)
  })

  it.each([
    ['fixed', VHD_DISK_TYPE.FIXED],
    ['differencing', VHD_DISK_TYPE.DIFFERENCING],
  ])('rejects the footer of a %s VHD', async (_, diskType) => {
    expect(await isImportableVhd(createVhdFile(diskType))).toBe(false)
  })

  it('rejects a dynamic disk type without the VHD cookie', async () => {
    expect(await isImportableVhd(createVhdFile(VHD_DISK_TYPE.DYNAMIC, { withCookie: false }))).toBe(false)
  })

  it('rejects a file without a VHD footer at its start, as a fixed VHD', async () => {
    const fixedVhd = new File([new Uint8Array(1024)], 'disk.vhd')

    expect(await isImportableVhd(fixedVhd)).toBe(false)
  })

  it('rejects a file shorter than a VHD footer', async () => {
    expect(await isImportableVhd(createFile('disk.vhd'))).toBe(false)
  })

  it('rejects a VHD it can no longer read, as one moved since it was picked', async () => {
    const unreadableVhd = createVhdFile()
    vi.spyOn(unreadableVhd, 'slice').mockReturnValue({
      arrayBuffer: () => Promise.reject(new DOMException('The file can no longer be read', 'NotReadableError')),
    } as Blob)

    expect(await isImportableVhd(unreadableVhd)).toBe(false)
  })
})
