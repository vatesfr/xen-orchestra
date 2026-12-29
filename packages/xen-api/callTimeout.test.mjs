import { createServer } from 'node:http'
import { once } from 'node:events'
import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { TimeoutError } from 'promise-toolbox'

import { Xapi } from './index.mjs'

// the timeout of the test makes it fail, instead of hanging, if the request is left running
test(
  'a call which times out closes its request instead of downloading in the background',
  { timeout: 5e3 },
  async t => {
    // a host which starts a large response and never finishes it
    let requestClosed
    const server = createServer((req, res) => {
      requestClosed = once(res, 'close')
      res.writeHead(200, { 'content-type': 'application/json' })
      res.write('{"jsonrpc":"2.0","id":0,"result":"')
      const interval = setInterval(() => res.write('a'.repeat(1024)), 10)
      res.on('close', () => clearInterval(interval))
    })
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    t.after(() => {
      server.closeAllConnections()
      server.close()
    })

    const xapi = new Xapi({
      url: `http://user:password@127.0.0.1:${server.address().port}`,
      watchEvents: false,
    })
    t.after(() => xapi._undiciDispatcher.destroy().catch(() => {}))

    await assert.rejects(xapi._call('VM.get_all_records', [], 500), TimeoutError)

    // the call timed out while its response was being downloaded
    assert.notEqual(requestClosed, undefined)
    await requestClosed
  }
)
