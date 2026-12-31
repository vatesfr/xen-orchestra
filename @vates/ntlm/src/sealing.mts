// NTLM session security with the extended session security, 128-bit keys and
// key exchange (MS-NLMP §3.4): the only variant this package negotiates.

import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

import { NtlmError } from './NtlmError.mjs'
import { Rc4 } from './Rc4.mjs'
import type { SealedMessage } from './types.mjs'

export type SealingDirection = 'client-to-server' | 'server-to-client'

const SIGNATURE_LENGTH = 16
const SIGNATURE_VERSION = 1
const SIGNATURE_CHECKSUM_OFFSET = 4
const SIGNATURE_SEQUENCE_NUMBER_OFFSET = 12
const CHECKSUM_LENGTH = 8

/** SIGNKEY and SEALKEY (MS-NLMP §3.4.5.2, §3.4.5.3); the magic constants include their final NUL. */
function deriveKey(exportedSessionKey: Buffer, direction: SealingDirection, usage: 'signing' | 'sealing'): Buffer {
  return createHash('md5')
    .update(exportedSessionKey)
    .update(`session key to ${direction} ${usage} key magic constant\0`, 'latin1')
    .digest()
}

/**
 * Seals or unseals the messages of one direction of a session. Stateful: the
 * RC4 key stream and the sequence number run over the whole session, so the
 * messages must be handled exactly once and in the order they are sent.
 */
export class SealingContext {
  readonly #signingKey: Buffer
  readonly #cipher: Rc4
  #sequenceNumber = 0

  constructor(exportedSessionKey: Buffer, direction: SealingDirection) {
    this.#signingKey = deriveKey(exportedSessionKey, direction, 'signing')
    this.#cipher = new Rc4(deriveKey(exportedSessionKey, direction, 'sealing'))
  }

  seal(plaintext: Buffer): SealedMessage {
    // the message uses the key stream before its signature does
    const ciphertext = this.#cipher.update(plaintext)
    const signature = this.#sign(plaintext)
    return { signature, ciphertext }
  }

  /** Throws when the signature does not match; the context is then out of sync and must be dropped. */
  unseal(sealed: SealedMessage): Buffer {
    const plaintext = this.#cipher.update(sealed.ciphertext)
    const expectedSignature = this.#sign(plaintext)
    const isSignatureValid =
      sealed.signature.length === SIGNATURE_LENGTH && timingSafeEqual(sealed.signature, expectedSignature)
    if (!isSignatureValid) {
      throw new NtlmError('NTLM_BAD_SIGNATURE', 'the signature of the sealed message does not match')
    }
    return plaintext
  }

  /** NTLMSSP_MESSAGE_SIGNATURE (MS-NLMP §2.2.2.9.2): version, encrypted checksum, sequence number. */
  #sign(plaintext: Buffer): Buffer {
    const signature = Buffer.alloc(SIGNATURE_LENGTH)
    signature.writeUInt32LE(SIGNATURE_VERSION, 0)
    signature.writeUInt32LE(this.#sequenceNumber, SIGNATURE_SEQUENCE_NUMBER_OFFSET)
    this.#sequenceNumber++

    const sequenceNumber = signature.subarray(SIGNATURE_SEQUENCE_NUMBER_OFFSET)
    const digest = createHmac('md5', this.#signingKey).update(sequenceNumber).update(plaintext).digest()
    const checksum = this.#cipher.update(digest.subarray(0, CHECKSUM_LENGTH))
    checksum.copy(signature, SIGNATURE_CHECKSUM_OFFSET)

    return signature
  }
}
