import assert from 'node:assert/strict'
import { test } from 'node:test'

import { Xapi } from './index.mjs'

test('hasMethod sees the methods of a XAPI upgraded in place, whose pool ref is unchanged', async () => {
  const xapi = new Xapi({ url: 'https://user:password@127.0.0.1', watchEvents: false })
  let methods = ['VIF.get_all_records', 'VIF.create']
  xapi._call = async method => {
    switch (method) {
      case 'session.login_with_password':
        return 'OpaqueRef:session'
      case 'pool.get_all_records':
        return { 'OpaqueRef:pool': { uuid: 'pool-1' } }
      case 'host.get_all_records':
        return {}
      case 'system.listMethods':
        return methods
    }
  }

  assert.equal(xapi.hasMethod('VIF.set_trunks'), false)

  await xapi._sessionOpen()
  assert.equal(xapi.hasMethod('VIF.create'), true)
  assert.equal(xapi.hasMethod('VIF.set_trunks'), false)

  methods = [...methods, 'VIF.set_trunks']
  await xapi._sessionOpen()
  assert.equal(xapi.hasMethod('VIF.set_trunks'), true)
})
