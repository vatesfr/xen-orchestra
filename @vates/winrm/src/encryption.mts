import type { SealedMessage } from '@vates/ntlm'

// Framing of an HTTP body sealed by the authentication session, see
// [MS-WSMV] 2.2.9.1.1 "Negotiate" (Encrypted Message Types).

const PROTOCOL = 'application/HTTP-SPNEGO-session-encrypted'
const BOUNDARY = '--Encrypted Boundary'

export const ENCRYPTED_CONTENT_TYPE = `multipart/encrypted;protocol="${PROTOCOL}";boundary="Encrypted Boundary"`

const BOUNDARY_LINE = Buffer.from(`${BOUNDARY}\r\n`)
const DATA_HEADER = Buffer.from('\tContent-Type: application/octet-stream\r\n')
const TRAILER = Buffer.from(`${BOUNDARY}--\r\n`)

/** The part of an `NtlmClient` used here */
export interface SealingSession {
  wrap(plaintext: Buffer): SealedMessage
  unwrap(sealed: SealedMessage): Buffer
}

export function isEncryptedContentType(contentType: string | undefined): boolean {
  return contentType?.includes(`protocol="${PROTOCOL}"`) === true
}

/** Seals `plaintext` (a SOAP envelope) into the body of a request; must be sent exactly once. */
export function encodeEncryptedBody(session: SealingSession, plaintext: Buffer): Buffer {
  const { signature, ciphertext } = session.wrap(plaintext)
  const signatureLength = Buffer.alloc(4)
  signatureLength.writeUInt32LE(signature.length)
  return Buffer.concat([
    BOUNDARY_LINE,
    Buffer.from(
      `\tContent-Type: ${PROTOCOL}\r\n` +
        `\tOriginalContent: type=application/soap+xml;charset=UTF-8;Length=${plaintext.length}\r\n`
    ),
    BOUNDARY_LINE,
    DATA_HEADER,
    signatureLength,
    signature,
    ciphertext,
    TRAILER,
  ])
}

/**
 * Unseals the body of an answer: a single sealed message, which is what Windows
 * sends with NTLM whatever the size (several parts, each one valid, would let
 * somebody on the path drop the last ones).
 *
 * The ciphertext is not searched for the boundary (it may contain it): its
 * length is the one of the plaintext, which is announced.
 */
export function decodeEncryptedBody(session: SealingSession, body: Buffer): Buffer {
  let offset = 0
  const skip = (expected: Buffer, what: string): void => {
    if (!body.subarray(offset, offset + expected.length).equals(expected)) {
      throw new Error(`malformed encrypted body: ${what} expected at offset ${offset}`)
    }
    offset += expected.length
  }

  skip(BOUNDARY_LINE, 'boundary')
  const headerEnd = body.indexOf(BOUNDARY_LINE, offset)
  const header = body.toString('latin1', offset, Math.max(headerEnd, offset))
  const length = /^\s*OriginalContent:.*\bLength=(\d+)\s*$/m.exec(header)?.[1]
  if (length === undefined || !header.includes(PROTOCOL)) {
    throw new Error(`malformed encrypted body: part header expected at offset ${offset}`)
  }
  offset = headerEnd
  skip(BOUNDARY_LINE, 'boundary')
  skip(DATA_HEADER, 'data header')

  if (offset + 4 > body.length) {
    throw new Error(`malformed encrypted body: truncated at offset ${offset}`)
  }
  const signatureStart = offset + 4
  const signatureEnd = signatureStart + body.readUInt32LE(offset)
  const ciphertextEnd = signatureEnd + Number(length)
  if (ciphertextEnd > body.length) {
    throw new Error(`malformed encrypted body: truncated at offset ${offset}`)
  }
  offset = ciphertextEnd
  skip(TRAILER, 'final boundary')
  if (offset !== body.length) {
    throw new Error(`malformed encrypted body: ${body.length - offset} unexpected bytes after the final boundary`)
  }

  return session.unwrap({
    signature: body.subarray(signatureStart, signatureEnd),
    ciphertext: body.subarray(signatureEnd, ciphertextEnd),
  })
}
