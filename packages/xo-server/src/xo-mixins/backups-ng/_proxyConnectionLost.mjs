// its own module: `backups-ng-logs.mjs` reads it without loading `runOnProxy()`, which depends on the backup logs
const CODE = 'PROXY_CONNECTION_LOST'

/**
 * The error of a backup run on an XO Proxy whose log stream broke: the backup may still run on the proxy, so its run
 * task and its job are `interrupted` (see `runOnProxy()`).
 *
 * @param {string} proxyId
 * @param {unknown} cause the error of the log stream
 * @returns {Error}
 */
export function proxyConnectionLostError(proxyId, cause) {
  const error = new Error(`connection to the proxy ${proxyId} lost, the backup may still be running on it`, { cause })
  error.code = CODE
  return error
}

/**
 * Whether `error`, serialized or not, comes from `proxyConnectionLostError()`.
 *
 * @param {{ code?: unknown } | null | undefined} error
 * @returns {boolean}
 */
export const isProxyConnectionLostError = error => error?.code === CODE
