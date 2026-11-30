import { createLogger } from '@xen-orchestra/log'
import { ApiError } from '../helpers/error.helper.mjs'
import { RestApi } from '../rest-api/rest-api.mjs'

const log = createLogger('xo:rest-api:kubernetes-config')

/**
 * Returns the normalized kubernetes proxy CAPI URL.
 *
 * TODO: replace with dynamic URL stored in REDIS ?
 */
export async function getCAPIUrl(restApi: RestApi): Promise<string> {
  const configCAPIUrl = restApi.xoApp.config.getOptional<string>('rest-api.kubernetesProxyUrl')

  if (configCAPIUrl === undefined || configCAPIUrl.trim() === '') {
    throw new ApiError('Missing kubernetes proxy URL (rest-api.kubernetesProxyUrl) in config file', 503)
  }

  const CAPIUrl = configCAPIUrl.trim()

  let url: URL
  try {
    url = new URL(CAPIUrl)
  } catch (error) {
    log.warn(`CAPI proxy URL at ${CAPIUrl} malformed`, error)

    throw new ApiError(`CAPI proxy URL "${CAPIUrl}" malformed`, 503)
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new ApiError(`CAPI proxy URL "${CAPIUrl}" unsupported protocol`, 503)
  }

  return url.href.replace(/\/+$/, '')
}

export function getCAPIApiKey(restApi: RestApi): string {
  const apiKey = restApi.xoApp.config.getOptional<string>('rest-api.kubernetesProxyKey')

  if (apiKey === undefined || apiKey.trim() === '') {
    throw new ApiError('Missing kubernetes proxy key (rest-api.kubernetesProxyKey) in config file', 503)
  }

  return apiKey.trim()
}
