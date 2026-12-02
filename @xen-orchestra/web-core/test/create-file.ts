/**
 * A `File` as the browser hands it from a file input or a drop, holding a few bytes, of the given MIME type.
 */
export function createFile(name = 'disk.raw', type = '') {
  return new File(['file content'], name, { type })
}
