import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import type { SealedMessage } from '@vates/ntlm'

import {
  decodeEncryptedBody,
  encodeEncryptedBody,
  ENCRYPTED_CONTENT_TYPE,
  isEncryptedContentType,
  type SealingSession,
} from './encryption.mjs'
import { readFixture } from './fixtures.fixture.mjs'

interface SealedFixture {
  readonly contentType: string
  /** base64 of the HTTP body */
  readonly body: string
  readonly plaintext: string
  /** hex */
  readonly signature: string
  /** base64 */
  readonly ciphertext: string
}

// the request has been built by pywinrm, the response by Windows; the signatures and the ciphertexts have been cut out
// of the bodies by tests/capture-fixtures.py
const { request, response } = JSON.parse(readFixture('sealed-delete.json')) as {
  readonly request: SealedFixture
  readonly response: SealedFixture
}

/** A session which knows a single message: the session key of the capture has not been kept. */
function sessionOf({ plaintext, signature, ciphertext }: SealedFixture): SealingSession {
  const sealed = { signature: Buffer.from(signature, 'hex'), ciphertext: Buffer.from(ciphertext, 'base64') }
  return {
    wrap(actual) {
      assert.equal(actual.toString(), plaintext)
      return sealed
    },
    unwrap(actual) {
      assert.deepEqual(actual, sealed)
      return Buffer.from(plaintext)
    },
  }
}

/** Seals by flipping the bits, signs with the length of the message. */
const fakeSession: SealingSession = {
  wrap(plaintext) {
    const signature = Buffer.alloc(16)
    signature.writeUInt32LE(plaintext.length)
    return { signature, ciphertext: plaintext.map(byte => byte ^ 0xff) as Buffer }
  },
  unwrap({ signature, ciphertext }: SealedMessage) {
    assert.equal(signature.length, 16)
    assert.equal(signature.readUInt32LE(), ciphertext.length)
    return ciphertext.map(byte => byte ^ 0xff) as Buffer
  },
}

describe('encodeEncryptedBody()', () => {
  it('builds the same body as pywinrm', () => {
    const body = encodeEncryptedBody(sessionOf(request), Buffer.from(request.plaintext))

    assert.equal(body.toString('base64'), request.body)
    assert.equal(ENCRYPTED_CONTENT_TYPE, request.contentType)
  })

  it('announces the length of the message in bytes', () => {
    const body = encodeEncryptedBody(fakeSession, Buffer.from('é'))

    assert.match(body.toString('latin1'), /;Length=2\r\n/)
  })
})

describe('decodeEncryptedBody()', () => {
  it('reads the body of an answer of Windows', () => {
    assert.equal(isEncryptedContentType(response.contentType), true)

    const plaintext = decodeEncryptedBody(sessionOf(response), Buffer.from(response.body, 'base64'))

    assert.equal(plaintext.toString(), response.plaintext)
  })

  it('reads a message whose ciphertext contains the boundary', () => {
    const plaintext = Buffer.from('--Encrypted Boundary\r\n--Encrypted Boundary--\r\n').map(
      byte => byte ^ 0xff
    ) as Buffer

    assert.deepEqual(decodeEncryptedBody(fakeSession, encodeEncryptedBody(fakeSession, plaintext)), plaintext)
  })

  it('refuses a body made of several parts', () => {
    // Windows answers a single part with NTLM; the last of several parts could be dropped on the way
    const parts = ['<first/>', '<second/>'].map(part => encodeEncryptedBody(fakeSession, Buffer.from(part)))
    const trailerLength = '--Encrypted Boundary--\r\n'.length
    const body = Buffer.concat([parts[0].subarray(0, -trailerLength), parts[1]])

    assert.throws(() => decodeEncryptedBody(fakeSession, body), /final boundary expected/)
  })

  it('refuses a malformed body', () => {
    const body = Buffer.from(response.body, 'base64')
    const session = sessionOf(response)

    assert.throws(() => decodeEncryptedBody(session, body.subarray(0, -30)), /truncated/)
    assert.throws(() => decodeEncryptedBody(session, body.subarray(0, -2)), /final boundary expected/)
    assert.throws(() => decodeEncryptedBody(session, Buffer.concat([body, Buffer.from('more')])), /unexpected bytes/)
    assert.throws(() => decodeEncryptedBody(session, Buffer.from(response.plaintext)), /boundary expected at offset 0/)
    assert.throws(() => decodeEncryptedBody(session, Buffer.from('--Encrypted Boundary\r\n')), /part header expected/)
  })
})

describe('isEncryptedContentType()', () => {
  it('is false for a cleartext answer', () => {
    assert.equal(isEncryptedContentType('application/soap+xml;charset=UTF-8'), false)
    assert.equal(isEncryptedContentType(undefined), false)
  })
})
