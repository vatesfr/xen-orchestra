import { createGunzip, gunzip } from 'node:zlib'
import { pipeline } from 'node:stream'
import { promisify } from 'node:util'
import { text } from 'node:stream/consumers'

const noop = Function.prototype
const pGunzip = promisify(gunzip)

// request header asking XAPI for a compressed response, ignored by hosts that do not support it
export const ACCEPT_GZIP = { 'accept-encoding': 'gzip' }

// only gzip is asked for: any other coding is an error rather than garbage handed to the parser
function isGzipped(response) {
  const encoding = response.headers['content-encoding']
  if (encoding === undefined) {
    return false
  }
  if (encoding === 'gzip') {
    return true
  }
  response.body.on('error', noop)
  response.body.destroy()
  throw new Error(`unsupported content-encoding: ${encoding}`)
}

// whole body as text, for RPC responses
export async function readText(response) {
  return isGzipped(response) ? (await pGunzip(await response.body.arrayBuffer())).toString() : response.body.text()
}

// replaces the body of a gzipped response by its decoded stream, keeping the `text()` used by the callers
export function decodeBody(response) {
  if (isGzipped(response)) {
    const { headers } = response
    delete headers['content-encoding']
    // length of the compressed body, the decoded one is unknown
    delete headers['content-length']

    const body = pipeline(response.body, createGunzip(), noop)
    body.text = () => text(body)
    response.body = body
  }
  return response
}
