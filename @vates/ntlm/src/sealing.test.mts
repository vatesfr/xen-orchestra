import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  CLIENT_TO_SERVER_MESSAGES,
  EXPORTED_SESSION_KEY,
  SERVER_TO_CLIENT_MESSAGES,
  type OracleSealedMessage,
} from './oracle.fixture.mjs'
import { SealingContext } from './sealing.mjs'
import type { SealedMessage } from './types.mjs'

const BAD_SIGNATURE = { name: 'NtlmError', code: 'NTLM_BAD_SIGNATURE' }

function toSealedMessage(message: OracleSealedMessage): SealedMessage {
  return { signature: Buffer.from(message.signature, 'hex'), ciphertext: Buffer.from(message.ciphertext, 'hex') }
}

function toHex(sealed: SealedMessage): { signature: string; ciphertext: string } {
  return { signature: sealed.signature.toString('hex'), ciphertext: sealed.ciphertext.toString('hex') }
}

// Same inputs as the NTLMv2 example of MS-NLMP §4.2.4.4: session key 55…,
// message "Plaintext" in UTF-16. The expected values are the ones pyspnego
// computes (tests/generate-vectors.py, `ms_nlmp_4_2_4.client` and `.server`);
// they cover the derivation of the signing and sealing keys of each direction.
describe('SealingContext (MS-NLMP §4.2.4.4 inputs)', () => {
  const sessionKey = Buffer.alloc(16, 0x55)
  const plaintext = Buffer.from('Plaintext', 'utf16le')

  it('seals and signs a message of the client', () => {
    const sealed = new SealingContext(sessionKey, 'client-to-server').seal(plaintext)
    assert.deepEqual(toHex(sealed), {
      signature: '010000007fb38ec5c55d497600000000',
      ciphertext: '54e50165bf1936dc996020c1811b0f06fb5f',
    })
  })

  it('unseals and verifies a message of the server', () => {
    const unsealed = new SealingContext(sessionKey, 'server-to-client').unseal({
      signature: Buffer.from('01000000b298b847ce7c580700000000', 'hex'),
      ciphertext: Buffer.from('160871b730ba74e946c453d7465b54278dd0', 'hex'),
    })
    assert.deepEqual(unsealed, plaintext)
  })
})

// Consecutive messages of a pyspnego session (one of them empty): the RC4 key
// stream and the sequence number must carry on from one message to the next.
describe('SealingContext (pyspnego session)', () => {
  it('seals consecutive messages like the pyspnego initiator', () => {
    const context = new SealingContext(EXPORTED_SESSION_KEY, 'client-to-server')
    for (const message of CLIENT_TO_SERVER_MESSAGES) {
      const sealed = context.seal(Buffer.from(message.plaintext))
      assert.deepEqual(toHex(sealed), { signature: message.signature, ciphertext: message.ciphertext })
    }
  })

  it('unseals consecutive messages of the pyspnego acceptor', () => {
    const context = new SealingContext(EXPORTED_SESSION_KEY, 'server-to-client')
    for (const message of SERVER_TO_CLIENT_MESSAGES) {
      assert.equal(context.unseal(toSealedMessage(message)).toString(), message.plaintext)
    }
  })

  it('rejects a tampered signature', () => {
    const sealed = toSealedMessage(SERVER_TO_CLIENT_MESSAGES[0])
    sealed.signature[5] ^= 0x01
    const context = new SealingContext(EXPORTED_SESSION_KEY, 'server-to-client')
    assert.throws(() => context.unseal(sealed), BAD_SIGNATURE)
  })

  it('rejects a tampered ciphertext', () => {
    const sealed = toSealedMessage(SERVER_TO_CLIENT_MESSAGES[0])
    sealed.ciphertext[0] ^= 0x01
    const context = new SealingContext(EXPORTED_SESSION_KEY, 'server-to-client')
    assert.throws(() => context.unseal(sealed), BAD_SIGNATURE)
  })

  it('rejects a signature that is not 16 bytes long', () => {
    const { signature, ciphertext } = toSealedMessage(SERVER_TO_CLIENT_MESSAGES[0])
    const context = new SealingContext(EXPORTED_SESSION_KEY, 'server-to-client')
    assert.throws(() => context.unseal({ signature: signature.subarray(0, 15), ciphertext }), BAD_SIGNATURE)
  })

  it('rejects a message received out of order', () => {
    const context = new SealingContext(EXPORTED_SESSION_KEY, 'server-to-client')
    assert.throws(() => context.unseal(toSealedMessage(SERVER_TO_CLIENT_MESSAGES[1])), BAD_SIGNATURE)
  })

  it('rejects a message of the other direction', () => {
    const context = new SealingContext(EXPORTED_SESSION_KEY, 'server-to-client')
    assert.throws(() => context.unseal(toSealedMessage(CLIENT_TO_SERVER_MESSAGES[0])), BAD_SIGNATURE)
  })
})
