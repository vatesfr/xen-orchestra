import { after, before, test } from 'node:test'
import { createServer } from 'node:http'
import { gzipSync } from 'node:zlib'
import { strict as assert } from 'node:assert'

import { Xapi } from './index.mjs'
import jsonRpc from './transports/json-rpc.mjs'
import xmlRpc from './transports/xml-rpc.mjs'

const BODIES = {
  '/jsonrpc': ['application/json', JSON.stringify({ jsonrpc: '2.0', id: 0, result: 'OpaqueRef:session' })],
  '/xmlrpc': [
    'text/xml',
    '<methodResponse><params><param><value><struct><member><name>Status</name><value>Success</value></member>' +
      '<member><name>Value</name><value>OpaqueRef:session</value></member></struct></value></param></params></methodResponse>',
  ],
  '/rrd_updates': ['application/json', '{"meta":{},"data":[]}'],
}

// stands in for XAPI: answers gzip if asked to, unless `encoding` forces the content coding of the response (`false`: none)
let encoding, lastHeaders, server
before(async () => {
  server = createServer((req, res) => {
    lastHeaders = req.headers
    const [type, body] = BODIES[new URL(req.url, 'http://localhost').pathname]
    const coding = encoding ?? (req.headers['accept-encoding'] === 'gzip' && 'gzip')
    const data = coding ? gzipSync(body) : Buffer.from(body)
    res.writeHead(200, {
      'content-length': data.length,
      'content-type': type,
      ...(coding && { 'content-encoding': coding }),
    })
    res.end(data)
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
})
after(() => server.close())

const url = () => ({ protocol: 'http:', hostname: '127.0.0.1', port: server.address().port })

for (const [name, transport] of Object.entries({ jsonRpc, xmlRpc })) {
  test(`${name}: no accept-encoding when disabled`, async () => {
    encoding = undefined
    assert.equal(await transport({ url: url() })('session.login_with_password', []), 'OpaqueRef:session')
    assert.equal(lastHeaders['accept-encoding'], undefined)
  })

  test(`${name}: a gzip response is decoded when enabled`, async () => {
    encoding = undefined
    assert.equal(
      await transport({ httpCompression: true, url: url() })('session.login_with_password', []),
      'OpaqueRef:session'
    )
    assert.equal(lastHeaders['accept-encoding'], 'gzip')
  })

  test(`${name}: an uncompressed response still works when enabled`, async () => {
    encoding = false
    assert.equal(
      await transport({ httpCompression: true, url: url() })('session.login_with_password', []),
      'OpaqueRef:session'
    )
  })

  test(`${name}: an unknown content coding fails clearly`, async () => {
    encoding = 'br'
    await assert.rejects(transport({ httpCompression: true, url: url() })('session.login_with_password', []), {
      message: 'unsupported content-encoding: br',
    })
  })
}

function createXapi(httpCompression) {
  const xapi = new Xapi({ httpCompression, url: 'https://user:password@127.0.0.1', watchEvents: false })
  xapi._setHostAddressInUrl = async url => {
    url.protocol = 'http:'
    url.hostname = '127.0.0.1'
    url.port = server.address().port
  }
  Object.defineProperty(xapi, 'sessionId', { value: 'session' })
  return xapi
}

test('getResource: a gzip response is decoded for a caller allowing compression', async () => {
  encoding = undefined
  const response = await createXapi(true).getResource('/rrd_updates', { allowCompression: true })
  assert.equal(lastHeaders['accept-encoding'], 'gzip')
  assert.equal(response.headers['content-encoding'], undefined)
  assert.equal(response.headers['content-length'], undefined)
  assert.equal(await response.body.text(), BODIES['/rrd_updates'][1])
})

test('getResource: other callers are not affected', async () => {
  encoding = undefined
  for (const [httpCompression, allowCompression] of [
    [false, true],
    [true, false],
  ]) {
    const response = await createXapi(httpCompression).getResource('/rrd_updates', { allowCompression })
    assert.equal(lastHeaders['accept-encoding'], undefined)
    assert.equal(response.headers['content-length'], String(BODIES['/rrd_updates'][1].length))
    assert.equal(await response.body.text(), BODIES['/rrd_updates'][1])
  }
})

test('getResource: a non-compressed response is passed through untouched', async () => {
  encoding = false
  const response = await createXapi(true).getResource('/rrd_updates', { allowCompression: true })
  assert.equal(lastHeaders['accept-encoding'], 'gzip')
  // still the undici body
  assert.equal(typeof response.body.dump, 'function')
  assert.equal(response.headers['content-length'], String(BODIES['/rrd_updates'][1].length))
  assert.equal(await response.body.text(), BODIES['/rrd_updates'][1])
})
