import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

// the sealing of NTLM itself, to write what a server would answer: `NtlmClient` only gives the side of the client
import { SealingContext } from '@vates/ntlm/dist/sealing.mjs'

import { encodeEncryptedBody, ENCRYPTED_CONTENT_TYPE, type SealingSession } from './encryption.mjs'
import { readFixture } from './fixtures.fixture.mjs'
import { openAnswer } from './HttpTransport.mjs'
import { WinrmError } from './WinrmError.mjs'

const HOST = 'hyperv.example.org'
const SOAP_CONTENT_TYPE = 'application/soap+xml;charset=UTF-8'

// answers of a Windows Server 2022, in clear
const response = readFixture('receive-response.xml')
const fault = readFixture('receive-timeout-response.xml')

/** Both ends of a session: what the client unseals, and the body of an answer as the server seals it. */
function createSession(sessionKey: Buffer = Buffer.alloc(16, 0x2a)): {
  client: SealingSession
  seal: (plaintext: string) => Buffer
} {
  const fromClient = new SealingContext(sessionKey, 'client-to-server')
  const toClient = new SealingContext(sessionKey, 'server-to-client')
  const serverSeals = new SealingContext(sessionKey, 'server-to-client')
  const unused = (): never => assert.fail('not used')
  return {
    client: { wrap: plaintext => fromClient.seal(plaintext), unwrap: sealed => toClient.unseal(sealed) },
    seal: plaintext =>
      encodeEncryptedBody({ wrap: message => serverSeals.seal(message), unwrap: unused }, Buffer.from(plaintext)),
  }
}

function isProtocolError(message: RegExp, causeCode?: string) {
  return (error: unknown): boolean => {
    assert.ok(error instanceof WinrmError)
    assert.equal(error.code, 'WINRM_PROTOCOL')
    assert.equal(error.host, HOST)
    assert.match(error.message, message)
    assert.equal((error.cause as { code?: string } | undefined)?.code, causeCode)
    return true
  }
}

describe('openAnswer()', () => {
  it('accepts a sealed 200', () => {
    const { client, seal } = createSession()

    const answer = { statusCode: 200, contentType: ENCRYPTED_CONTENT_TYPE, body: seal(response) }

    assert.equal(openAnswer(client, HOST, answer), response)
  })

  it('accepts a sealed fault', () => {
    const { client, seal } = createSession()

    const answer = { statusCode: 500, contentType: ENCRYPTED_CONTENT_TYPE, body: seal(fault) }

    assert.equal(openAnswer(client, HOST, answer), fault)
  })

  it('refuses a cleartext 200', () => {
    const { client } = createSession()

    for (const body of [response, '']) {
      for (const contentType of [SOAP_CONTENT_TYPE, undefined]) {
        assert.throws(
          () => openAnswer(client, HOST, { statusCode: 200, contentType, body: Buffer.from(body) }),
          isProtocolError(/^unencrypted answer of hyperv\.example\.org refused \(HTTP 200\)$/)
        )
      }
    }
  })

  it('refuses a cleartext fault', () => {
    // it could make the client wait for the output of a script again, after having swallowed a piece of it
    const { client } = createSession()

    assert.throws(
      () => openAnswer(client, HOST, { statusCode: 500, contentType: SOAP_CONTENT_TYPE, body: Buffer.from(fault) }),
      isProtocolError(/^unencrypted answer of hyperv\.example\.org refused \(HTTP 500\)$/)
    )
  })

  it('refuses a cleartext redirection', () => {
    const { client } = createSession()

    assert.throws(
      () => openAnswer(client, HOST, { statusCode: 302, contentType: undefined, body: Buffer.alloc(0) }),
      isProtocolError(/unencrypted answer .* refused \(HTTP 302\)/)
    )
  })

  it('lets through an error without a body, as the 413 of Windows to a message which is too large', () => {
    const { client } = createSession()

    assert.equal(openAnswer(client, HOST, { statusCode: 413, contentType: undefined, body: Buffer.alloc(0) }), '')
  })

  it('refuses a sealed answer which has been tampered with', () => {
    const body = createSession().seal(response)
    const open = (answerBody: Buffer): string =>
      openAnswer(createSession().client, HOST, {
        statusCode: 200,
        contentType: ENCRYPTED_CONTENT_TYPE,
        body: answerBody,
      })
    const flipBit = (offset: number): Buffer => {
      const tampered = Buffer.from(body)
      tampered[offset] ^= 0x01
      return tampered
    }
    const lastCiphertextByte = body.length - '--Encrypted Boundary--\r\n'.length - 1
    const firstCiphertextByte = lastCiphertextByte - (response.length - 1)

    // the signature, then the ciphertext
    for (const offset of [firstCiphertextByte - 16, firstCiphertextByte - 1, firstCiphertextByte, lastCiphertextByte]) {
      assert.throws(
        () => open(flipBit(offset)),
        isProtocolError(/^cannot decrypt the answer of hyperv\.example\.org$/, 'NTLM_BAD_SIGNATURE'),
        `byte ${offset}`
      )
    }
    // the last digit of the announced length of the message
    assert.throws(
      () => open(flipBit(body.indexOf('\r\n', body.indexOf('Length=')) - 1)),
      isProtocolError(/^cannot decrypt the answer/)
    )
    // the same body, as sealed
    assert.equal(open(body), response)
  })

  it('refuses a sealed answer which is played again', () => {
    const { client, seal } = createSession()
    const answer = { statusCode: 200, contentType: ENCRYPTED_CONTENT_TYPE, body: seal(response) }
    openAnswer(client, HOST, answer)

    assert.throws(
      () => openAnswer(client, HOST, answer),
      isProtocolError(/^cannot decrypt the answer/, 'NTLM_BAD_SIGNATURE')
    )
  })

  it('refuses the sealed answer of another session', () => {
    const body = createSession(Buffer.alloc(16, 0x2b)).seal(response)

    assert.throws(
      () => openAnswer(createSession().client, HOST, { statusCode: 200, contentType: ENCRYPTED_CONTENT_TYPE, body }),
      isProtocolError(/^cannot decrypt the answer/, 'NTLM_BAD_SIGNATURE')
    )
  })

  it('refuses a body which is announced as sealed but is not', () => {
    const { client } = createSession()

    assert.throws(
      () =>
        openAnswer(client, HOST, { statusCode: 200, contentType: ENCRYPTED_CONTENT_TYPE, body: Buffer.from(response) }),
      isProtocolError(/^cannot decrypt the answer/)
    )
  })
})
