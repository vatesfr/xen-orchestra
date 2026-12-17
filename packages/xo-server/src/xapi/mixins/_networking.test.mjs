import assert from 'assert/strict'
import test from 'node:test'
import { invalidParameters } from 'xo-common/api-errors.js'

import networkingMethods from './networking.mjs'

const { describe, it } = test

// the XO id the REST route passes to editNetwork (a uuid, which xen-api's getObject resolves)
const NETWORK_ID = '9fe12ca3-d75d-cfb0-492e-cfd2bc6c568f'

// Fake XAPI: getObject returns a network whose methods record their calls, so that the tests
// assert what reaches XAPI and nothing else. fail(name, args) returns the error a call throws, if any
function makeFakeXapi(fail = () => undefined, { purpose = [] } = {}) {
  const calls = []
  const record =
    name =>
    async (...args) => {
      calls.push([name, ...args])
      const error = fail(name, args)
      if (error !== undefined) {
        throw error
      }
    }
  const network = {
    // XAPI returns the MTU as a string: the guard must coerce it before comparing with the number
    MTU: '1500',
    name_label: 'old label',
    name_description: 'old description',
    other_config: {},
    default_locking_mode: 'unlocked',
    purpose,
    update_other_config: record('update_other_config'),
    set_default_locking_mode: record('set_default_locking_mode'),
    $setMtu: record('$setMtu'),
    set_name_description: record('set_name_description'),
    set_name_label: record('set_name_label'),
    add_purpose: record('add_purpose'),
    remove_purpose: record('remove_purpose'),
  }
  return {
    calls,
    getObject(id) {
      assert.equal(id, NETWORK_ID)
      return network
    },
    editNetwork: networkingMethods.editNetwork,
  }
}

const edit = (xapi, props) => xapi.editNetwork(NETWORK_ID, props)

describe('editNetwork', () => {
  it('refuses nbd and insecureNbd together, before touching XAPI', async () => {
    const xapi = makeFakeXapi()

    await assert.rejects(edit(xapi, { nbd: true, insecureNbd: true }), error => invalidParameters.is(error))
    assert.deepEqual(xapi.calls, [])
  })

  it('switches nbd on by removing insecure_nbd first', async () => {
    const xapi = makeFakeXapi()

    await edit(xapi, { nbd: true })

    assert.deepEqual(xapi.calls, [
      ['remove_purpose', 'insecure_nbd'],
      ['add_purpose', 'nbd'],
    ])
  })

  it('switches insecure_nbd on by removing nbd first', async () => {
    const xapi = makeFakeXapi()

    await edit(xapi, { insecureNbd: true })

    assert.deepEqual(xapi.calls, [
      ['remove_purpose', 'nbd'],
      ['add_purpose', 'insecure_nbd'],
    ])
  })

  it('only removes nbd on nbd: false, leaving insecure_nbd alone', async () => {
    const xapi = makeFakeXapi()

    await edit(xapi, { nbd: false })

    assert.deepEqual(xapi.calls, [['remove_purpose', 'nbd']])
  })

  it('applies every other field to its XAPI call, in order, MTU last', async () => {
    const xapi = makeFakeXapi()

    await edit(xapi, {
      automatic: false,
      defaultIsLocked: true,
      MTU: 9000,
      name_label: 'a',
      name_description: 'b',
    })

    assert.deepEqual(xapi.calls, [
      ['update_other_config', 'automatic', null],
      ['set_default_locking_mode', 'disabled'],
      ['set_name_description', 'b'],
      ['set_name_label', 'a'],
      ['$setMtu', 9000],
    ])
  })

  it('does not replug PIFs and VIFs when the MTU is unchanged', async () => {
    const xapi = makeFakeXapi()

    await edit(xapi, { MTU: 1500 })

    assert.deepEqual(xapi.calls, [])
  })

  it('does nothing for an empty edit', async () => {
    const xapi = makeFakeXapi()

    await edit(xapi, {})

    assert.deepEqual(xapi.calls, [])
  })

  it('restores the fields already applied, in reverse order, when a later write fails', async () => {
    const boom = new Error('boom')
    // $setMtu fails after set_MTU, so the MTU itself has changed and must be restored too
    const xapi = makeFakeXapi((name, args) => (name === '$setMtu' && args[0] === 9000 ? boom : undefined))

    await assert.rejects(edit(xapi, { name_description: 'b', name_label: 'a', MTU: 9000 }), error => error === boom)

    assert.deepEqual(xapi.calls, [
      ['set_name_description', 'b'],
      ['set_name_label', 'a'],
      ['$setMtu', 9000],
      ['$setMtu', 1500],
      ['set_name_label', 'old label'],
      ['set_name_description', 'old description'],
    ])
  })

  it('restores insecure_nbd when adding nbd fails after removing it', async () => {
    const boom = new Error('boom')
    const xapi = makeFakeXapi((name, args) => (name === 'add_purpose' && args[0] === 'nbd' ? boom : undefined), {
      purpose: ['insecure_nbd'],
    })

    await assert.rejects(edit(xapi, { nbd: true }), error => error === boom)

    assert.deepEqual(xapi.calls, [
      ['remove_purpose', 'insecure_nbd'],
      ['add_purpose', 'nbd'],
      ['add_purpose', 'insecure_nbd'],
    ])
  })

  it('restores the automatic flag and the locking mode when a later write fails', async () => {
    const boom = new Error('boom')
    const xapi = makeFakeXapi(name => (name === 'set_name_label' ? boom : undefined))

    await assert.rejects(
      edit(xapi, { automatic: true, defaultIsLocked: true, name_label: 'a' }),
      error => error === boom
    )

    assert.deepEqual(xapi.calls, [
      ['update_other_config', 'automatic', 'true'],
      ['set_default_locking_mode', 'disabled'],
      ['set_name_label', 'a'],
      ['set_default_locking_mode', 'unlocked'],
      ['update_other_config', 'automatic', null],
    ])
  })

  it('still rethrows the original error when a rollback itself fails', async () => {
    const boom = new Error('boom')
    const rollbackBoom = new Error('rollback boom')
    const xapi = makeFakeXapi((name, args) => {
      if (name === '$setMtu' && args[0] === 9000) {
        return boom
      }
      if (name === 'set_name_label' && args[0] === 'old label') {
        return rollbackBoom
      }
      return undefined
    })

    await assert.rejects(edit(xapi, { name_label: 'a', MTU: 9000 }), error => error === boom)

    assert.deepEqual(xapi.calls, [
      ['set_name_label', 'a'],
      ['$setMtu', 9000],
      ['$setMtu', 1500],
      ['set_name_label', 'old label'],
    ])
  })
})
