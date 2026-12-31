// Wire format of the three NTLM messages (MS-NLMP §2.2.1), client side only.
// All integers are little-endian. A variable-length field is described in the
// fixed part of a message by { length: u16, maxLength: u16, offset: u32 } and
// stored in the payload that follows.

import { NtlmError } from './NtlmError.mjs'

const SIGNATURE = Buffer.from('NTLMSSP\0', 'latin1')

const MESSAGE_TYPE_NEGOTIATE = 1
const MESSAGE_TYPE_CHALLENGE = 2
const MESSAGE_TYPE_AUTHENTICATE = 3

/** NEGOTIATE flags (MS-NLMP §2.2.2.5), only the ones this client sends or checks. */
export const NegotiateFlag = {
  UNICODE: 0x00000001,
  OEM: 0x00000002,
  REQUEST_TARGET: 0x00000004,
  SIGN: 0x00000010,
  SEAL: 0x00000020,
  NTLM: 0x00000200,
  ALWAYS_SIGN: 0x00008000,
  TARGET_TYPE_DOMAIN: 0x00010000,
  TARGET_TYPE_SERVER: 0x00020000,
  TARGET_TYPE_SHARE: 0x00040000,
  EXTENDED_SESSION_SECURITY: 0x00080000,
  TARGET_INFO: 0x00800000,
  VERSION: 0x02000000,
  KEY_128: 0x20000000,
  KEY_EXCH: 0x40000000,
  KEY_56: 0x80000000,
} as const

/** What the client offers in its NEGOTIATE message (same set as pyspnego and, LM key aside, Windows). */
export const OFFERED_FLAGS =
  (NegotiateFlag.UNICODE |
    NegotiateFlag.OEM |
    NegotiateFlag.REQUEST_TARGET |
    NegotiateFlag.SIGN |
    NegotiateFlag.SEAL |
    NegotiateFlag.NTLM |
    NegotiateFlag.ALWAYS_SIGN |
    NegotiateFlag.EXTENDED_SESSION_SECURITY |
    NegotiateFlag.VERSION |
    NegotiateFlag.KEY_128 |
    NegotiateFlag.KEY_EXCH |
    NegotiateFlag.KEY_56) >>>
  0

// VERSION structure (MS-NLMP §2.2.2.10): debug information the peer must ignore.
// No product version, NTLMSSP_REVISION_W2K3 (0x0f).
const VERSION = Buffer.from('000000000000000f', 'hex')

const NEGOTIATE_LENGTH = 40

const CHALLENGE_MIN_LENGTH = 48
const CHALLENGE_FLAGS_OFFSET = 20
const CHALLENGE_SERVER_CHALLENGE_OFFSET = 24
const CHALLENGE_TARGET_INFO_FIELD_OFFSET = 40

const AUTHENTICATE_FIRST_FIELD_OFFSET = 12
const AUTHENTICATE_FLAGS_OFFSET = 60
const AUTHENTICATE_VERSION_OFFSET = 64
/** Where the 16-byte MIC is in an AUTHENTICATE message. */
export const AUTHENTICATE_MIC_OFFSET = 72
const AUTHENTICATE_PAYLOAD_OFFSET = 88

const FIELD_LENGTH = 8

/** AV pair identifiers (MS-NLMP §2.2.2.1), only the ones this client reads or writes. */
export const AvId = {
  EOL: 0,
  FLAGS: 6,
  TIMESTAMP: 7,
  TARGET_NAME: 9,
} as const

const AV_PAIR_HEADER_LENGTH = 4

export interface AvPair {
  readonly id: number
  readonly value: Buffer
}

export interface ChallengeMessage {
  readonly flags: number
  /** 8 bytes */
  readonly serverChallenge: Buffer
  /** AV pairs of the target info, without the terminating `MsvAvEOL` */
  readonly targetInfo: readonly AvPair[]
}

export interface AuthenticateFields {
  readonly flags: number
  readonly lmChallengeResponse: Buffer
  readonly ntChallengeResponse: Buffer
  readonly domain: string
  readonly username: string
  readonly workstation: string
  readonly encryptedRandomSessionKey: Buffer
}

function writeField(message: Buffer, fieldOffset: number, length: number, payloadOffset: number): void {
  message.writeUInt16LE(length, fieldOffset)
  message.writeUInt16LE(length, fieldOffset + 2)
  message.writeUInt32LE(payloadOffset, fieldOffset + 4)
}

function writeHeader(message: Buffer, messageType: number): void {
  SIGNATURE.copy(message)
  message.writeUInt32LE(messageType, SIGNATURE.length)
}

function invalidChallenge(reason: string): NtlmError {
  return new NtlmError('NTLM_INVALID_CHALLENGE', `invalid NTLM CHALLENGE message: ${reason}`)
}

/** NEGOTIATE message (type 1): the offered flags, no domain, no workstation. */
export function encodeNegotiateMessage(): Buffer {
  const message = Buffer.alloc(NEGOTIATE_LENGTH)
  writeHeader(message, MESSAGE_TYPE_NEGOTIATE)
  message.writeUInt32LE(OFFERED_FLAGS, 12)
  writeField(message, 16, 0, NEGOTIATE_LENGTH) // DomainName
  writeField(message, 24, 0, NEGOTIATE_LENGTH) // Workstation
  VERSION.copy(message, 32)
  return message
}

export function decodeAvPairs(targetInfo: Buffer): AvPair[] {
  const pairs: AvPair[] = []
  let offset = 0
  while (offset < targetInfo.length) {
    const valueOffset = offset + AV_PAIR_HEADER_LENGTH
    if (valueOffset > targetInfo.length) {
      throw invalidChallenge('truncated AV pair')
    }
    const id = targetInfo.readUInt16LE(offset)
    const valueEnd = valueOffset + targetInfo.readUInt16LE(offset + 2)
    if (valueEnd > targetInfo.length) {
      throw invalidChallenge('truncated AV pair')
    }
    if (id === AvId.EOL) {
      break
    }
    pairs.push({ id, value: targetInfo.subarray(valueOffset, valueEnd) })
    offset = valueEnd
  }
  return pairs
}

export function encodeAvPairs(pairs: readonly AvPair[]): Buffer {
  const chunks: Buffer[] = []
  for (const { id, value } of pairs) {
    const header = Buffer.alloc(AV_PAIR_HEADER_LENGTH)
    header.writeUInt16LE(id, 0)
    header.writeUInt16LE(value.length, 2)
    chunks.push(header, value)
  }
  chunks.push(Buffer.alloc(AV_PAIR_HEADER_LENGTH)) // MsvAvEOL
  return Buffer.concat(chunks)
}

/** CHALLENGE message (type 2). The returned buffers are views on `message`. */
export function decodeChallengeMessage(message: Buffer): ChallengeMessage {
  if (message.length < CHALLENGE_MIN_LENGTH) {
    throw invalidChallenge(`${message.length} bytes, expected at least ${CHALLENGE_MIN_LENGTH}`)
  }
  if (!message.subarray(0, SIGNATURE.length).equals(SIGNATURE)) {
    throw invalidChallenge('missing NTLMSSP signature')
  }
  const messageType = message.readUInt32LE(SIGNATURE.length)
  if (messageType !== MESSAGE_TYPE_CHALLENGE) {
    throw invalidChallenge(`message type ${messageType}, expected ${MESSAGE_TYPE_CHALLENGE}`)
  }

  const targetInfoLength = message.readUInt16LE(CHALLENGE_TARGET_INFO_FIELD_OFFSET)
  const targetInfoOffset = message.readUInt32LE(CHALLENGE_TARGET_INFO_FIELD_OFFSET + 4)
  const targetInfoEnd = targetInfoOffset + targetInfoLength
  if (targetInfoEnd > message.length) {
    throw invalidChallenge('target info out of bounds')
  }

  return {
    flags: message.readUInt32LE(CHALLENGE_FLAGS_OFFSET),
    serverChallenge: message.subarray(CHALLENGE_SERVER_CHALLENGE_OFFSET, CHALLENGE_SERVER_CHALLENGE_OFFSET + 8),
    targetInfo: decodeAvPairs(message.subarray(targetInfoOffset, targetInfoEnd)),
  }
}

/**
 * AUTHENTICATE message (type 3), with a zeroed MIC: the MIC covers the whole
 * message, so the caller computes it afterwards and writes it at
 * {@link AUTHENTICATE_MIC_OFFSET}.
 */
export function encodeAuthenticateMessage(fields: AuthenticateFields): Buffer {
  // in the order of their descriptors in the fixed part of the message
  const payloads = [
    fields.lmChallengeResponse,
    fields.ntChallengeResponse,
    Buffer.from(fields.domain, 'utf16le'),
    Buffer.from(fields.username, 'utf16le'),
    Buffer.from(fields.workstation, 'utf16le'),
    fields.encryptedRandomSessionKey,
  ]

  const fixedPart = Buffer.alloc(AUTHENTICATE_PAYLOAD_OFFSET)
  writeHeader(fixedPart, MESSAGE_TYPE_AUTHENTICATE)
  let payloadOffset = AUTHENTICATE_PAYLOAD_OFFSET
  payloads.forEach((payload, index) => {
    writeField(fixedPart, AUTHENTICATE_FIRST_FIELD_OFFSET + index * FIELD_LENGTH, payload.length, payloadOffset)
    payloadOffset += payload.length
  })
  fixedPart.writeUInt32LE(fields.flags, AUTHENTICATE_FLAGS_OFFSET)
  VERSION.copy(fixedPart, AUTHENTICATE_VERSION_OFFSET)

  return Buffer.concat([fixedPart, ...payloads])
}
