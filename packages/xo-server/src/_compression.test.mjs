import assert from 'node:assert/strict'
import express from 'express'
import { once } from 'node:events'
import { get } from 'node:http'
import { createInterface } from 'node:readline'
import { PassThrough } from 'node:stream'
import { text } from 'node:stream/consumers'
import { describe, it } from 'node:test'
import { createBrotliDecompress, createGunzip } from 'node:zlib'

import compression from './_compression.mjs'

const ndjson = 'application/x-ndjson'
const host = '127.0.0.1'

async function request(t, acceptEncoding, send) {
  const app = express()
  app.use(compression)
  app.get('/', (req, res) => send(res))
  const server = app.listen(0, host)
  t.after(() => {
    server.close()
    server.closeAllConnections()
  })
  await once(server, 'listening')

  const headers = acceptEncoding === undefined ? {} : { 'Accept-Encoding': acceptEncoding }
  const [response] = await once(get({ host, port: server.address().port, headers }), 'response')
  return response
}

describe('HTTP compression', () => {
  for (const [encoding, decode] of [
    ['gzip', createGunzip],
    ['br', createBrotliDecompress],
  ]) {
    it(`delivers each delayed NDJSON row before EOF with ${encoding}`, { timeout: 5000 }, async t => {
      const source = new PassThrough()
      const response = await request(t, encoding, res => {
        res.setHeader('Content-Type', ndjson)
        source.pipe(res)
        source.write('{"row":1}\n')
      })

      assert.equal(response.headers['content-encoding'], encoding)
      assert.match(response.headers.vary, /Accept-Encoding/)
      const rows = createInterface({ input: response.pipe(decode()) })[Symbol.asyncIterator]()
      assert.deepEqual(await rows.next(), { value: '{"row":1}', done: false })
      source.write('{"row":2}\n')
      assert.deepEqual(await rows.next(), { value: '{"row":2}', done: false })
      source.end('{"row":3}\n')
      assert.deepEqual(await rows.next(), { value: '{"row":3}', done: false })
      assert.equal((await rows.next()).done, true)
    })
  }

  const body = '{"vm":true}\n'.repeat(1102)
  it('negotiates encoding for NDJSON with media type parameters', async t => {
    const response = await request(t, 'br;q=0, gzip', res => {
      res.setHeader('Content-Type', 'Application/X-NDJSON; charset=utf-8')
      res.end(body)
    })

    assert.equal(response.headers['content-encoding'], 'gzip')
    assert.equal(await text(response.pipe(createGunzip())), body)
  })

  it('respects the compression threshold for small buffered responses', async t => {
    const row = '{"vm":true}\n'
    const response = await request(t, 'gzip', res => {
      res.setHeader('Content-Type', ndjson)
      res.end(row)
    })
    assert.equal(response.headers['content-encoding'], undefined)
    assert.equal(await text(response), row)
  })

  for (const [type, acceptEncoding, cacheControl, expectedEncoding] of [
    [ndjson, undefined],
    [ndjson, 'identity'],
    [ndjson, 'gzip', 'no-transform'],
    ['text/event-stream', 'gzip', 'no-cache, no-transform'],
    ['image/png', 'gzip'],
    ['application/x-ndjson-seq', 'gzip'],
    ['application/json', 'gzip', undefined, 'gzip'],
  ]) {
    const description = [type, acceptEncoding, cacheControl].filter(Boolean).join(', ')
    it(`preserves negotiation for ${description}`, async t => {
      const response = await request(t, acceptEncoding, res => {
        res.setHeader('Content-Type', type)
        if (cacheControl !== undefined) {
          res.setHeader('Cache-Control', cacheControl)
        }
        res.end(body)
      })

      assert.equal(response.headers['content-encoding'], expectedEncoding)
      assert.equal(await text(expectedEncoding === 'gzip' ? response.pipe(createGunzip()) : response), body)
    })
  }
})
