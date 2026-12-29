import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { NtlmClient } from './index.mjs'
import { CHALLENGE_MESSAGE, FULL_HANDSHAKE, NEGOTIATE_MESSAGE } from './oracle.fixture.mjs'

// The cryptography is checked against pyspnego in authenticate.test.mts and
// sealing.test.mts (fixed random values) and in NtlmClient.integ.mts (real
// handshake): here, only what the class adds, the ordering of the calls.

const INVALID_STATE = { name: 'NtlmError', code: 'NTLM_INVALID_STATE' }

function createClient(): NtlmClient {
  return new NtlmClient(FULL_HANDSHAKE.credentials, FULL_HANDSHAKE.options)
}

function authenticate(client: NtlmClient): Buffer {
  client.createNegotiateMessage()
  return client.createAuthenticateMessage(CHALLENGE_MESSAGE)
}

function createAuthenticatedClient(): NtlmClient {
  const client = createClient()
  authenticate(client)
  return client
}

describe('NtlmClient', () => {
  it('creates the NEGOTIATE message of pyspnego', () => {
    assert.equal(createClient().createNegotiateMessage().toString('hex'), NEGOTIATE_MESSAGE.toString('hex'))
  })

  it('creates the AUTHENTICATE message of pyspnego, random values aside', () => {
    const message = authenticate(createClient())
    const expected = FULL_HANDSHAKE.authenticateMessage
    assert.equal(message.length, expected.length)

    // descriptors of the fields, negotiated flags, version
    const fixedPartEnd = 72
    // after the MIC, the LM response, the NTProofStr, the timestamp and the client challenge
    const targetInfoOffset = 152
    // before the encrypted random session key
    const lastFieldOffset = message.length - 16

    assert.deepEqual(message.subarray(0, fixedPartEnd), expected.subarray(0, fixedPartEnd))
    assert.deepEqual(
      message.subarray(targetInfoOffset, lastFieldOffset),
      expected.subarray(targetInfoOffset, lastFieldOffset)
    )
  })

  it('uses new random values for each authentication', () => {
    const firstMessage = authenticate(createClient())
    const secondMessage = authenticate(createClient())
    assert.notDeepEqual(firstMessage, secondMessage)
  })

  it('wraps messages once authenticated, with increasing sequence numbers', () => {
    const client = createAuthenticatedClient()
    const plaintext = Buffer.from('message')

    const first = client.wrap(plaintext)
    const second = client.wrap(plaintext)

    assert.equal(first.signature.length, 16)
    assert.equal(first.signature.readUInt32LE(12), 0)
    assert.equal(second.signature.readUInt32LE(12), 1)
    assert.equal(first.ciphertext.length, plaintext.length)
    assert.notDeepEqual(first.ciphertext, plaintext)
    assert.notDeepEqual(second.ciphertext, first.ciphertext)
  })

  it('refuses to create the NEGOTIATE message twice', () => {
    const client = createClient()
    client.createNegotiateMessage()
    assert.throws(() => client.createNegotiateMessage(), INVALID_STATE)
  })

  it('refuses to create the AUTHENTICATE message before the NEGOTIATE message', () => {
    assert.throws(() => createClient().createAuthenticateMessage(CHALLENGE_MESSAGE), INVALID_STATE)
  })

  it('refuses to create the AUTHENTICATE message twice', () => {
    const client = createAuthenticatedClient()
    assert.throws(() => client.createAuthenticateMessage(CHALLENGE_MESSAGE), INVALID_STATE)
    assert.throws(() => client.createNegotiateMessage(), INVALID_STATE)
  })

  it('refuses to wrap or unwrap before the AUTHENTICATE message', () => {
    const client = createClient()
    const sealed = { signature: Buffer.alloc(16), ciphertext: Buffer.alloc(4) }

    assert.throws(() => client.wrap(Buffer.from('message')), INVALID_STATE)
    assert.throws(() => client.unwrap(sealed), INVALID_STATE)

    client.createNegotiateMessage()
    assert.throws(() => client.wrap(Buffer.from('message')), INVALID_STATE)
    assert.throws(() => client.unwrap(sealed), INVALID_STATE)
  })

  it('has no session after a refused challenge, and accepts another one', () => {
    const client = createClient()
    client.createNegotiateMessage()

    assert.throws(() => client.createAuthenticateMessage(Buffer.from('not a challenge')), {
      name: 'NtlmError',
      code: 'NTLM_INVALID_CHALLENGE',
    })
    assert.throws(() => client.wrap(Buffer.from('message')), INVALID_STATE)

    client.createAuthenticateMessage(CHALLENGE_MESSAGE)
    assert.equal(client.wrap(Buffer.from('message')).signature.length, 16)
  })
})
