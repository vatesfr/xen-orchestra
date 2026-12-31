// MD4 (RFC 1320), only needed to hash the password (NTOWFv1).
//
// OpenSSL 3 moved MD4 to its legacy provider, which Node.js does not load:
// `createHash('md4')` fails with ERR_OSSL_EVP_UNSUPPORTED.

const BLOCK_LENGTH = 64
const LENGTH_FIELD_LENGTH = 8
const WORDS_PER_BLOCK = 16

const ROUND_2_CONSTANT = 0x5a827999
const ROUND_3_CONSTANT = 0x6ed9eba1

// order in which round 3 takes the first word of each group of 4 operations
const ROUND_3_FIRST_WORDS = [0, 2, 1, 3]

function rotateLeft(value: number, bits: number): number {
  return (value << bits) | (value >>> (32 - bits))
}

function f(x: number, y: number, z: number): number {
  return (x & y) | (~x & z)
}

function g(x: number, y: number, z: number): number {
  return (x & y) | (x & z) | (y & z)
}

function h(x: number, y: number, z: number): number {
  return x ^ y ^ z
}

/** Append the `1` bit, the zeros and the 64-bit message length in bits (RFC 1320 §3.1, §3.2). */
function pad(message: Buffer): Buffer {
  const minimalLength = message.length + 1 + LENGTH_FIELD_LENGTH
  const paddedLength = Math.ceil(minimalLength / BLOCK_LENGTH) * BLOCK_LENGTH
  const padded = Buffer.alloc(paddedLength)
  message.copy(padded)
  padded[message.length] = 0x80
  padded.writeBigUInt64LE(BigInt(message.length) * 8n, paddedLength - LENGTH_FIELD_LENGTH)
  return padded
}

export function md4(message: Buffer): Buffer {
  const padded = pad(message)
  const x = new Uint32Array(WORDS_PER_BLOCK)

  let a = 0x67452301
  let b = 0xefcdab89
  let c = 0x98badcfe
  let d = 0x10325476

  for (let blockOffset = 0; blockOffset < padded.length; blockOffset += BLOCK_LENGTH) {
    for (let i = 0; i < WORDS_PER_BLOCK; i++) {
      x[i] = padded.readUInt32LE(blockOffset + i * 4)
    }

    const previousA = a
    const previousB = b
    const previousC = c
    const previousD = d

    for (let i = 0; i < WORDS_PER_BLOCK; i += 4) {
      a = rotateLeft(a + f(b, c, d) + x[i], 3)
      d = rotateLeft(d + f(a, b, c) + x[i + 1], 7)
      c = rotateLeft(c + f(d, a, b) + x[i + 2], 11)
      b = rotateLeft(b + f(c, d, a) + x[i + 3], 19)
    }

    for (let i = 0; i < 4; i++) {
      a = rotateLeft(a + g(b, c, d) + x[i] + ROUND_2_CONSTANT, 3)
      d = rotateLeft(d + g(a, b, c) + x[i + 4] + ROUND_2_CONSTANT, 5)
      c = rotateLeft(c + g(d, a, b) + x[i + 8] + ROUND_2_CONSTANT, 9)
      b = rotateLeft(b + g(c, d, a) + x[i + 12] + ROUND_2_CONSTANT, 13)
    }

    for (const i of ROUND_3_FIRST_WORDS) {
      a = rotateLeft(a + h(b, c, d) + x[i] + ROUND_3_CONSTANT, 3)
      d = rotateLeft(d + h(a, b, c) + x[i + 8] + ROUND_3_CONSTANT, 9)
      c = rotateLeft(c + h(d, a, b) + x[i + 4] + ROUND_3_CONSTANT, 11)
      b = rotateLeft(b + h(c, d, a) + x[i + 12] + ROUND_3_CONSTANT, 15)
    }

    // `| 0` keeps the state on 32 bits (the additions above are exact: they stay far below 2^53)
    a = (a + previousA) | 0
    b = (b + previousB) | 0
    c = (c + previousC) | 0
    d = (d + previousD) | 0
  }

  const digest = Buffer.alloc(16)
  digest.writeInt32LE(a, 0)
  digest.writeInt32LE(b, 4)
  digest.writeInt32LE(c, 8)
  digest.writeInt32LE(d, 12)
  return digest
}
