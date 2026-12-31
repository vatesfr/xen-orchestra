// The last extension of a file name, its dot included (`.gz` for `backup.tar.gz`), or `''` without one
export function getFileExtension(fileName: string): string {
  const extensionIndex = fileName.lastIndexOf('.')

  return extensionIndex === -1 ? '' : fileName.slice(extensionIndex)
}

// The file name without its last extension (`backup.tar` for `backup.tar.gz`)
export function removeFileExtension(fileName: string): string {
  return fileName.slice(0, fileName.length - getFileExtension(fileName).length)
}
