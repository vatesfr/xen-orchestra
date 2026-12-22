/**
 * Decompresses deflate data with a global available both in Node and in browsers.
 *
 * @param maxLength the decompression stops with an error as soon as the output is longer
 */
export async function inflate(data: Buffer, maxLength: number): Promise<Buffer> {
  const { readable, writable } = new DecompressionStream('deflate')
  const writer = writable.getWriter()
  // a failure rejects these promises too: it is reported by the reader, but would stop the process if left unhandled
  Promise.all([writer.write(data), writer.close()]).catch(() => {})

  const reader = readable.getReader()
  const readChunk = async (): Promise<Uint8Array | undefined> => {
    try {
      return (await reader.read()).value
    } catch (error) {
      // the native error has an empty message for truncated data
      const reason = (error instanceof Error && error.message) || 'unexpected end of data'
      throw new Error(`invalid deflate data: ${reason}`, { cause: error })
    }
  }

  const output = Buffer.alloc(maxLength)
  let length = 0
  let chunk = await readChunk()
  while (chunk !== undefined) {
    if (length + chunk.length > maxLength) {
      reader.cancel().catch(() => {})
      throw new Error(`invalid deflate data: more than ${maxLength} bytes once decompressed`)
    }
    output.set(chunk, length)
    length += chunk.length
    chunk = await readChunk()
  }
  return output.subarray(0, length)
}
