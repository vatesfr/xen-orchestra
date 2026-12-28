import { config } from './config.mjs'

export class XoError extends Error {
  constructor(status, body) {
    super(`XO answered ${status}`)
    this.status = status
    this.body = body
  }
}

/** Call the XO REST API with the user's own access token: XO alone decides what the user may do. */
export async function asUser(accessToken, method, path, body) {
  const res = await fetch(`${config.xo.url}/rest/v0${path}`, {
    method,
    redirect: 'follow',
    headers: {
      authorization: `Bearer ${accessToken}`,
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(300_000),
  })
  const text = await res.text()
  const data = text === '' ? null : JSON.parse(text)
  if (!res.ok) {
    throw new XoError(res.status, data)
  }
  return data
}

const serviceAuth = 'Basic ' + Buffer.from(`${config.xo.serviceUser}:${config.xo.servicePassword}`).toString('base64')

/** Read-only service account: SR tier tags and group names, never VMs */
export async function asService(path) {
  const res = await fetch(`${config.xo.url}/rest/v0${path}`, {
    headers: { authorization: serviceAuth },
    signal: AbortSignal.timeout(30_000),
  })
  if (!res.ok) {
    throw new XoError(res.status, await res.text())
  }
  return res.json()
}

export async function scrapeMetrics() {
  const res = await fetch(`${config.xo.url}/openmetrics/metrics`, {
    headers: { authorization: `Bearer ${config.xo.metricsSecret}` },
    signal: AbortSignal.timeout(60_000),
  })
  if (!res.ok) {
    throw new XoError(res.status, await res.text())
  }
  return res.text()
}

/**
 * Group of the portal from an XO group name: `<prefix><org>/<project>` (Keycloak full path, périmètre v1 §4.4)
 */
export function parseGroupName(name) {
  const path = name.startsWith(config.groupPrefix) ? name.slice(config.groupPrefix.length) : name
  const [organization, ...rest] = path.split('/')
  return { path, organization, project: rest.join('/') || organization }
}
