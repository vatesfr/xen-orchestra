export type XoaProxyResponse = {
  url?: string
}

export type XoaProxy = {
  protocol: string
  host: string
  port?: number
  username?: string
}

export type XoaProxyPayload = XoaProxy & {
  password?: string
}
