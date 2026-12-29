import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { AvId, decodeAvPairs, decodeChallengeMessage, encodeAvPairs, encodeNegotiateMessage } from './messages.mjs'
import { CHALLENGE_MESSAGE, NEGOTIATE_MESSAGE } from './oracle.fixture.mjs'

// encodeAuthenticateMessage() is covered by authenticate.test.mts, which
// compares whole AUTHENTICATE messages with the ones of pyspnego.

const INVALID_CHALLENGE = { name: 'NtlmError', code: 'NTLM_INVALID_CHALLENGE' }

// where the oracle challenge stores its target info (descriptor at offset 40)
const TARGET_INFO_OFFSET = 0x44
const TARGET_INFO_LENGTH = 0x4a
const ORACLE_TARGET_INFO = CHALLENGE_MESSAGE.subarray(TARGET_INFO_OFFSET, TARGET_INFO_OFFSET + TARGET_INFO_LENGTH)

describe('encodeNegotiateMessage', () => {
  it('is the NEGOTIATE message of pyspnego', () => {
    assert.equal(encodeNegotiateMessage().toString('hex'), NEGOTIATE_MESSAGE.toString('hex'))
  })
})

describe('decodeChallengeMessage', () => {
  it('decodes the CHALLENGE message of pyspnego', () => {
    const challenge = decodeChallengeMessage(CHALLENGE_MESSAGE)

    assert.equal(challenge.flags, 0xe28a8235)
    assert.equal(challenge.serverChallenge.toString('hex'), '0101010101010101')

    const [computerName, domainName, dnsComputerName, timestamp, ...otherPairs] = challenge.targetInfo
    assert.deepEqual([computerName.id, computerName.value.toString('utf16le')], [1, 'SERVER'])
    assert.deepEqual([domainName.id, domainName.value.toString('utf16le')], [2, 'WORKSTATION'])
    assert.deepEqual([dnsComputerName.id, dnsComputerName.value.toString('utf16le')], [3, 'server'])
    assert.deepEqual([timestamp.id, timestamp.value.toString('hex')], [AvId.TIMESTAMP, '0090d336b734c301'])
    assert.deepEqual(otherPairs, [])
  })

  it('accepts a challenge without target info', () => {
    const withoutTargetInfo = Buffer.from(CHALLENGE_MESSAGE)
    withoutTargetInfo.writeUInt16LE(0, 40)
    assert.deepEqual(decodeChallengeMessage(withoutTargetInfo).targetInfo, [])
  })

  it('rejects a truncated message', () => {
    assert.throws(() => decodeChallengeMessage(CHALLENGE_MESSAGE.subarray(0, 47)), INVALID_CHALLENGE)
    assert.throws(() => decodeChallengeMessage(Buffer.alloc(0)), INVALID_CHALLENGE)
  })

  it('rejects a message without the NTLMSSP signature', () => {
    const badSignature = Buffer.from(CHALLENGE_MESSAGE)
    badSignature[0] = 0x4d
    assert.throws(() => decodeChallengeMessage(badSignature), INVALID_CHALLENGE)
  })

  it('rejects another message type', () => {
    const negotiateMessage = Buffer.concat([NEGOTIATE_MESSAGE, Buffer.alloc(8)])
    assert.throws(() => decodeChallengeMessage(negotiateMessage), INVALID_CHALLENGE)
  })

  it('rejects a target info that is out of the message', () => {
    assert.throws(() => decodeChallengeMessage(CHALLENGE_MESSAGE.subarray(0, CHALLENGE_MESSAGE.length - 1)), {
      ...INVALID_CHALLENGE,
      message: /target info out of bounds/,
    })
  })
})

describe('AV pairs', () => {
  it('re-encodes the target info of pyspnego byte for byte', () => {
    const pairs = decodeAvPairs(ORACLE_TARGET_INFO)
    assert.equal(pairs.length, 4)
    assert.equal(encodeAvPairs(pairs).toString('hex'), ORACLE_TARGET_INFO.toString('hex'))
  })

  it('stops at MsvAvEOL', () => {
    const withTrailingBytes = Buffer.concat([ORACLE_TARGET_INFO, Buffer.from('ffff', 'hex')])
    assert.equal(decodeAvPairs(withTrailingBytes).length, 4)
  })

  it('rejects a truncated pair', () => {
    const truncatedValue = ORACLE_TARGET_INFO.subarray(0, 10)
    const truncatedHeader = ORACLE_TARGET_INFO.subarray(0, 18)
    assert.throws(() => decodeAvPairs(truncatedValue), INVALID_CHALLENGE)
    assert.throws(() => decodeAvPairs(truncatedHeader), INVALID_CHALLENGE)
  })
})
