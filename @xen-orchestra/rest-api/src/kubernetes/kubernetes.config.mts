import { createLogger } from '@xen-orchestra/log'
import { RestApi } from '../rest-api/rest-api.mjs'
import { serviceUnavailable } from 'xo-common/api-errors.js'

const log = createLogger('xo:rest-api:kubernetes-config')

const CAPI_URL_SETTING = 'rest-api.kubernetesProxyUrl'
const CAPI_KEY_SETTING = 'rest-api.kubernetesProxyKey'

/**
 * Returns a configured setting, trimmed, or `undefined` when it is missing or blank
 *
 * A blank value is treated as missing: the shipped configuration declares these settings
 * commented out, and an installation script may leave one empty
 */
function getSetting(restApi: RestApi, path: string): string | undefined {
  const value = restApi.xoApp.config.getOptional<string>(path)
  if (value === undefined) {
    return undefined
  }

  const trimmed = value.trim()

  return trimmed === '' ? undefined : trimmed
}

/**
 * Whether a kubernetes proxy is configured at all
 *
 * Both settings are required to reach the CAPI, so a missing key means XO must not watch
 * its events: it would retry a request which cannot succeed until XO is restarted.
 *
 * Unlike `getCapiUrl`, this does not throw: it answers whether XO should talk to a CAPI,
 * not whether the configuration is usable
 */
export function isCapiConfigured(restApi: RestApi): boolean {
  return getSetting(restApi, CAPI_URL_SETTING) !== undefined && getSetting(restApi, CAPI_KEY_SETTING) !== undefined
}

/**
 * Returns the normalized kubernetes proxy CAPI URL.
 *
 * TODO: replace with dynamic URL stored in REDIS ?
 */
export async function getCapiUrl(restApi: RestApi): Promise<string> {
  const capiUrl = getSetting(restApi, CAPI_URL_SETTING)

  if (capiUrl === undefined) {
    log.debug(`Missing kubernetes proxy URL (${CAPI_URL_SETTING}) in config file`)

    throw serviceUnavailable({ serviceName: 'kubernetes' })
  }

  let url: URL
  try {
    url = new URL(capiUrl)
  } catch (error) {
    log.warn(`CAPI proxy URL at ${capiUrl} malformed`, error)

    throw serviceUnavailable({ serviceName: 'kubernetes' })
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    log.warn(`CAPI proxy URL "${capiUrl}" unsupported protocol`)

    throw serviceUnavailable({ serviceName: 'kubernetes' })
  }

  return url.href.replace(/\/+$/, '')
}

export function getCapiApiKey(restApi: RestApi): string {
  const apiKey = getSetting(restApi, CAPI_KEY_SETTING)

  if (apiKey === undefined) {
    log.debug(`Missing kubernetes proxy key (${CAPI_KEY_SETTING}) in config file`)

    throw serviceUnavailable({ serviceName: 'kubernetes' })
  }

  return apiKey
}
