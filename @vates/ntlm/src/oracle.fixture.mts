// Known-answer vectors shared by the unit tests. Nothing here comes from this
// package: every value has been produced by pyspnego 0.13.0, the reference NTLM
// implementation, running both sides of the handshake with a fixed random
// source, clock and host name:
//
//   python3 -I tests/generate-vectors.py <directory containing the spnego package>
//
// which prints them as JSON (`handshake_full`, `handshake_minimal` and
// `challenge_with_av_flags`).

import type { NtlmClientOptions, NtlmCredentials } from './types.mjs'

function hex(value: string): Buffer {
  return Buffer.from(value, 'hex')
}

export interface OracleHandshake {
  readonly credentials: NtlmCredentials
  readonly options: NtlmClientOptions
  readonly challengeMessage: Buffer
  /** what the pyspnego initiator answers to `challengeMessage` with the credentials and options above */
  readonly authenticateMessage: Buffer
}

export interface OracleSealedMessage {
  readonly plaintext: string
  readonly signature: string
  readonly ciphertext: string
}

/** The random values of the pyspnego initiator in all the handshakes below. */
export const CLIENT_CHALLENGE = Buffer.alloc(8, 0x02)
export const EXPORTED_SESSION_KEY = Buffer.alloc(16, 0x03)

export const NEGOTIATE_MESSAGE = hex('4e544c4d5353500001000000378208e200000000280000000000000028000000000000000000000f')

/**
 * CHALLENGE message of the pyspnego acceptor: server challenge 01…, target
 * name SERVER, AV pairs NbComputerName, NbDomainName, DnsComputerName and
 * Timestamp.
 */
export const CHALLENGE_MESSAGE = hex(
  '4e544c4d53535000020000000c000c003800000035828ae2010101010101010100000000000000004a004a0044000000000000000000000f53004500520056004500520001000c005300450052005600450052000200160057004f0052004b00530054004100540049004f004e0003000c00730065007200760065007200070008000090d336b734c30100000000'
)

/** Domain, workstation and SPN given: accepted by the pyspnego acceptor (NT response and MIC). */
export const FULL_HANDSHAKE: OracleHandshake = {
  credentials: { username: 'User', password: 'Password', domain: 'Domain' },
  options: { workstation: 'CLIENT', targetName: 'HTTP/host.example' },
  challengeMessage: CHALLENGE_MESSAGE,
  authenticateMessage: hex(
    '4e544c4d53535000030000001800180058000000a800a800700000000c000c001801000008000800240100000c000c002c010000100010003801000035828ae2000000000000000fd2e4069dcf791d9f166c866c82c1ef3000000000000000000000000000000000000000000000000085ea63ba214b0c74055b908634d0eea201010000000000000090d336b734c30102020202020202020000000001000c005300450052005600450052000200160057004f0052004b00530054004100540049004f004e0003000c00730065007200760065007200070008000090d336b734c3010900220048005400540050002f0068006f00730074002e006500780061006d0070006c0065000600040002000000000000000000000044006f006d00610069006e00550073006500720043004c00490045004e005400192d4ef1f2cfcf3add5a1e3dd931d6a0'
  ),
}

/** Only a user name and a password: accepted by the pyspnego acceptor (NT response and MIC). */
export const MINIMAL_HANDSHAKE: OracleHandshake = {
  credentials: { username: 'User', password: 'Password' },
  options: {},
  challengeMessage: CHALLENGE_MESSAGE,
  authenticateMessage: hex(
    '4e544c4d53535000030000001800180058000000860086007000000000000000f600000008000800f600000000000000fe00000010001000fe00000035828ae2000000000000000ffa395a28f98a0681013f031e154a43940000000000000000000000000000000000000000000000005fad026abee6a946f891ea7885955a1501010000000000000090d336b734c30102020202020202020000000001000c005300450052005600450052000200160057004f0052004b00530054004100540049004f004e0003000c00730065007200760065007200070008000090d336b734c301090000000600040002000000000000000000000055007300650072000dfdf22766ca84b702c4c382271b774b'
  ),
}

/** A hand-built challenge whose target info already has MsvAvFlags (value 1), answered by the pyspnego initiator. */
export const AV_FLAGS_HANDSHAKE: OracleHandshake = {
  credentials: { username: 'User', password: 'Password' },
  options: {},
  challengeMessage: hex(
    '4e544c4d53535000020000000c000c0038000000358288e2010101010101010100000000000000002800280044000000000000000000000f53004500520056004500520001000c005300450052005600450052000600040001000000070008000090d336b734c30100000000'
  ),
  authenticateMessage: hex(
    '4e544c4d535350000300000018001800580000005c005c007000000000000000cc00000008000800cc00000000000000d400000010001000d4000000358288e2000000000000000f181a4845db3705fb8421668fc9733225000000000000000000000000000000000000000000000000025058e4fb97b81c7a196eaecbd6511201010000000000000090d336b734c30102020202020202020000000001000c005300450052005600450052000600040003000000070008000090d336b734c301090000000000000000000000550073006500720030204a6d9856e7f682022c9f66ce175c'
  ),
}

/** Consecutive messages wrapped by the pyspnego initiator with EXPORTED_SESSION_KEY, unwrapped by the acceptor. */
export const CLIENT_TO_SERVER_MESSAGES: readonly OracleSealedMessage[] = [
  {
    plaintext: 'first request',
    signature: '01000000fd3eaea5b86c1fcd00000000',
    ciphertext: 'db9d41665fd3010c617f60e85a',
  },
  { plaintext: '', signature: '01000000eaa2b3373defab7301000000', ciphertext: '' },
  {
    plaintext: 'third request',
    signature: '010000002ebcb228d5f8b49602000000',
    ciphertext: '6198c5ea3ec3fee59d30e6a245',
  },
]

/** Consecutive messages wrapped by the pyspnego acceptor with EXPORTED_SESSION_KEY, unwrapped by the initiator. */
export const SERVER_TO_CLIENT_MESSAGES: readonly OracleSealedMessage[] = [
  {
    plaintext: 'first response',
    signature: '010000002e2c9215f27816b000000000',
    ciphertext: 'b50c9923963adf9b36ceef3499df',
  },
  {
    plaintext: 'second response',
    signature: '0100000005919ef77ddecb2801000000',
    ciphertext: '05d6c2e299ad499c83c51030b3af2c',
  },
]
