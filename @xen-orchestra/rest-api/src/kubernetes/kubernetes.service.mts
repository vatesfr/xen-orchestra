import { createLogger } from '@xen-orchestra/log'
import { RestApi } from '../rest-api/rest-api.mjs'
import { getCapiApiKey, getCapiUrl, isCapiConfigured } from './kubernetes.config.mjs'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { type Request as ExRequest, type Response as ExResponse } from 'express'
import { ApiError } from '../helpers/error.helper.mjs'
import { XoApp } from '@vates/types'
import { HttpStatusCodeLiteral } from 'tsoa'
import { invalidParameters } from 'xo-common/api-errors.js'
import { isRecord } from './kubernetes.event.mjs'
import { serviceUnavailable } from 'xo-common/api-errors.js'

const log = createLogger('xo:rest-api:kubernetes-service')

const CAPI_SPEC_PATH = 'swagger/openapi.json'

const DEFAULT_TIMEOUT = 10e3

const RELAYED_CAPI_STATUSES = new Set<number>([400, 404, 409, 422])

function isRelayableStatus(status: number): status is HttpStatusCodeLiteral {
  return RELAYED_CAPI_STATUSES.has(status)
}

export class KubernetesService {
  #restApi: RestApi

  constructor(restApi: RestApi) {
    this.#restApi = restApi
  }

  /**
   * Forwards a REST request to CAPI and parsing the result
   *
   * `transformBody` rewrites the answer before it reaches the client, which is how a list
   * is filtered down to the objects its reader is allowed to see. The body is then read
   * whole instead of being streamed, so it is only used where the answer is known to be a
   * small JSON document
   */
  async forwardRequest(
    capiPath: string,
    req: ExRequest,
    res: ExResponse,
    transformBody?: (body: unknown) => unknown
  ): Promise<void> {
    let capiUrl = await this.#getTargetUrl(capiPath)
    const queryStart = req.url.indexOf('?')
    if (queryStart !== -1) capiUrl += req.url.slice(queryStart)

    const hasBody =
      (req.headers['content-length'] && parseInt(req.headers['content-length']) > 0) ||
      req.headers['transfer-encoding'] !== undefined

    const headers: Record<string, string> = {}
    if (req.headers.accept) headers.accept = req.headers.accept
    if (hasBody) {
      if (req.headers['content-type']) headers['content-type'] = req.headers['content-type']
      if (req.headers['content-length']) headers['content-length'] = req.headers['content-length']
    }

    const abortController = new AbortController()
    res.once('close', () => {
      if (!res.writableFinished) {
        abortController.abort()
      }
    })

    const reqOpts: NonNullable<Parameters<XoApp['httpRequest']>[1]> = {
      bypassStatusCheck: true,
      headers,
      method: req.method,
      signal: abortController.signal,
    }
    if (hasBody) {
      reqOpts.body = req
    }

    try {
      const capiRes = await this.#getResponse(capiUrl, reqOpts)

      if (!capiRes.ok) {
        await this.#throwKubernetesProxyError(capiUrl, capiRes)
      }

      res.status(capiRes.status)
      const capiResContentType = capiRes.headers.get('content-type')
      if (capiResContentType !== null) res.contentType(capiResContentType)

      if (capiRes.body === null) {
        res.end()
        return
      }

      if (transformBody !== undefined) {
        res.json(transformBody(await capiRes.json()))
        return
      }

      await pipeline(Readable.fromWeb(capiRes.body), res)
    } catch (error) {
      if (!abortController.signal.aborted) {
        throw error
      }
    }
  }

  /**
   * Fetches the OpenAPI specification of CAPI
   */
  async getCapiSpec(): Promise<unknown> {
    return this.#callCapi(CAPI_SPEC_PATH)
  }

  isConfigured(): boolean {
    return isCapiConfigured(this.#restApi)
  }

  async listClusters(): Promise<unknown> {
    return this.#callCapi('kubernetes/clusters')
  }

  async getCluster(id: string): Promise<unknown> {
    return this.#callCapi(`kubernetes/clusters/${encodeURIComponent(id)}`)
  }

  async listNodes(): Promise<unknown> {
    return this.#callCapi('kubernetes/nodes')
  }

  async getNode(id: string): Promise<unknown> {
    return this.#callCapi(`kubernetes/nodes/${encodeURIComponent(id)}`)
  }

  async openEventStream(capiPath: string, { signal }: { signal: AbortSignal }): Promise<NonNullable<Response['body']>> {
    const capiUrl = await this.#getTargetUrl(capiPath)

    const capiRes = await this.#getResponse(capiUrl, {
      bypassStatusCheck: true,
      headers: { accept: 'text/event-stream' },
      method: 'GET',
      bodyTimeout: 0,
      signal,
    })

    if (!capiRes.ok) {
      await this.#throwKubernetesProxyError(capiUrl, capiRes)
    }

    if (capiRes.body === null) {
      throw new ApiError('the kubernetes proxy answered 2xx with no body', 502)
    }

    return capiRes.body
  }

  async #callCapi(path: string): Promise<unknown> {
    const capiUrl = await this.#getTargetUrl(path)

    const capiRes = await this.#getResponse(capiUrl, {
      bypassStatusCheck: true,
      headers: { accept: 'application/json' },
      method: 'GET',
    })

    if (!capiRes.ok) {
      await this.#throwKubernetesProxyError(capiUrl, capiRes)
    }

    return capiRes.body === null || capiRes.status === 204 ? undefined : await capiRes.json()
  }

  /**
   * Builds the error and throws when CAPI answers with an error
   */
  async #throwKubernetesProxyError(capiUrl: string, capiRes: Response): Promise<never> {
    const text = await capiRes.text().catch(() => '')

    let body: unknown = text.substring(0, 1024)
    try {
      body = JSON.parse(text)
    } catch {
      // This way if the content is not JSON we don't throw.
    }

    // logged whatever the status: the answer of an error which is not relayed is only kept here
    log.warn(`the kubernetes proxy answered with an error at ${capiUrl}`, {
      kubernetesProxyError: body,
      status: capiRes.status,
    })

    let message = `the kubernetes proxy answered with the status ${capiRes.status}`
    if (isRecord(body)) {
      const { detail, title, errors } = body as { detail?: unknown; title?: unknown; errors?: unknown }

      if ((capiRes.status === 400 || capiRes.status === 422) && Array.isArray(errors) && errors.length > 0) {
        throw invalidParameters(typeof detail === 'string' ? detail : undefined, errors)
      }

      if (typeof detail === 'string') {
        message = detail
      } else if (typeof title === 'string') {
        message = title
      }
    }

    if (!isRelayableStatus(capiRes.status)) {
      throw new ApiError('the kubernetes proxy answered an error', 502)
    }

    throw new ApiError(message, capiRes.status, { data: { kubernetesProxyError: body } })
  }

  /**
   * Builds the call CAPI URL
   */
  async #getTargetUrl(CAPIPath: string): Promise<string> {
    return `${await getCapiUrl(this.#restApi)}/${CAPIPath.replace(/^\//, '')}`
  }

  /**
   * Run the CAPI requests and handle the errors if needed
   */
  async #getResponse(capiUrl: string, reqOpts: NonNullable<Parameters<XoApp['httpRequest']>[1]>): Promise<Response> {
    const timeout = this.#restApi.xoApp.config.getOptionalDuration('rest-api.kubernetesProxyTimeout') ?? DEFAULT_TIMEOUT
    const apiKey = getCapiApiKey(this.#restApi)

    try {
      return await this.#restApi.xoApp.httpRequest(capiUrl, {
        headersTimeout: timeout,
        bodyTimeout: timeout,
        // the kubernetes proxy serves a self-signed certificate
        rejectUnauthorized: false,
        ...reqOpts,
        headers: { ...reqOpts.headers, 'API-Key': apiKey },
      })
    } catch (error) {
      if (error != null && typeof error === 'object' && 'response' in error) {
        return (error as { response: Response }).response
      } else if (error instanceof Error && error.name === 'AbortError') {
        throw error
      } else {
        log.warn(`CAPI unreachable at ${capiUrl}`, error)

        throw serviceUnavailable({ serviceName: 'kubernetes' })
      }
    }
  }
}
