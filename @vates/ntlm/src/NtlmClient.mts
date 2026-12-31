import { randomBytes } from 'node:crypto'

import { createAuthenticateMessage } from './authenticate.mjs'
import { encodeNegotiateMessage } from './messages.mjs'
import { NtlmError } from './NtlmError.mjs'
import { SealingContext } from './sealing.mjs'
import type { NtlmClientOptions, NtlmCredentials, SealedMessage } from './types.mjs'

const CLIENT_CHALLENGE_LENGTH = 8
const SESSION_KEY_LENGTH = 16

interface Session {
  readonly clientToServer: SealingContext
  readonly serverToClient: SealingContext
}

/**
 * One NTLMv2 authentication, then the session security of the authenticated
 * connection. Not reusable: create one instance per connection.
 */
export class NtlmClient {
  readonly #credentials: NtlmCredentials
  readonly #options: NtlmClientOptions
  #negotiateMessage: Buffer | undefined
  #session: Session | undefined

  constructor(credentials: NtlmCredentials, options: NtlmClientOptions = {}) {
    this.#credentials = credentials
    this.#options = options
  }

  /** First message of the handshake (type 1). */
  createNegotiateMessage(): Buffer {
    if (this.#negotiateMessage !== undefined) {
      throw new NtlmError('NTLM_INVALID_STATE', 'the NEGOTIATE message has already been created')
    }
    this.#negotiateMessage = encodeNegotiateMessage()
    return this.#negotiateMessage
  }

  /**
   * Answer (type 3) to the CHALLENGE message of the server (type 2). The
   * session keys exist once it has returned; whether the server accepted the
   * credentials is only known from its answer to this message.
   */
  createAuthenticateMessage(challengeMessage: Buffer): Buffer {
    if (this.#negotiateMessage === undefined) {
      throw new NtlmError('NTLM_INVALID_STATE', 'the NEGOTIATE message must be created before the AUTHENTICATE message')
    }
    if (this.#session !== undefined) {
      throw new NtlmError('NTLM_INVALID_STATE', 'the AUTHENTICATE message has already been created')
    }

    const exportedSessionKey = randomBytes(SESSION_KEY_LENGTH)
    const authenticateMessage = createAuthenticateMessage({
      credentials: this.#credentials,
      options: this.#options,
      negotiateMessage: this.#negotiateMessage,
      challengeMessage,
      clientChallenge: randomBytes(CLIENT_CHALLENGE_LENGTH),
      exportedSessionKey,
    })
    this.#session = {
      clientToServer: new SealingContext(exportedSessionKey, 'client-to-server'),
      serverToClient: new SealingContext(exportedSessionKey, 'server-to-client'),
    }
    return authenticateMessage
  }

  /** Seal and sign a message for the server. Messages must be sent in the order they are wrapped. */
  wrap(plaintext: Buffer): SealedMessage {
    return this.#getSession().clientToServer.seal(plaintext)
  }

  /**
   * Unseal a message of the server and verify its signature. Messages must be
   * unwrapped in the order they are received. Throws on a bad signature, after
   * which the session is out of sync and must be dropped.
   */
  unwrap(sealed: SealedMessage): Buffer {
    return this.#getSession().serverToClient.unseal(sealed)
  }

  #getSession(): Session {
    if (this.#session === undefined) {
      throw new NtlmError('NTLM_INVALID_STATE', 'no session: the AUTHENTICATE message has not been created')
    }
    return this.#session
  }
}
