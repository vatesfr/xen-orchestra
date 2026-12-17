import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { PassThrough } from 'node:stream'

import type { Request as ExRequest, Response as ExResponse } from 'express'

import { invalidParameters, serviceUnavailable } from 'xo-common/api-errors.js'

import { ApiError } from '../helpers/error.helper.mjs'
import { KubernetesService } from './kubernetes.service.mjs'
import type { RestApi } from '../rest-api/rest-api.mjs'
import type { XoApp } from '@vates/types'

const CAPI_URL = 'http://capi.invalid:30080'
const CAPI_KEY = 'a-secret-key'

type HttpRequest = XoApp['httpRequest']

// A service backed by a fake `xoApp`: `httpRequest` is the only thing the tests need to
// control, and the CAPI URL and API key come from the configuration to avoid depending on
// the hardcoded development values. `config` overrides an entry, with an explicit
// `undefined` standing for an entry which is not configured at all
function makeService(httpRequest: HttpRequest, config: Record<string, string | undefined> = {}): KubernetesService {
  const entries: Record<string, string | undefined> = {
    'rest-api.kubernetesProxyUrl': CAPI_URL,
    'rest-api.kubernetesProxyKey': CAPI_KEY,
    ...config,
  }

  const xoApp = {
    config: {
      getOptional: (path: string) => entries[path],
      getOptionalDuration: () => undefined,
    },
    httpRequest,
  }

  return new KubernetesService({ xoApp } as unknown as RestApi)
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

// mimics `xoApp.httpRequest`, which throws on any non 2xx response and exposes it as
// `error.response` when `bypassStatusCheck` is used
function throwingHttpRequest(response: Response): HttpRequest {
  return async () => {
    throw Object.assign(new Error(`${response.status}`), { response })
  }
}

async function assertApiError(promise: Promise<unknown>, { status, message }: { status: number; message?: string }) {
  const error = await promise.then(
    () => assert.fail('expected the promise to be rejected'),
    (error: unknown) => error
  )

  assert.ok(error instanceof ApiError, `expected an ApiError, got ${String(error)}`)
  assert.equal(error.status, status)
  if (message !== undefined) {
    assert.equal(error.message, message)
  }

  return error
}

// the errors of the invalid parameters are not `ApiError`s but XO errors, as they are
// built by `xo-common`
async function assertInvalidParameters(
  promise: Promise<unknown>,
  { message, errors }: { message: string; errors: unknown }
) {
  const error = await promise.then(
    () => assert.fail('expected the promise to be rejected'),
    (error: unknown) => error
  )

  assert.ok(invalidParameters.is(error), `expected an invalidParameters error, got ${String(error)}`)
  assert.equal((error as Error).message, message)
  assert.deepEqual((error as { data: { errors: unknown } }).data.errors, errors)
}

// the kubernetes proxy being unusable is reported with the shared `serviceUnavailable` of
// `xo-common`, which says which service is down and nothing else: why it is down belongs
// to the logs, not to the answer
async function assertServiceUnavailable(promise: Promise<unknown>) {
  const error = await promise.then(
    () => assert.fail('expected the promise to be rejected'),
    (error: unknown) => error
  )

  assert.ok(serviceUnavailable.is(error), `expected a serviceUnavailable error, got ${String(error)}`)
  assert.deepEqual((error as { data: { serviceName: unknown } }).data, { serviceName: 'kubernetes' })

  return error
}

describe('getCapiSpec', () => {
  it('returns the parsed specification', async () => {
    const service = makeService(async () => jsonResponse({ openapi: '3.1.0', paths: {} }))

    assert.deepEqual(await service.getCapiSpec(), { openapi: '3.1.0', paths: {} })
  })

  it('returns undefined when the response has no content', async () => {
    const service = makeService(async () => new Response(null, { status: 204 }))

    assert.equal(await service.getCapiSpec(), undefined)
  })

  it('requests the specification of the configured CAPI', async () => {
    let url: string | undefined
    let opts: Parameters<HttpRequest>[1]
    const service = makeService(async (_url, _opts) => {
      url = _url
      opts = _opts
      return jsonResponse({})
    })

    await service.getCapiSpec()

    assert.equal(url, `${CAPI_URL}/swagger/openapi.json`)
    assert.equal(opts!.method, 'GET')
    assert.equal(opts!.body, undefined)
    assert.equal(opts!.headers!.accept, 'application/json')
  })

  it('relays the status of the CAPI error', async () => {
    const service = makeService(throwingHttpRequest(jsonResponse({ title: 'not found' }, 404)))

    await assertApiError(service.getCapiSpec(), { status: 404 })
  })

  it('uses a bad gateway status when the CAPI status cannot be relayed', async () => {
    const service = makeService(throwingHttpRequest(jsonResponse({ title: 'teapot' }, 418)))

    await assertApiError(service.getCapiSpec(), { status: 502 })
  })

  it('uses the detail of the CAPI error as message', async () => {
    const service = makeService(throwingHttpRequest(jsonResponse({ detail: 'workerReplicas must be >= 1' }, 400)))

    const error = await assertApiError(service.getCapiSpec(), {
      status: 400,
      message: 'workerReplicas must be >= 1',
    })
    assert.deepEqual(error.data, { kubernetesProxyError: { detail: 'workerReplicas must be >= 1' } })
  })

  it('falls back on the title of the CAPI error as message', async () => {
    const service = makeService(throwingHttpRequest(jsonResponse({ title: 'Bad Request' }, 400)))

    await assertApiError(service.getCapiSpec(), {
      status: 400,
      message: 'Bad Request',
    })
  })

  it('keeps the body of a relayed CAPI error which is not JSON', async () => {
    const service = makeService(throwingHttpRequest(new Response('nope', { status: 404 })))

    const error = await assertApiError(service.getCapiSpec(), {
      status: 404,
      message: 'the kubernetes proxy answered with the status 404',
    })
    assert.deepEqual(error.data, { kubernetesProxyError: 'nope' })
  })

  it('answers nothing of the body of an error it does not relay', async () => {
    // the answer of a CAPI which is itself failing describes the proxy, not the request:
    // relaying it would hand an internal error of another service to the XO client
    const service = makeService(throwingHttpRequest(new Response('<html>db-prod-2 refused</html>', { status: 500 })))

    const error = await assertApiError(service.getCapiSpec(), {
      status: 502,
      message: 'the kubernetes proxy answered an error',
    })
    assert.equal(error.data, undefined)
  })

  it('answers nothing of the message of an error it does not relay', async () => {
    const service = makeService(throwingHttpRequest(jsonResponse({ detail: 'connection to db-prod-2 refused' }, 503)))

    const error = await assertApiError(service.getCapiSpec(), {
      status: 502,
      message: 'the kubernetes proxy answered an error',
    })
    assert.equal(error.data, undefined)
  })

  it('keeps a long validation error whole, instead of truncating it before parsing it', async () => {
    // a body over 1 KiB used to be cut before `JSON.parse`, which lost its `errors`
    const errors = Array.from({ length: 40 }, (_, i) => ({ name: `field-${i}`, reason: 'is required' }))
    const service = makeService(throwingHttpRequest(jsonResponse({ detail: 'invalid cluster', errors }, 422)))

    await assertInvalidParameters(service.getCapiSpec(), { message: 'invalid cluster', errors })
  })

  it('translates the validation errors of CAPI into invalid parameters', async () => {
    const errors = [{ name: 'workerReplicas', reason: 'must be >= 1' }]
    const service = makeService(
      throwingHttpRequest(jsonResponse({ detail: 'workerReplicas must be >= 1', errors }, 422))
    )

    await assertInvalidParameters(service.getCapiSpec(), { message: 'workerReplicas must be >= 1', errors })
  })

  it('also translates the validation errors answered with a bad request status', async () => {
    // CAPI used to answer `400` for an invalid input, before answering `422`
    const errors = [{ name: 'name', reason: 'is required' }]
    const service = makeService(throwingHttpRequest(jsonResponse({ errors }, 400)))

    await assertInvalidParameters(service.getCapiSpec(), { message: 'invalid parameters', errors })
  })

  it('does not translate an error which has no validation error', async () => {
    // e.g. CAPI answers a bad request when a cluster does not exist
    const service = makeService(throwingHttpRequest(jsonResponse({ detail: 'unknown cluster' }, 400)))

    await assertApiError(service.getCapiSpec(), { status: 400, message: 'unknown cluster' })
  })

  it('does not translate an error whose validation errors are empty', async () => {
    const service = makeService(throwingHttpRequest(jsonResponse({ detail: 'nope', errors: [] }, 422)))

    await assertApiError(service.getCapiSpec(), { status: 422, message: 'nope' })
  })

  it('throws a service unavailable error when CAPI cannot be reached', async () => {
    const service = makeService(async () => {
      throw new Error('connect ECONNREFUSED')
    })

    const error = await assertServiceUnavailable(service.getCapiSpec())

    // the reason belongs to the logs: it names the host XO failed to reach
    assert.equal((error as Error).message, 'service unavailable')
  })
})

describe('openEventStream', () => {
  const abortController = new AbortController()

  it('requests the stream and returns its body', async () => {
    let url: string | undefined
    let opts: Parameters<HttpRequest>[1]
    const service = makeService(async (_url, _opts) => {
      url = _url
      opts = _opts
      return new Response('event: ping\ndata: {}\n\n', { headers: { 'content-type': 'text/event-stream' } })
    })

    const stream = await service.openEventStream('kubernetes/clusters/cluster-1/events', {
      signal: abortController.signal,
    })

    assert.equal(url, `${CAPI_URL}/kubernetes/clusters/cluster-1/events`)
    assert.equal(opts!.headers!.accept, 'text/event-stream')
    assert.equal(opts!.signal, abortController.signal)

    // an event stream is idle most of the time: it must not be aborted between two events
    assert.equal(opts!.bodyTimeout, 0)

    const { value } = await stream.getReader().read()
    assert.equal(new TextDecoder().decode(value), 'event: ping\ndata: {}\n\n')
  })

  it('throws the error answered by CAPI', async () => {
    const service = makeService(throwingHttpRequest(jsonResponse({ detail: 'unknown cluster' }, 404)))

    await assertApiError(
      service.openEventStream('kubernetes/clusters/nope/events', { signal: abortController.signal }),
      { status: 404, message: 'unknown cluster' }
    )
  })

  it('throws a bad gateway error when the response has no body', async () => {
    const service = makeService(async () => new Response(null, { status: 204 }))

    await assertApiError(
      service.openEventStream('kubernetes/clusters/cluster-1/events', { signal: abortController.signal }),
      { status: 502 }
    )
  })

  it('rethrows an abort as-is, as it is not a failure', async () => {
    const service = makeService(async () => {
      throw Object.assign(new Error('This operation was aborted'), { name: 'AbortError' })
    })

    const error = await service
      .openEventStream('kubernetes/clusters/cluster-1/events', { signal: abortController.signal })
      .then(
        () => assert.fail('expected the promise to be rejected'),
        (error: unknown) => error
      )

    assert.ok(!(error instanceof ApiError))
    assert.equal((error as Error).name, 'AbortError')
  })
})

describe('forwardRequest', () => {
  // `forwardRequest` only reads the url, the method and the headers of the request, and
  // hands the request itself over to `httpRequest` as the body: a plain object is enough
  function makeReq({
    url = '/kubernetes/clusters',
    method = 'GET',
    headers = {},
  }: { url?: string; method?: string; headers?: Record<string, string> } = {}): ExRequest {
    return { url, method, headers } as unknown as ExRequest
  }

  // an express-like response backed by a real stream, so that an answer can be piped into it
  function makeRes() {
    const chunks: Buffer[] = []
    const stream = new PassThrough()
    stream.on('data', chunk => chunks.push(chunk as Buffer))

    const res = Object.assign(stream, {
      sentStatus: undefined as number | undefined,
      sentContentType: undefined as string | undefined,
      sentJson: undefined as unknown,
      status(status: number) {
        res.sentStatus = status
        return res
      },
      contentType(type: string) {
        res.sentContentType = type
        return res
      },
      json(body: unknown) {
        res.sentJson = body
        res.end()
        return res
      },
      piped: () => Buffer.concat(chunks).toString(),
    })

    return res
  }

  const forward = (
    service: KubernetesService,
    req: ExRequest,
    res: ReturnType<typeof makeRes>,
    transformBody?: (body: unknown) => unknown
  ) => service.forwardRequest('kubernetes/clusters', req, res as unknown as ExResponse, transformBody)

  const noContent = async () => new Response(null, { status: 204 })

  it('forwards only the headers which are allowed, and the API key of XO', async () => {
    let opts: Parameters<HttpRequest>[1]
    const service = makeService(async (_url, _opts) => {
      opts = _opts
      return noContent()
    })

    await forward(
      service,
      makeReq({
        headers: {
          accept: 'application/json',
          // the session of the user must never reach the kubernetes proxy, and the client
          // must not choose the key XO authenticates itself with
          cookie: 'authenticationToken=a-session-token',
          authorization: 'Bearer a-session-token',
          'api-key': 'a-key-chosen-by-the-client',
          'x-forwarded-for': '10.0.0.1',
        },
      }),
      makeRes()
    )

    assert.deepEqual(opts!.headers, { accept: 'application/json', 'API-Key': CAPI_KEY })
  })

  it('does not forward a body, nor its headers, when the request has none', async () => {
    let opts: Parameters<HttpRequest>[1]
    const service = makeService(async (_url, _opts) => {
      opts = _opts
      return noContent()
    })

    await forward(
      service,
      makeReq({ method: 'POST', headers: { 'content-type': 'application/json', 'content-length': '0' } }),
      makeRes()
    )

    assert.deepEqual(opts!.headers, { 'API-Key': CAPI_KEY })
    assert.equal(opts!.body, undefined)
  })

  it('forwards the body of the request and the headers which describe it', async () => {
    let opts: Parameters<HttpRequest>[1]
    const service = makeService(async (_url, _opts) => {
      opts = _opts
      return noContent()
    })

    const req = makeReq({
      method: 'POST',
      headers: { 'content-type': 'application/json', 'content-length': '12' },
    })
    await forward(service, req, makeRes())

    assert.deepEqual(opts!.headers, {
      'content-type': 'application/json',
      'content-length': '12',
      'API-Key': CAPI_KEY,
    })
    assert.equal(opts!.body, req)
  })

  it('forwards a chunked body, which has no content length', async () => {
    let opts: Parameters<HttpRequest>[1]
    const service = makeService(async (_url, _opts) => {
      opts = _opts
      return noContent()
    })

    const req = makeReq({
      method: 'POST',
      headers: { 'transfer-encoding': 'chunked', 'content-type': 'application/json' },
    })
    await forward(service, req, makeRes())

    assert.deepEqual(opts!.headers, { 'content-type': 'application/json', 'API-Key': CAPI_KEY })
    assert.equal(opts!.body, req)
  })

  it('appends the query string of the request to the target URL', async () => {
    let url: string | undefined
    const service = makeService(async _url => {
      url = _url
      return noContent()
    })

    await forward(service, makeReq({ url: '/kubernetes/clusters?fields=name&limit=2' }), makeRes())

    assert.equal(url, `${CAPI_URL}/kubernetes/clusters?fields=name&limit=2`)
  })

  it('relays the status, the content type and the body of the answer', async () => {
    const service = makeService(async () => jsonResponse({ id: 'cluster-1' }, 201))
    const res = makeRes()

    await forward(service, makeReq(), res)

    assert.equal(res.sentStatus, 201)
    assert.equal(res.sentContentType, 'application/json')
    assert.deepEqual(JSON.parse(res.piped()), { id: 'cluster-1' })
  })

  it('throws the error answered by the kubernetes proxy', async () => {
    const service = makeService(throwingHttpRequest(jsonResponse({ detail: 'unknown cluster' }, 404)))

    await assertApiError(forward(service, makeReq(), makeRes()), { status: 404, message: 'unknown cluster' })
  })

  it('answers the transformed body instead of piping the answer', async () => {
    const service = makeService(async () => jsonResponse([{ id: 'cluster-1' }, { id: 'cluster-2' }]))
    const res = makeRes()

    await forward(service, makeReq(), res, body => (body as { id: string }[]).filter(({ id }) => id === 'cluster-1'))

    assert.deepEqual(res.sentJson, [{ id: 'cluster-1' }])
    assert.equal(res.piped(), '')
  })

  it('aborts the request when the client goes away, and does not report the abort', async () => {
    let signal: AbortSignal | undefined
    const service = makeService((_url, opts) => {
      signal = opts!.signal as AbortSignal
      return new Promise<Response>((_resolve, reject) => {
        signal!.addEventListener('abort', () =>
          reject(Object.assign(new Error('This operation was aborted'), { name: 'AbortError' }))
        )
      })
    })

    const res = makeRes()
    const forwarded = forward(service, makeReq(), res)

    // `forwardRequest` subscribes to the close of the response before sending the request:
    // waiting for the request to be sent makes sure the subscription is in place
    while (signal === undefined) {
      await new Promise(resolve => setImmediate(resolve))
    }

    // the client closed the connection before the answer was written
    res.emit('close')

    // the request of a client which is gone fails, and that is not an error to report
    await forwarded

    assert.equal(signal!.aborted, true)
  })
})

describe('isConfigured', () => {
  // the event watcher only starts when this is true: a missing setting must not leave it
  // retrying a request which cannot succeed until XO is restarted
  const service = (config?: Record<string, string | undefined>) =>
    makeService(() => assert.fail('CAPI must not be called'), config)

  it('is true when both the URL and the API key are configured', () => {
    assert.equal(service().isConfigured(), true)
  })

  it('is false when the URL is not configured', () => {
    assert.equal(service({ 'rest-api.kubernetesProxyUrl': undefined }).isConfigured(), false)
  })

  it('is false when the API key is not configured', () => {
    assert.equal(service({ 'rest-api.kubernetesProxyKey': undefined }).isConfigured(), false)
  })

  it('is false when a setting is blank', () => {
    assert.equal(service({ 'rest-api.kubernetesProxyKey': ' \t ' }).isConfigured(), false)
  })
})

describe('the CAPI URL', () => {
  it('fails before reaching CAPI when it is not configured', async () => {
    const service = makeService(() => assert.fail('CAPI must not be called without an URL'), {
      'rest-api.kubernetesProxyUrl': undefined,
    })

    await assertServiceUnavailable(service.getCapiSpec())
  })

  it('fails before reaching CAPI when it is malformed', async () => {
    const service = makeService(() => assert.fail('CAPI must not be called with a malformed URL'), {
      'rest-api.kubernetesProxyUrl': 'not an url',
    })

    await assertServiceUnavailable(service.getCapiSpec())
  })

  it('fails before reaching CAPI when its protocol is not supported', async () => {
    const service = makeService(() => assert.fail('CAPI must not be called over another protocol'), {
      'rest-api.kubernetesProxyUrl': 'ftp://capi.invalid:30080',
    })

    await assertServiceUnavailable(service.getCapiSpec())
  })

  it('answers nothing of the configured URL, which is for the logs', async () => {
    // the URL names a host of the infrastructure: it is not for an XO client to learn
    const service = makeService(() => assert.fail('CAPI must not be called with a malformed URL'), {
      'rest-api.kubernetesProxyUrl': 'http://capi-prod-2.internal:1 malformed',
    })

    const error = await assertServiceUnavailable(service.getCapiSpec())

    // `message` is not enumerable, so it has to be checked on its own: `JSON.stringify`
    // alone would pass even if the URL were in it
    assert.equal((error as Error).message, 'service unavailable')
    assert.equal(JSON.stringify(error).includes('capi-prod-2'), false)
  })
})

describe('the API key', () => {
  // the key is added by `#getResponse`, through which every call to CAPI goes
  it('is sent as a header, next to the headers of the request', async () => {
    let opts: Parameters<HttpRequest>[1]
    const service = makeService(async (_url, _opts) => {
      opts = _opts
      return jsonResponse({})
    })

    await service.getCapiSpec()

    assert.equal(opts!.headers!['API-Key'], CAPI_KEY)
    assert.equal(opts!.headers!.accept, 'application/json')
  })

  it('is sent on the event stream as well', async () => {
    let opts: Parameters<HttpRequest>[1]
    const service = makeService(async (_url, _opts) => {
      opts = _opts
      return new Response('', { headers: { 'content-type': 'text/event-stream' } })
    })

    await service.openEventStream('kubernetes/events', { signal: new AbortController().signal })

    assert.equal(opts!.headers!['API-Key'], CAPI_KEY)
    assert.equal(opts!.headers!.accept, 'text/event-stream')
  })

  it('fails before reaching CAPI when it is not configured', async () => {
    const service = makeService(() => assert.fail('CAPI must not be called without an API key'), {
      'rest-api.kubernetesProxyKey': undefined,
    })

    await assertServiceUnavailable(service.getCapiSpec())
  })

  it('fails when it is configured but blank', async () => {
    const service = makeService(() => assert.fail('CAPI must not be called without an API key'), {
      'rest-api.kubernetesProxyKey': ' \t ',
    })

    await assertServiceUnavailable(service.getCapiSpec())
  })
})

describe('the TLS options of the calls to the kubernetes proxy', () => {
  it('does not verify the identity of the proxy, which serves a self-signed certificate', async () => {
    let opts: Parameters<HttpRequest>[1]
    const service = makeService(async (_url, _opts) => {
      opts = _opts
      return jsonResponse({})
    })

    await service.getCapiSpec()

    assert.equal(opts!.rejectUnauthorized, false)
  })
})
