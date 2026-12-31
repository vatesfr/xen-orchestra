// NTLMv2 authentication (MS-NLMP §3.3.2): builds the AUTHENTICATE message
// answering a CHALLENGE. Pure: the random values are parameters.

import { createHmac } from 'node:crypto'

import { md4 } from './md4.mjs'
import {
  AUTHENTICATE_MIC_OFFSET,
  AvId,
  decodeChallengeMessage,
  encodeAuthenticateMessage,
  encodeAvPairs,
  NegotiateFlag,
  OFFERED_FLAGS,
  type AvPair,
} from './messages.mjs'
import { NtlmError } from './NtlmError.mjs'
import { Rc4 } from './Rc4.mjs'
import type { NtlmClientOptions, NtlmCredentials } from './types.mjs'

/** Flags by which the server describes itself: kept although the client does not offer them. */
const SERVER_DESCRIPTION_FLAGS =
  NegotiateFlag.TARGET_INFO |
  NegotiateFlag.TARGET_TYPE_DOMAIN |
  NegotiateFlag.TARGET_TYPE_SERVER |
  NegotiateFlag.TARGET_TYPE_SHARE

/**
 * What the session security implemented in `sealing.mts` relies on: UTF-16
 * strings, signing and sealing with the extended session security, a full
 * length sealing key and a session key chosen by the client.
 */
const REQUIRED_FLAGS = ['UNICODE', 'SIGN', 'SEAL', 'EXTENDED_SESSION_SECURITY', 'KEY_128', 'KEY_EXCH'] as const

/** `MsvAvFlags` bit telling the server that the AUTHENTICATE message has a MIC. */
const AV_FLAG_MIC_PROVIDED = 0x00000002

const TIMESTAMP_LENGTH = 8
const AV_FLAGS_LENGTH = 4

// RespType = 1, HiRespType = 1, then 6 reserved bytes (MS-NLMP §2.2.2.7)
const CLIENT_CHALLENGE_HEADER = Buffer.from('0101000000000000', 'hex')

// No LMv2 response when the server gives a timestamp, which this client requires
// (MS-NLMP §3.1.5.1.2); like pyspnego, the field is zeroed rather than left empty
const EMPTY_LM_CHALLENGE_RESPONSE = Buffer.alloc(24)

export interface AuthenticateParams {
  readonly credentials: NtlmCredentials
  readonly options: NtlmClientOptions
  readonly negotiateMessage: Buffer
  readonly challengeMessage: Buffer
  /** 8 random bytes */
  readonly clientChallenge: Buffer
  /** 16 random bytes: the key the session security is derived from */
  readonly exportedSessionKey: Buffer
}

export interface NtlmV2ResponseParams {
  /** result of {@link ntowfv2} */
  readonly responseKey: Buffer
  readonly serverChallenge: Buffer
  readonly clientChallenge: Buffer
  /** 8 bytes, FILETIME */
  readonly timestamp: Buffer
  /** encoded AV pairs */
  readonly targetInfo: Buffer
}

export interface NtlmV2Response {
  readonly ntChallengeResponse: Buffer
  readonly sessionBaseKey: Buffer
}

/** NTOWFv2 (MS-NLMP §3.3.2): the key derived from the credentials. */
export function ntowfv2(username: string, password: string, domain: string): Buffer {
  const ntHash = md4(Buffer.from(password, 'utf16le'))
  const identity = Buffer.from(username.toUpperCase() + domain, 'utf16le')
  return createHmac('md5', ntHash).update(identity).digest()
}

/** NTLMv2 `ComputeResponse` (MS-NLMP §3.3.2). */
export function computeNtlmV2Response(params: NtlmV2ResponseParams): NtlmV2Response {
  const { responseKey, serverChallenge, clientChallenge, timestamp, targetInfo } = params

  // NTLMv2_CLIENT_CHALLENGE followed by 4 zero bytes
  const clientBlob = Buffer.concat([
    CLIENT_CHALLENGE_HEADER,
    timestamp,
    clientChallenge,
    Buffer.alloc(4),
    targetInfo,
    Buffer.alloc(4),
  ])
  const ntProofStr = createHmac('md5', responseKey).update(serverChallenge).update(clientBlob).digest()

  return {
    ntChallengeResponse: Buffer.concat([ntProofStr, clientBlob]),
    sessionBaseKey: createHmac('md5', responseKey).update(ntProofStr).digest(),
  }
}

/** The flags of the session: what the server selected among what the client offered. */
function selectFlags(challengeFlags: number): number {
  const flags = (challengeFlags & (OFFERED_FLAGS | SERVER_DESCRIPTION_FLAGS)) >>> 0

  const missingFlags = REQUIRED_FLAGS.filter(name => (flags & NegotiateFlag[name]) === 0)
  if (missingFlags.length > 0) {
    throw new NtlmError('NTLM_UNSUPPORTED_CHALLENGE', `the server did not negotiate ${missingFlags.join(', ')}`)
  }
  return flags
}

/** Replace the pair having the same id, or append it. */
function setAvPair(pairs: readonly AvPair[], pair: AvPair): AvPair[] {
  if (pairs.every(existing => existing.id !== pair.id)) {
    return [...pairs, pair]
  }
  return pairs.map(existing => (existing.id === pair.id ? pair : existing))
}

function getTimestamp(serverTargetInfo: readonly AvPair[]): Buffer {
  const timestamp = serverTargetInfo.find(pair => pair.id === AvId.TIMESTAMP)?.value
  if (timestamp === undefined) {
    // sent by every Windows since Vista / Server 2008
    throw new NtlmError('NTLM_UNSUPPORTED_CHALLENGE', 'the server did not send a timestamp (MsvAvTimestamp)')
  }
  if (timestamp.length !== TIMESTAMP_LENGTH) {
    throw new NtlmError('NTLM_INVALID_CHALLENGE', 'invalid NTLM CHALLENGE message: invalid MsvAvTimestamp length')
  }
  return timestamp
}

/** `MsvAvFlags` of the client: the ones of the server plus the MIC bit. */
function buildAvFlags(serverTargetInfo: readonly AvPair[]): Buffer {
  const serverAvFlags = serverTargetInfo.find(pair => pair.id === AvId.FLAGS)?.value
  if (serverAvFlags !== undefined && serverAvFlags.length !== AV_FLAGS_LENGTH) {
    throw new NtlmError('NTLM_INVALID_CHALLENGE', 'invalid NTLM CHALLENGE message: invalid MsvAvFlags length')
  }
  const avFlags = Buffer.alloc(AV_FLAGS_LENGTH)
  avFlags.writeUInt32LE(((serverAvFlags?.readUInt32LE(0) ?? 0) | AV_FLAG_MIC_PROVIDED) >>> 0)
  return avFlags
}

/**
 * The target info sent back to the server: its own AV pairs, the name of the
 * service the client wants to reach (empty when unknown) and the MIC flag.
 */
function buildClientTargetInfo(serverTargetInfo: readonly AvPair[], targetName: string): Buffer {
  const withTargetName = setAvPair(serverTargetInfo, {
    id: AvId.TARGET_NAME,
    value: Buffer.from(targetName, 'utf16le'),
  })
  const withAvFlags = setAvPair(withTargetName, { id: AvId.FLAGS, value: buildAvFlags(serverTargetInfo) })
  return encodeAvPairs(withAvFlags)
}

/**
 * Build the AUTHENTICATE message. Once the server has accepted it, both sides
 * share `exportedSessionKey`.
 */
export function createAuthenticateMessage(params: AuthenticateParams): Buffer {
  const { credentials, options, negotiateMessage, challengeMessage, clientChallenge, exportedSessionKey } = params
  const domain = credentials.domain ?? ''

  const challenge = decodeChallengeMessage(challengeMessage)
  const flags = selectFlags(challenge.flags)

  const { ntChallengeResponse, sessionBaseKey } = computeNtlmV2Response({
    responseKey: ntowfv2(credentials.username, credentials.password, domain),
    serverChallenge: challenge.serverChallenge,
    clientChallenge,
    timestamp: getTimestamp(challenge.targetInfo),
    targetInfo: buildClientTargetInfo(challenge.targetInfo, options.targetName ?? ''),
  })

  // key exchange: with NTLMv2 the key exchange key is the session base key
  const encryptedRandomSessionKey = new Rc4(sessionBaseKey).update(exportedSessionKey)

  const authenticateMessage = encodeAuthenticateMessage({
    flags,
    lmChallengeResponse: EMPTY_LM_CHALLENGE_RESPONSE,
    ntChallengeResponse,
    domain,
    username: credentials.username,
    workstation: options.workstation ?? '',
    encryptedRandomSessionKey,
  })

  // the MIC protects the three messages of the handshake against tampering
  const mic = createHmac('md5', exportedSessionKey)
    .update(negotiateMessage)
    .update(challengeMessage)
    .update(authenticateMessage)
    .digest()
  mic.copy(authenticateMessage, AUTHENTICATE_MIC_OFFSET)

  return authenticateMessage
}
