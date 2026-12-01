/**
 * A `File` as the browser hands it from a file input or a drop, holding a few bytes.
 */
export function createFile(name = 'disk.raw') {
  return new File(['file content'], name)
}
