// RC4 stream cipher, required by NTLM session security.
//
// OpenSSL 3 moved RC4 to its legacy provider, which Node.js does not load:
// `createCipheriv('rc4', …)` fails with ERR_OSSL_EVP_UNSUPPORTED.

const STATE_LENGTH = 256

/**
 * A stateful RC4 handle: successive `update()` calls continue the same key
 * stream, which NTLM relies on (one handle per direction for the whole session).
 */
export class Rc4 {
  readonly #state = new Uint8Array(STATE_LENGTH)
  #i = 0
  #j = 0

  constructor(key: Buffer) {
    const state = this.#state
    for (let i = 0; i < STATE_LENGTH; i++) {
      state[i] = i
    }
    let j = 0
    for (let i = 0; i < STATE_LENGTH; i++) {
      j = (j + state[i] + key[i % key.length]) % STATE_LENGTH
      this.#swap(i, j)
    }
  }

  /** Encrypt or decrypt (same operation) `data` with the next bytes of the key stream. */
  update(data: Buffer): Buffer {
    const state = this.#state
    const output = Buffer.allocUnsafe(data.length)
    for (let offset = 0; offset < data.length; offset++) {
      this.#i = (this.#i + 1) % STATE_LENGTH
      this.#j = (this.#j + state[this.#i]) % STATE_LENGTH
      this.#swap(this.#i, this.#j)
      const keyStreamByte = state[(state[this.#i] + state[this.#j]) % STATE_LENGTH]
      output[offset] = data[offset] ^ keyStreamByte
    }
    return output
  }

  #swap(i: number, j: number): void {
    const state = this.#state
    const previous = state[i]
    state[i] = state[j]
    state[j] = previous
  }
}
