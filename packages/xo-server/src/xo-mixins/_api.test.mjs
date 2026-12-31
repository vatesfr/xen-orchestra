import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import cloneDeep from 'lodash/cloneDeep.js'
import { invalidParameters } from 'xo-common/api-errors.js'

import { checkParams } from './api.mjs'
import { compileXoJsonSchema } from './_xoJsonSchema.mjs'
import { signIn } from '../api/session.mjs'
import { createCloudInitConfigDrive } from '../api/vm.mjs'

const isInvalidParameters = error => error.code === 10 && /forbidden key/.test(error.message)

// Builds the same validator the API layer attaches to a method from its `params`
// schema (mirrors addApiMethod).
const buildMethod = params => ({
  validate: compileXoJsonSchema({ type: 'object', properties: cloneDeep(params) }),
})

describe('checkParams()', () => {
  it('renames ignorable (?-suffixed) params', () => {
    const params = JSON.parse('{"foo?": 1, "bar": 2}')
    checkParams({}, params)
    assert.deepEqual(params, { foo: 1, bar: 2 })
  })

  it('refuses `__proto__?` instead of replacing the prototype of params', () => {
    const params = JSON.parse('{"__proto__?": {"email": "admin@example.org"}}')
    assert.throws(() => checkParams({}, params), isInvalidParameters)
    assert.equal(Object.getPrototypeOf(params), Object.prototype)
    assert.equal(params.email, undefined)
  })

  it('refuses an own `__proto__` param', () => {
    const params = JSON.parse('{"__proto__": {"email": "admin@example.org"}}')
    assert.throws(() => checkParams({}, params), isInvalidParameters)
  })
})

describe('session.signIn params', () => {
  // Regression: a `null` password reached LDAP and became an unauthenticated bind
  const method = buildMethod(signIn.params)

  for (const badPassword of [null, 42, true, {}, []]) {
    it(`rejects a non-string password (${JSON.stringify(badPassword)})`, () => {
      assert.throws(
        () => checkParams(method, { username: 'alice', password: badPassword }),
        error => invalidParameters.is(error, ({ errors }) => Array.isArray(errors) && errors.length > 0)
      )
    })
  }

  it('rejects an unknown credentials key', () => {
    assert.throws(() => checkParams(method, { username: 'alice', password: 'p', evil: true }))
  })

  for (const params of [
    { username: 'alice', password: 'secret' },
    { email: 'alice@corp.local', password: 'secret' },
    { email: 'alice@corp.local', password: 'secret', otp: '123456' },
    { token: 'a-token' },
  ]) {
    it(`accepts ${JSON.stringify(params)}`, () => {
      checkParams(method, params)
    })
  }
})

describe('vm.createCloudInitConfigDrive params', () => {
  // Regression: `coreos` is read by the method but was not declared, so the
  // API rejected it as an additional property
  const method = buildMethod(createCloudInitConfigDrive.params)
  const base = { vm: 'vm-id', sr: 'sr-id', config: '#cloud-config' }

  it('accepts the boolean `coreos` param', () => {
    checkParams(method, { ...base, coreos: true })
    checkParams(method, { ...base, coreos: false })
  })

  it('does not require `coreos`', () => {
    checkParams(method, { ...base, networkConfig: 'net' })
  })

  it('rejects a non-boolean `coreos`', () => {
    assert.throws(() => checkParams(method, { ...base, coreos: 'yes' }))
  })
})
