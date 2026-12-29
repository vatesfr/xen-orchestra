import type { NtlmCredentials } from '@vates/ntlm'
import { createLogger } from '@xen-orchestra/log'

import { decodeClixml } from './clixml.mjs'
import { HttpTransport, type PostAnswer } from './HttpTransport.mjs'
import { encodeScript, POWERSHELL_ARGUMENTS, POWERSHELL_COMMAND } from './script.mjs'
import { WinrmError } from './WinrmError.mjs'
import {
  buildCommand,
  buildCreateShell,
  buildDeleteShell,
  buildReceive,
  buildSend,
  parseCommandResponse,
  parseCreateShellResponse,
  parseFault,
  parseReceiveResponse,
  WSMAN_FAULT_OPERATION_TIMEOUT,
  type ReceivedOutput,
} from './wsman.mjs'

const log = createLogger('vates:winrm')

const DEFAULT_PORT = 5985

/** How long the server waits for the output of a command before answering a Receive with a timeout fault */
const OPERATION_TIMEOUT_SECONDS = 20
/** How long the answer of the server is waited for: it must exceed the operation timeout */
const REQUEST_TIMEOUT_MS = (OPERATION_TIMEOUT_SECONDS + 10) * 1000
/** How long the deletion of the shell may take, authentication of a new connection included */
const CLEANUP_TIMEOUT_MS = 10_000

const WSMAN_FAULT_ACCESS_DENIED = 5

export interface PowerShellResult {
  readonly exitCode: number
  readonly stdout: string
  readonly stderr: string
}

export interface PowerShellHost {
  runPowerShell(script: string, options?: { readonly signal?: AbortSignal }): Promise<PowerShellResult>
}

export interface WinrmClientOptions {
  readonly host: string
  /** default: 5985 (HTTP) */
  readonly port?: number
  /** `user`, `DOMAIN\user` or `user@domain` */
  readonly username: string
  readonly password: string
}

/**
 * `DOMAIN\user` is split, a local account (`.\user`) has no domain; a user
 * principal name (`user@domain`) is the user name as is.
 */
export function parseUsername(username: string): Pick<NtlmCredentials, 'username' | 'domain'> {
  const separator = username.indexOf('\\')
  if (separator === -1) {
    return { username }
  }
  const domain = username.slice(0, separator)
  return { username: username.slice(separator + 1), domain: domain === '.' ? undefined : domain }
}

interface OperationOptions {
  readonly signal?: AbortSignal
  readonly retryOnStaleConnection?: boolean
}

/** Runs PowerShell scripts on a Windows host over WinRM (HTTP, NTLM, sealed messages). */
export class WinrmClient implements PowerShellHost {
  readonly #transport: HttpTransport
  /** settles when the running and the waiting calls are over; never rejects */
  #queue: Promise<void> = Promise.resolve()

  constructor({ host, port = DEFAULT_PORT, username, password }: WinrmClientOptions) {
    this.#transport = new HttpTransport({ host, port, credentials: { ...parseUsername(username), password } })
  }

  /**
   * Runs `script` with Windows PowerShell and waits for its end. The calls of
   * a client run one after the other.
   *
   * A non-zero exit code is not an error. Aborting `signal` terminates the
   * script and rejects with the reason of the abort.
   */
  async runPowerShell(script: string, { signal }: { readonly signal?: AbortSignal } = {}): Promise<PowerShellResult> {
    const previous = this.#queue
    const result = (async () => {
      await waitFor(previous, signal)
      return await this.#run(script, signal)
    })()
    this.#queue = previous.then(() => result.then(noop, noop))
    return result
  }

  /** Waits for the running calls, then closes the connection. */
  async close(): Promise<void> {
    await this.#queue
    this.#transport.close()
  }

  async #run(script: string, signal: AbortSignal | undefined): Promise<PowerShellResult> {
    const endpoint = { to: this.#transport.url, operationTimeoutSeconds: OPERATION_TIMEOUT_SECONDS }
    // the first message of a call is the one which may find the connection closed by the server
    const shellId = await this.#operation(buildCreateShell(endpoint), parseCreateShellResponse, {
      signal,
      retryOnStaleConnection: true,
    })
    const shell = { ...endpoint, shellId }
    try {
      const commandId = await this.#operation(
        buildCommand(shell, { command: POWERSHELL_COMMAND, args: POWERSHELL_ARGUMENTS }),
        parseCommandResponse,
        { signal }
      )
      const command = { ...shell, commandId }

      const chunks = encodeScript(script)
      for (const [index, data] of chunks.entries()) {
        await this.#operation(buildSend(command, { data, end: index === chunks.length - 1 }), noop, { signal })
      }

      const stdout: Buffer[] = []
      const stderr: Buffer[] = []
      for (;;) {
        let output: ReceivedOutput
        try {
          output = await this.#operation(buildReceive(command), parseReceiveResponse, { signal })
        } catch (error) {
          if (error instanceof WinrmError && error.fault?.wsmanCode === WSMAN_FAULT_OPERATION_TIMEOUT) {
            // the script is still running and wrote nothing meanwhile
            continue
          }
          throw error
        }
        stdout.push(output.stdout)
        stderr.push(output.stderr)
        if (output.exitCode !== undefined) {
          return {
            exitCode: output.exitCode,
            // decoded once complete: a character may be split between two answers
            stdout: Buffer.concat(stdout).toString(),
            stderr: decodeClixml(Buffer.concat(stderr).toString()),
          }
        }
      }
    } finally {
      // terminates the script if it is still running; best effort: the server closes the shell by itself once it no
      // longer receives requests for it
      try {
        await this.#operation(buildDeleteShell(shell), noop, { signal: AbortSignal.timeout(CLEANUP_TIMEOUT_MS) })
      } catch (error) {
        log.warn('cannot delete the shell', { host: this.#transport.host, shellId, error })
      }
    }
  }

  /** Sends a request and reads its answer; throws the fault when the answer is one. */
  async #operation<T>(envelope: string, parse: (answer: string) => T, options: OperationOptions): Promise<T> {
    const answer = await this.#transport.post(envelope, { ...options, timeoutMs: REQUEST_TIMEOUT_MS })
    return readAnswer(this.#transport.host, answer, parse)
  }
}

/** What the answer to an operation contains, or the error it is. */
export function readAnswer<T>(host: string, { statusCode, body }: PostAnswer, parse: (answer: string) => T): T {
  if (statusCode === 200) {
    try {
      return parse(body)
    } catch (error) {
      throw new WinrmError('WINRM_PROTOCOL', `unexpected answer of ${host}`, { host, cause: error })
    }
  }
  const fault = parseFault(body)
  if (fault === undefined) {
    throw new WinrmError('WINRM_PROTOCOL', `unexpected answer of ${host} (HTTP ${statusCode})`, { host })
  }
  // a member of the Remote Management Users group who is not an administrator
  throw fault.wsmanCode === WSMAN_FAULT_ACCESS_DENIED
    ? new WinrmError('WINRM_ACCESS_DENIED', `${host} denied the access: ${fault.message}`, { host, fault })
    : new WinrmError('WINRM_FAULT', `${host}: ${fault.message} (${fault.code})`, { host, fault })
}

function noop(): void {}

/** Waits for `promise` unless `signal` is aborted first. */
function waitFor(promise: Promise<void>, signal: AbortSignal | undefined): Promise<void> {
  if (signal === undefined) {
    return promise
  }
  return new Promise<void>((resolve, reject) => {
    const onAbort = (): void => reject(signal.reason)
    if (signal.aborted) {
      return onAbort()
    }
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, reject)
  })
}
