import { Agent, request, type IncomingHttpHeaders, type OutgoingHttpHeaders } from 'node:http'
import type { Socket } from 'node:net'
import { hostname } from 'node:os'

import { NtlmClient, type NtlmCredentials } from '@vates/ntlm'
import { createLogger } from '@xen-orchestra/log'
import { pTimeout } from 'promise-toolbox'

import {
  decodeEncryptedBody,
  encodeEncryptedBody,
  ENCRYPTED_CONTENT_TYPE,
  isEncryptedContentType,
  type SealingSession,
} from './encryption.mjs'
import { WinrmError } from './WinrmError.mjs'

const log = createLogger('vates:winrm')

const WSMAN_PATH = '/wsman'
const SOAP_CONTENT_TYPE = 'application/soap+xml;charset=UTF-8'
const EMPTY_BODY = Buffer.alloc(0)

interface HttpAnswer {
  readonly statusCode: number
  readonly headers: IncomingHttpHeaders
  readonly body: Buffer
  readonly socket: Socket
}

/** NTLM authenticates a TCP connection: the session only exists on its socket. */
interface Session {
  readonly ntlm: NtlmClient
  readonly socket: Socket
}

export interface PostOptions {
  readonly signal?: AbortSignal
  readonly timeoutMs: number
  /**
   * Send the message again, once, when it met a connection which the server
   * has closed (it does so when the connection is idle) or does not hold as
   * authenticated. Nothing proves that the server did not process the first
   * one: only for a message which is harmless when it is processed twice.
   */
  readonly retryOnStaleConnection?: boolean
}

export interface PostAnswer {
  readonly statusCode: number
  readonly body: string
}

function hasCode(error: unknown, ...codes: string[]): boolean {
  return error instanceof Error && 'code' in error && typeof error.code === 'string' && codes.includes(error.code)
}

/**
 * Content of the answer to a sealed message.
 *
 * Once the session exists, an answer is only trusted when the session has
 * sealed it: anybody on the path can write a cleartext one, over HTTP. The
 * only cleartext answers which are let through are the errors without a body
 * which the HTTP stack of Windows answers by itself (413 to a message which is
 * too large): they carry nothing to trust. The faults of WinRM are sealed.
 */
export function openAnswer(
  session: SealingSession,
  host: string,
  {
    statusCode,
    contentType,
    body,
  }: { readonly statusCode: number; readonly contentType: string | undefined; readonly body: Buffer }
): string {
  if (isEncryptedContentType(contentType)) {
    try {
      return decodeEncryptedBody(session, body).toString()
    } catch (error) {
      throw new WinrmError('WINRM_PROTOCOL', `cannot decrypt the answer of ${host}`, { host, cause: error })
    }
  }
  if (statusCode < 400 || body.length !== 0) {
    throw new WinrmError('WINRM_PROTOCOL', `unencrypted answer of ${host} refused (HTTP ${statusCode})`, { host })
  }
  return ''
}

/**
 * Posts SOAP messages to the WinRM endpoint of a host, over a single
 * kept-alive HTTP connection authenticated with NTLM, every message being
 * sealed by the NTLM session.
 *
 * Not safe for concurrent use: the sealing of the messages is ordered.
 */
export class HttpTransport {
  readonly #agent = new Agent({ keepAlive: true, maxSockets: 1 })
  readonly #credentials: NtlmCredentials
  readonly #host: string
  readonly #port: number
  #session: Session | undefined

  constructor({
    host,
    port,
    credentials,
  }: {
    readonly host: string
    readonly port: number
    readonly credentials: NtlmCredentials
  }) {
    this.#host = host
    this.#port = port
    this.#credentials = credentials
  }

  get host(): string {
    return this.#host
  }

  get url(): string {
    return `http://${this.#host}:${this.#port}${WSMAN_PATH}`
  }

  post(message: string, options: PostOptions): Promise<PostAnswer> {
    return this.#post(message, options, true)
  }

  async #post(message: string, options: PostOptions, firstAttempt: boolean): Promise<PostAnswer> {
    const { signal, timeoutMs, retryOnStaleConnection = false } = options
    signal?.throwIfAborted()

    const idleSession = this.#session?.socket.destroyed === false ? this.#session : undefined
    const session = idleSession ?? (await this.#authenticate({ signal, timeoutMs }))

    let answer: HttpAnswer
    try {
      answer = await this.#exchange(
        { 'Content-Type': ENCRYPTED_CONTENT_TYPE },
        encodeEncryptedBody(session.ntlm, Buffer.from(message)),
        { signal, timeoutMs }
      )
    } catch (error) {
      this.close()
      // the server closes an idle connection after a while, which this message may have crossed
      const stale = idleSession !== undefined && hasCode(error, 'ECONNRESET', 'EPIPE')
      if (stale && retryOnStaleConnection && firstAttempt && signal?.aborted !== true) {
        log.debug('idle connection closed by the server, sending the message again', { host: this.#host })
        return this.#post(message, options, false)
      }
      throw this.#networkError(error, signal)
    }

    // The message went out on a connection which is not the authenticated one (which was being closed), or which the
    // server no longer holds as authenticated. This answer is not sealed: it does not prove that the message has not
    // been processed.
    if (answer.socket !== session.socket || answer.statusCode === 401) {
      this.close()
      if (retryOnStaleConnection && firstAttempt) {
        log.debug('message refused on a connection which is not authenticated, sending it again', { host: this.#host })
        return this.#post(message, options, false)
      }
      throw new WinrmError('WINRM_PROTOCOL', `${this.#host} does not keep the connection authenticated`, {
        host: this.#host,
      })
    }

    let body: string
    try {
      body = openAnswer(session.ntlm, this.#host, {
        statusCode: answer.statusCode,
        contentType: answer.headers['content-type'],
        body: answer.body,
      })
    } catch (error) {
      // the session is out of sync, or somebody else writes on the connection
      this.close()
      throw error
    }
    if (answer.headers.connection?.toLowerCase() === 'close') {
      // the next message must not be sent before a new connection is authenticated
      this.close()
    }
    return { statusCode: answer.statusCode, body }
  }

  /** Closes the connection; the next message opens and authenticates a new one. */
  close(): void {
    this.#session = undefined
    this.#agent.destroy()
  }

  async #authenticate(options: { readonly signal?: AbortSignal; readonly timeoutMs: number }): Promise<Session> {
    const host = this.#host
    const ntlm = new NtlmClient(this.#credentials, { workstation: hostname(), targetName: `HTTP/${host}` })
    const exchange = async (token: Buffer): Promise<HttpAnswer> => {
      try {
        return await this.#exchange(
          { Authorization: `Negotiate ${token.toString('base64')}`, 'Content-Type': SOAP_CONTENT_TYPE },
          EMPTY_BODY,
          options
        )
      } catch (error) {
        this.close()
        throw this.#networkError(error, options.signal)
      }
    }

    const challenge = await exchange(ntlm.createNegotiateMessage())
    const challengeToken = /(?:^|,)\s*Negotiate\s+([A-Za-z0-9+/=]+)/i.exec(
      challenge.headers['www-authenticate'] ?? ''
    )?.[1]
    if (challenge.statusCode !== 401 || challengeToken === undefined) {
      this.close()
      throw new WinrmError(
        'WINRM_PROTOCOL',
        `${this.url} did not answer the NTLM negotiation (HTTP ${challenge.statusCode}): is it a WinRM endpoint, with the Negotiate authentication enabled?`,
        { host }
      )
    }

    let authenticateMessage: Buffer
    try {
      authenticateMessage = ntlm.createAuthenticateMessage(Buffer.from(challengeToken, 'base64'))
    } catch (error) {
      this.close()
      throw new WinrmError('WINRM_PROTOCOL', `unsupported NTLM challenge from ${host}`, { host, cause: error })
    }

    const answer = await exchange(authenticateMessage)
    if (answer.socket !== challenge.socket) {
      // on another connection, the answer would be a 401 which says nothing about the credentials
      this.close()
      throw new WinrmError('WINRM_UNREACHABLE', `${host} closed the connection during the authentication`, { host })
    }
    if (answer.statusCode === 401) {
      this.close()
      // also what an account which is not allowed to use WinRM gets (any account but a domain administrator or the
      // built-in Administrator, by default), although Windows logs it on
      throw new WinrmError(
        'WINRM_AUTH_FAILED',
        `${host} refused the credentials of ${this.#credentials.username}: wrong user name or password, or account which is not allowed to use WinRM`,
        { host }
      )
    }
    if (answer.statusCode !== 200) {
      this.close()
      throw new WinrmError(
        'WINRM_PROTOCOL',
        `unexpected answer of ${host} to the authentication (HTTP ${answer.statusCode})`,
        { host }
      )
    }

    log.debug('authenticated', { host })
    this.#session = { ntlm, socket: answer.socket }
    return this.#session
  }

  async #exchange(
    headers: OutgoingHttpHeaders,
    body: Buffer,
    { signal, timeoutMs }: { readonly signal?: AbortSignal; readonly timeoutMs: number }
  ): Promise<HttpAnswer> {
    const req = request({
      agent: this.#agent,
      headers: { ...headers, 'Content-Length': body.length },
      host: this.#host,
      method: 'POST',
      path: WSMAN_PATH,
      port: this.#port,
      signal,
    })
    const answered = new Promise<HttpAnswer>((resolve, reject) => {
      req.once('error', reject)
      req.once('response', response => {
        // once the response has ended, it is no longer attached to its socket
        const { socket } = response
        const chunks: Buffer[] = []
        response.on('data', (chunk: Buffer) => chunks.push(chunk))
        response.once('error', reject)
        response.once('end', () =>
          resolve({
            statusCode: response.statusCode ?? 0,
            headers: response.headers,
            body: Buffer.concat(chunks),
            socket,
          })
        )
      })
    })
    req.end(body)
    try {
      return await pTimeout.call(answered, timeoutMs)
    } catch (error) {
      req.destroy()
      throw error
    }
  }

  #networkError(error: unknown, signal: AbortSignal | undefined): unknown {
    if (signal?.aborted === true) {
      return signal.reason
    }
    const reason = error instanceof Error ? error.message : String(error)
    return new WinrmError('WINRM_UNREACHABLE', `cannot reach ${this.url}: ${reason}`, {
      host: this.#host,
      cause: error,
    })
  }
}
