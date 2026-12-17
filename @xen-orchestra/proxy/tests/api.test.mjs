import assert from 'node:assert/strict'
import http from 'node:http'
import { describe, it } from 'node:test'

import Api from '../app/mixins/api.mjs'
import Appliance from '../app/mixins/appliance.mjs'

function createTestServer() {
  const httpServer = http.createServer()
  const app = {
    authentication: {
      findProfile: async () => ({ id: 'test-profile' }),
    },
    config: {
      get: () => 0,
    },
  }
  const api = new Api(app, { appVersion: '0.0.0', httpServer })
  app.api = api
  return { api, app, httpServer }
}

function sendApiRequest(httpServer, method, params = {}) {
  const { port } = httpServer.address()
  const payload = JSON.stringify({
    jsonrpc: '2.0',
    id: 1,
    method,
    params,
  })

  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: '/api/v1',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload),
        },
      },
      res => {
        let data = ''
        res.on('data', chunk => {
          data += chunk
        })
        res.on('end', () => {
          resolve({ statusCode: res.statusCode, body: JSON.parse(data) })
        })
      }
    )
    req.on('error', reject)
    req.end(payload)
  })
}

describe('Api unref option', () => {
  it('calls req.socket.unref() while executing a method with unref: true', async () => {
    const { api, httpServer } = createTestServer()

    let unrefCalledDuringExecution = false
    let unrefCalls = 0
    httpServer.on('connection', socket => {
      const origUnref = socket.unref.bind(socket)
      socket.unref = () => {
        unrefCalls += 1
        return origUnref()
      }
    })

    api.addMethod(
      'test.unrefMethod',
      async () => {
        unrefCalledDuringExecution = unrefCalls > 0
        return 'ok'
      },
      { unref: true }
    )

    await new Promise(resolve => httpServer.listen(0, '127.0.0.1', resolve))
    try {
      const res = await sendApiRequest(httpServer, 'test.unrefMethod')
      assert.equal(res.statusCode, 200)
      assert.equal(res.body.result, 'ok')
      assert.equal(unrefCalledDuringExecution, true)
    } finally {
      await new Promise(resolve => httpServer.close(resolve))
    }
  })

  it('does not call req.socket.unref() by default', async () => {
    const { api, httpServer } = createTestServer()

    let unrefCalls = 0
    httpServer.on('connection', socket => {
      const origUnref = socket.unref.bind(socket)
      socket.unref = () => {
        unrefCalls += 1
        return origUnref()
      }
    })

    api.addMethod('test.normalMethod', async () => 'ok')

    await new Promise(resolve => httpServer.listen(0, '127.0.0.1', resolve))
    try {
      const res = await sendApiRequest(httpServer, 'test.normalMethod')
      assert.equal(res.statusCode, 200)
      assert.equal(res.body.result, 'ok')
      assert.equal(unrefCalls, 0)
    } finally {
      await new Promise(resolve => httpServer.close(resolve))
    }
  })

  it('marks appliance.updater.upgrade with unref: true', () => {
    const { api, app } = createTestServer()
    // eslint-disable-next-line no-new
    new Appliance(app)

    assert.equal(api._methods['appliance.updater.upgrade'].unref, true)
    assert.equal(api._methods['appliance.updater.getState'].unref, false)
  })
})
