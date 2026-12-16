import type { XoaProxy, XoaProxyPayload } from '@/modules/appliance/types/xoa-proxy.type.ts'

export function parseProxyUrlSafely(url: string): XoaProxy | undefined {
  let parsedUrl: URL

  try {
    parsedUrl = new URL(url)
  } catch {
    return undefined
  }

  const proxy: XoaProxy = {
    protocol: parsedUrl.protocol,
    host: parsedUrl.hostname,
  }

  if (parsedUrl.port !== '') {
    proxy.port = Number(parsedUrl.port)
  }

  if (parsedUrl.username !== '') {
    try {
      proxy.username = decodeURIComponent(parsedUrl.username)
    } catch {
      proxy.username = parsedUrl.username
    }
  }

  return proxy
}

export function buildProxyUrl(payload: XoaProxyPayload): string {
  let credentials = ''

  if (payload.username !== undefined) {
    credentials = encodeURIComponent(payload.username)

    if (payload.password !== undefined) {
      credentials += `:${encodeURIComponent(payload.password)}`
    }

    credentials += '@'
  }

  let address = payload.host

  if (payload.port !== undefined) {
    address += `:${payload.port}`
  }

  return `${payload.protocol}//${credentials}${address}`
}
