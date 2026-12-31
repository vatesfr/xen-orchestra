import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { computeNtlmV2Response, createAuthenticateMessage, ntowfv2 } from './authenticate.mjs'
import { AvId, decodeChallengeMessage, encodeAvPairs, type AvPair } from './messages.mjs'
import {
  AV_FLAGS_HANDSHAKE,
  CHALLENGE_MESSAGE,
  CLIENT_CHALLENGE,
  EXPORTED_SESSION_KEY,
  FULL_HANDSHAKE,
  MINIMAL_HANDSHAKE,
  NEGOTIATE_MESSAGE,
  type OracleHandshake,
} from './oracle.fixture.mjs'

const CHALLENGE_FLAGS_OFFSET = 20
const CHALLENGE_FIXED_PART_LENGTH = 48
const AUTHENTICATE_FLAGS_OFFSET = 60

// flags of CHALLENGE_MESSAGE
const ORACLE_FLAGS = 0xe28a8235
const FLAG_LM_KEY = 0x00000080
const FLAG_SEAL = 0x00000020
const FLAG_KEY_128 = 0x20000000

function authenticate(handshake: OracleHandshake, challengeMessage: Buffer = handshake.challengeMessage): Buffer {
  return createAuthenticateMessage({
    credentials: handshake.credentials,
    options: handshake.options,
    negotiateMessage: NEGOTIATE_MESSAGE,
    challengeMessage,
    clientChallenge: CLIENT_CHALLENGE,
    exportedSessionKey: EXPORTED_SESSION_KEY,
  })
}

function withFlags(challengeMessage: Buffer, flags: number): Buffer {
  const modified = Buffer.from(challengeMessage)
  modified.writeUInt32LE(flags >>> 0, CHALLENGE_FLAGS_OFFSET) // bitwise operators give signed integers
  return modified
}

/** The oracle challenge with another target info (and no target name). */
function withTargetInfo(targetInfo: readonly AvPair[]): Buffer {
  const encodedTargetInfo = encodeAvPairs(targetInfo)
  const fixedPart = Buffer.from(CHALLENGE_MESSAGE.subarray(0, CHALLENGE_FIXED_PART_LENGTH))
  fixedPart.writeUInt16LE(0, 12) // TargetNameLen
  fixedPart.writeUInt16LE(encodedTargetInfo.length, 40) // TargetInfoLen
  fixedPart.writeUInt32LE(CHALLENGE_FIXED_PART_LENGTH, 44) // TargetInfoBufferOffset
  return Buffer.concat([fixedPart, encodedTargetInfo])
}

// Same inputs as the NTLMv2 examples of MS-NLMP §4.2.4 (User / Domain /
// Password, server challenge 0123456789abcdef, client challenge aa…, time 0).
// The expected values are the ones pyspnego computes for these inputs
// (tests/generate-vectors.py, `ms_nlmp_4_2_4`).
describe('NTLMv2 response (MS-NLMP §4.2.4 inputs)', () => {
  const responseKey = '0c868a403bfd7a93a3001ef22ef02e3f'

  it('derives the response key from the credentials (NTOWFv2)', () => {
    assert.equal(ntowfv2('User', 'Password', 'Domain').toString('hex'), responseKey)
  })

  it('upper-cases the user name but not the domain', () => {
    assert.equal(ntowfv2('uSeR', 'Password', 'Domain').toString('hex'), responseKey)
    assert.notEqual(ntowfv2('User', 'Password', 'DOMAIN').toString('hex'), responseKey)
  })

  it('computes the NT challenge response and the session base key', () => {
    const { ntChallengeResponse, sessionBaseKey } = computeNtlmV2Response({
      responseKey: Buffer.from(responseKey, 'hex'),
      serverChallenge: Buffer.from('0123456789abcdef', 'hex'),
      clientChallenge: Buffer.alloc(8, 0xaa),
      timestamp: Buffer.alloc(8),
      // NbDomainName = Domain, NbComputerName = Server
      targetInfo: Buffer.from('02000c0044006f006d00610069006e0001000c0053006500720076006500720000000000', 'hex'),
    })

    assert.equal(
      ntChallengeResponse.toString('hex'),
      '68cd0ab851e51c96aabc927bebef6a1c' + // NTProofStr
        '01010000000000000000000000000000aaaaaaaaaaaaaaaa00000000' +
        '02000c0044006f006d00610069006e0001000c0053006500720076006500720000000000' +
        '00000000'
    )
    assert.equal(sessionBaseKey.toString('hex'), '8de40ccadbc14a82f15cb0ad0de95ca3')
  })
})

// The expected messages are the ones of the pyspnego initiator for the same
// inputs: this covers the NT response, the key exchange, the MIC, the AV pairs
// and the encoding of the whole message.
describe('createAuthenticateMessage', () => {
  it('is the AUTHENTICATE message of pyspnego (domain, workstation and target name)', () => {
    assert.equal(authenticate(FULL_HANDSHAKE).toString('hex'), FULL_HANDSHAKE.authenticateMessage.toString('hex'))
  })

  it('is the AUTHENTICATE message of pyspnego (user name and password only)', () => {
    assert.equal(authenticate(MINIMAL_HANDSHAKE).toString('hex'), MINIMAL_HANDSHAKE.authenticateMessage.toString('hex'))
  })

  it('is the AUTHENTICATE message of pyspnego when the server already sends MsvAvFlags', () => {
    assert.equal(
      authenticate(AV_FLAGS_HANDSHAKE).toString('hex'),
      AV_FLAGS_HANDSHAKE.authenticateMessage.toString('hex')
    )
  })

  it('does not echo a flag the client did not offer', () => {
    const message = authenticate(MINIMAL_HANDSHAKE, withFlags(CHALLENGE_MESSAGE, ORACLE_FLAGS | FLAG_LM_KEY))
    assert.equal(message.readUInt32LE(AUTHENTICATE_FLAGS_OFFSET), ORACLE_FLAGS)
  })

  it('refuses a server that does not negotiate the required session security', () => {
    const weakFlags = ORACLE_FLAGS & ~FLAG_SEAL & ~FLAG_KEY_128
    assert.throws(() => authenticate(MINIMAL_HANDSHAKE, withFlags(CHALLENGE_MESSAGE, weakFlags)), {
      name: 'NtlmError',
      code: 'NTLM_UNSUPPORTED_CHALLENGE',
      message: 'the server did not negotiate SEAL, KEY_128',
    })
  })

  it('refuses a challenge without timestamp', () => {
    const serverTargetInfo = decodeChallengeMessage(CHALLENGE_MESSAGE).targetInfo
    const withoutTimestamp = serverTargetInfo.filter(pair => pair.id !== AvId.TIMESTAMP)
    assert.throws(() => authenticate(MINIMAL_HANDSHAKE, withTargetInfo(withoutTimestamp)), {
      name: 'NtlmError',
      code: 'NTLM_UNSUPPORTED_CHALLENGE',
      message: /MsvAvTimestamp/,
    })
  })

  it('rejects a timestamp or AV flags of the wrong length', () => {
    const invalidChallenge = { name: 'NtlmError', code: 'NTLM_INVALID_CHALLENGE' }
    const timestamp = { id: AvId.TIMESTAMP, value: Buffer.alloc(8) }
    const shortTimestamp = { id: AvId.TIMESTAMP, value: Buffer.alloc(4) }
    const shortAvFlags = { id: AvId.FLAGS, value: Buffer.alloc(2) }

    assert.throws(() => authenticate(MINIMAL_HANDSHAKE, withTargetInfo([shortTimestamp])), invalidChallenge)
    assert.throws(() => authenticate(MINIMAL_HANDSHAKE, withTargetInfo([shortAvFlags, timestamp])), invalidChallenge)
  })
})
