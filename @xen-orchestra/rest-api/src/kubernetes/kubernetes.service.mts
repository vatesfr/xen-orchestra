import { createLogger } from '@xen-orchestra/log'
import { RestApi } from '../rest-api/rest-api.mjs'
import { getCAPIApiKey, getCAPIUrl, isCAPIConfigured } from './kubernetes.config.mjs'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { type Request as ExRequest, type Response as ExResponse } from 'express'
import { ApiError } from '../helpers/error.helper.mjs'
import { XoApp } from '@vates/types'
import { HttpStatusCodeLiteral } from 'tsoa'
import { invalidParameters } from 'xo-common/api-errors.js'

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
    CAPIPath: string,
    req: ExRequest,
    res: ExResponse,
    transformBody?: (body: unknown) => unknown
  ): Promise<void> {
    let CAPIUrl = await this.#getTargetUrl(CAPIPath)
    const queryStart = req.url.indexOf('?')
    if (queryStart !== -1) CAPIUrl += req.url.slice(queryStart)

    const hasBody =
      (req.headers['content-length'] && parseInt(req.headers['content-length']) > 0) ||
      req.headers['transfer-encoding'] !== undefined

    const headers: Record<string, string> = {}
    if (req.headers.accept) headers.accept = req.headers.accept
    if (hasBody) {
      if (req.headers['content-type']) headers['content-type'] = req.headers['content-type']
      if (req.headers['content-length']) headers['content-length'] = req.headers['content-length']
    }

    const reqOpts: NonNullable<Parameters<XoApp['httpRequest']>[1]> = {
      bypassStatusCheck: true,
      headers,
      method: req.method,
    }
    if (hasBody) {
      reqOpts.body = req
    }

    const CAPIRes = await this.#getResponse(CAPIUrl, reqOpts)

    if (!CAPIRes.ok) {
      await this.#throwCAPIError(CAPIUrl, CAPIRes)
    }

    res.status(CAPIRes.status)
    const CAPIResContentType = CAPIRes.headers.get('content-type')
    if (CAPIResContentType !== null) res.contentType(CAPIResContentType)

    if (CAPIRes.body === null) {
      res.end()
      return
    }

    if (transformBody !== undefined) {
      res.json(transformBody(await CAPIRes.json()))
      return
    }

    await pipeline(Readable.fromWeb(CAPIRes.body), res)
  }

  /**
   * Fetches the OpenAPI specification of CAPI
   */
  async getCAPISpec(): Promise<unknown> {
    return this.#callCAPI(CAPI_SPEC_PATH)
  }

  isConfigured(): boolean {
    return isCAPIConfigured(this.#restApi)
  }

  async listClusters(): Promise<unknown> {
    return this.#callCAPI('kubernetes/clusters')
  }

  async getCluster(id: string): Promise<unknown> {
    return this.#callCAPI(`kubernetes/clusters/${id}`)
  }

  async listNodes(): Promise<unknown> {
    return this.#callCAPI('kubernetes/nodes')
  }

  async getNode(id: string): Promise<unknown> {
    return this.#callCAPI(`kubernetes/nodes/${id}`)
  }

  async openEventStream(CAPIPath: string, { signal }: { signal: AbortSignal }): Promise<NonNullable<Response['body']>> {
    const CAPIUrl = await this.#getTargetUrl(CAPIPath)

    const CAPIRes = await this.#getResponse(CAPIUrl, {
      bypassStatusCheck: true,
      headers: { accept: 'text/event-stream' },
      method: 'GET',
      bodyTimeout: 0,
      signal,
    })

    if (!CAPIRes.ok) {
      await this.#throwCAPIError(CAPIUrl, CAPIRes)
    }

    if (CAPIRes.body === null) {
      throw new ApiError('CAPI answered 2xx with no body', 502)
    }

    return CAPIRes.body
  }

  async #callCAPI(path: string): Promise<unknown> {
    const CAPIUrl = await this.#getTargetUrl(path)

    const CAPIRes = await this.#getResponse(CAPIUrl, {
      bypassStatusCheck: true,
      headers: { accept: 'application/json' },
      method: 'GET',
    })

    if (!CAPIRes.ok) {
      await this.#throwCAPIError(CAPIUrl, CAPIRes)
    }

    return CAPIRes.body === null || CAPIRes.status === 204 ? undefined : await CAPIRes.json()
  }

  /**
   * Builds the error and throws when CAPI answers with an error
   */
  async #throwCAPIError(CAPIUrl: string, CAPIRes: Response): Promise<never> {
    let text = (await CAPIRes.text().catch(() => '')).substring(0, 1024)

    try {
      text = JSON.parse(text)
    } catch {
      // This way if the content is not JSON we don't throw.
    }

    let message = `CAPI answered with the status ${CAPIRes.status}`
    if (typeof text === 'object' && text !== null) {
      log.warn(`CAPI answered with an error at ${CAPIUrl}`, { CAPIError: text, status: CAPIRes.status })

      const { detail, title, errors } = text as { detail?: unknown; title?: unknown; errors?: unknown }

      if ((CAPIRes.status === 400 || CAPIRes.status === 422) && Array.isArray(errors) && errors.length > 0) {
        throw invalidParameters(typeof detail === 'string' ? detail : undefined, errors)
      }

      if (typeof detail === 'string') {
        message = detail
      } else if (typeof title === 'string') {
        message = title
      }
    }

    throw new ApiError(message, isRelayableStatus(CAPIRes.status) ? CAPIRes.status : 502, {
      data: { CAPIError: text },
    })
  }

  /**
   * Builds the call CAPI URL
   */
  async #getTargetUrl(CAPIPath: string): Promise<string> {
    return `${await getCAPIUrl(this.#restApi)}/${CAPIPath.replace(/^\//, '')}`
  }

  /**
   * Run the CAPI requests and handle the errors if needed
   */
  async #getResponse(CAPIUrl: string, reqOpts: NonNullable<Parameters<XoApp['httpRequest']>[1]>): Promise<Response> {
    const timeout = this.#restApi.xoApp.config.getOptionalDuration('rest-api.kubernetesProxyTimeout') ?? DEFAULT_TIMEOUT
    const apiKey = getCAPIApiKey(this.#restApi)

    try {
      return await this.#restApi.xoApp.httpRequest(CAPIUrl, {
        headersTimeout: timeout,
        ...reqOpts,
        headers: { ...reqOpts.headers, 'API-Key': apiKey },
      })
    } catch (error) {
      if (error != null && typeof error === 'object' && 'response' in error) {
        return (error as { response: Response }).response
      } else if (error instanceof Error && error.name === 'AbortError') {
        throw error
      } else {
        log.warn(`CAPI unreachable at ${CAPIUrl}`, error)

        throw new ApiError('An error occurred while reaching the CAPI', 503)
      }
    }
  }
}
