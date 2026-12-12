import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { invalidParameters } from 'xo-common/api-errors.js'

import assertUnicastMacAddress from './assertUnicastMacAddress.mjs'

describe('assertUnicastMacAddress', () => {
  it('accepts a unicast MAC address, whatever its case', () => {
    assertUnicastMacAddress('02:22:33:44:55:66')
    assertUnicastMacAddress('AA:BB:CC:DD:EE:FF')
  })

  for (const mac of ['01:00:5e:00:00:01', '02-22-33-44-55-66', '02:22:33:44:55', '']) {
    it(`refuses ${JSON.stringify(mac)}`, () => {
      assert.throws(() => assertUnicastMacAddress(mac), invalidParameters.is)
    })
  }
})
