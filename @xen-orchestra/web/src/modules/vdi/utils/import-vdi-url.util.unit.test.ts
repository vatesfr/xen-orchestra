import { getImportVdiUrlFileName, parseImportVdiUrl } from '@/modules/vdi/utils/import-vdi-url.util.ts'

describe('parseImportVdiUrl', () => {
  it.each([
    ['an https URL', 'https://example.com/isos/debian-13.iso'],
    ['an http URL', 'http://example.com/debian-13.iso'],
    ['a URL without file extension', 'https://example.com/download?id=42'],
    ['a private address with a port', 'http://10.1.2.3:8080/debian-13.iso'],
    ['a host name without domain', 'http://nas/isos/debian-13.iso'],
  ])('accepts %s', (_, value) => {
    expect(parseImportVdiUrl(value)?.href).toBe(value)
  })

  it.each([
    ['an empty value', ''],
    ['a value that is not a URL', 'debian-13.iso'],
    ['a URL without protocol', 'example.com/debian-13.iso'],
    ['another protocol', 'ftp://example.com/debian-13.iso'],
    ['a user name', 'https://user@example.com/debian-13.iso'],
    ['a user name and a password', 'https://user:secret@example.com/debian-13.iso'],
  ])('rejects %s', (_, value) => {
    expect(parseImportVdiUrl(value)).toBeUndefined()
  })
})

describe('getImportVdiUrlFileName', () => {
  it.each([
    ['the last segment of the path', 'https://example.com/isos/debian-13.iso', 'debian-13.iso'],
    ['that segment without the query', 'https://example.com/debian-13.iso?token=secret#top', 'debian-13.iso'],
    ['that segment decoded', 'https://example.com/debian%2013.iso', 'debian 13.iso'],
    ['that segment as is when it cannot be decoded', 'https://example.com/100%.iso', '100%.iso'],
    ['nothing for a path ending with a slash', 'https://example.com/isos/', ''],
    ['nothing without path', 'https://example.com', ''],
  ])('returns %s', (_, value, fileName) => {
    expect(getImportVdiUrlFileName(new URL(value))).toBe(fileName)
  })
})
