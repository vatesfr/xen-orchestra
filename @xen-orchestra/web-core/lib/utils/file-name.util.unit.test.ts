import { getFileExtension, removeFileExtension } from '@core/utils/file-name.util.ts'

const FILE_NAMES = [
  { fileName: 'disk.raw', extension: '.raw', withoutExtension: 'disk' },
  { fileName: 'backup.tar.gz', extension: '.gz', withoutExtension: 'backup.tar' },
  { fileName: 'disk', extension: '', withoutExtension: 'disk' },
  { fileName: '.raw', extension: '.raw', withoutExtension: '' },
  { fileName: '', extension: '', withoutExtension: '' },
]

describe('getFileExtension', () => {
  it.each(FILE_NAMES)('reads "$extension" from "$fileName"', ({ fileName, extension }) => {
    expect(getFileExtension(fileName)).toBe(extension)
  })
})

describe('removeFileExtension', () => {
  it.each(FILE_NAMES)('turns "$fileName" into "$withoutExtension"', ({ fileName, withoutExtension }) => {
    expect(removeFileExtension(fileName)).toBe(withoutExtension)
  })
})
