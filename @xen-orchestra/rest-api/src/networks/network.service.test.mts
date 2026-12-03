import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { invalidParameters } from 'xo-common/api-errors.js'

import { networkCreateAclObject, normalizeNetworkCreateBody } from './network.service.mjs'

describe('normalizeNetworkCreateBody', () => {
  it('maps name_label, name_description and MTU to the names xapi.createNetwork reads', () => {
    const body = normalizeNetworkCreateBody({
      name_label: 'label',
      name_description: 'description',
      MTU: 9000,
      vlan: 0,
    })

    assert.deepEqual(body, { name: 'label', description: 'description', mtu: 9000, vlan: 0 })
  })

  it('still accepts the deprecated name, description and mtu', () => {
    const body = normalizeNetworkCreateBody({ name: 'label', description: 'description', mtu: 1450 })

    assert.deepEqual(body, { name: 'label', description: 'description', mtu: 1450 })
  })

  it('refuses a body giving both spellings of one field', () => {
    assert.throws(() => normalizeNetworkCreateBody({ name: 'a', name_label: 'b' }), invalidParameters.is)
    assert.throws(
      () => normalizeNetworkCreateBody({ name_label: 'a', description: 'b', name_description: 'c' }),
      invalidParameters.is
    )
    assert.throws(() => normalizeNetworkCreateBody({ name_label: 'a', mtu: 1450, MTU: 9000 }), invalidParameters.is)
  })

  it('refuses a body with no name', () => {
    assert.throws(() => normalizeNetworkCreateBody({ name_description: 'description' }), invalidParameters.is)
  })

  it('gives the ACL the old keys for a body sent with the new names', () => {
    const req = { body: { name_label: 'label', name_description: 'description', MTU: 9000 } }

    assert.deepEqual(networkCreateAclObject({ req } as never), { name: 'label', description: 'description', mtu: 9000 })
  })
})
