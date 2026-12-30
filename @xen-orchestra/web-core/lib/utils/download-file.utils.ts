export function downloadFile(url: string, downloadName: string, openInNewTab: boolean = true) {
  const link = document.createElement('a')
  link.href = url
  link.download = downloadName

  if (openInNewTab) {
    link.target = '_blank'
  }

  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
}

// The browser may still be reading the blob after the click
const REVOKE_BLOB_URL_DELAY = 60_000

export function downloadBlob(blob: Blob, downloadName: string) {
  const url = URL.createObjectURL(blob)

  downloadFile(url, downloadName, false)

  setTimeout(() => URL.revokeObjectURL(url), REVOKE_BLOB_URL_DELAY)
}
