const IMPORT_VDI_URL_PROTOCOLS = ['http:', 'https:']

// The URL as the server accepts it: `http` or `https`, without credentials. `undefined` otherwise
export function parseImportVdiUrl(value: string): URL | undefined {
  if (!URL.canParse(value)) {
    return undefined
  }

  const url = new URL(value)

  const hasCredentials = url.username !== '' || url.password !== ''

  if (!IMPORT_VDI_URL_PROTOCOLS.includes(url.protocol) || hasCredentials) {
    return undefined
  }

  return url
}

// The name the server gives a VDI imported without one: the last segment of the path, `''` without one
export function getImportVdiUrlFileName(url: URL): string {
  const fileName = url.pathname.slice(url.pathname.lastIndexOf('/') + 1)

  try {
    return decodeURIComponent(fileName)
  } catch {
    return fileName
  }
}
