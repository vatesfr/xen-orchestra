import assert from 'node:assert/strict'
import { describe, it, mock } from 'node:test'
import { invalidParameters } from 'xo-common/api-errors.js'

import {
  networkCreateAclObject,
  normalizeNetworkCreateBody,
  refuseInvalidNetworkCreateBody,
} from './network.service.mjs'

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

  it('defaults the MTU to 1500 when neither spelling is given', () => {
    assert.equal(normalizeNetworkCreateBody({ name_label: 'label' }).mtu, 1500)
  })

  it('refuses a body giving both spellings of one field', () => {
    assert.throws(() => normalizeNetworkCreateBody({ name: 'a', name_label: 'b' }), invalidParameters.is)
    assert.throws(
      () => normalizeNetworkCreateBody({ name_label: 'a', description: 'b', name_description: 'c' }),
      invalidParameters.is
    )
    assert.throws(() => normalizeNetworkCreateBody({ name_label: 'a', mtu: 1450, MTU: 9000 }), invalidParameters.is)
    assert.throws(
      () => normalizeNetworkCreateBody({ name_label: 'a', pif: 'pif-1', pifId: 'pif-2' }),
      invalidParameters.is
    )
  })

  it('refuses a body with no name', () => {
    assert.throws(() => normalizeNetworkCreateBody({ name_description: 'description' }), invalidParameters.is)
  })

  it('gives the ACL the old keys for a body sent with the new names', () => {
    const req = { body: { name_label: 'label', name_description: 'description', MTU: 9000, pifId: 'pif-1' } }

    assert.deepEqual(networkCreateAclObject({ req } as never), {
      pif: 'pif-1',
      name: 'label',
      description: 'description',
      mtu: 9000,
    })
  })
})

describe('refuseInvalidNetworkCreateBody', () => {
  it('passes a valid body on to the next middleware with no error', () => {
    const next = mock.fn()

    refuseInvalidNetworkCreateBody({ body: { name_label: 'label' } } as never, {} as never, next)

    assert.equal(next.mock.callCount(), 1)
    assert.deepEqual(next.mock.calls[0].arguments, [])
  })

  it('throws an invalidParameters error for a body giving both spellings of one field', () => {
    const next = mock.fn()

    assert.throws(
      () => refuseInvalidNetworkCreateBody({ body: { name: 'a', name_label: 'b' } } as never, {} as never, next),
      invalidParameters.is
    )
    assert.equal(next.mock.callCount(), 0)
  })
})
