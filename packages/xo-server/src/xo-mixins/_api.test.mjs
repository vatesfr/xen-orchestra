import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import Api from './api.mjs'

describe('Api#addApiMethod()', () => {
  it('keeps isAbortable on the registered method', () => {
    const api = new Api({ hooks: { on() {} } })

    for (const name of ['backupNg.importVmBackup', 'backupNg.checkBackup']) {
      assert.equal(typeof api.apiMethods[name].isAbortable, 'function', name)
    }
  })
})
