import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { readFixture } from './fixtures.fixture.mjs'
import { parseUsername, readAnswer } from './WinrmClient.mjs'
import { WinrmError } from './WinrmError.mjs'
import { parseCommandResponse, WSMAN_FAULT_OPERATION_TIMEOUT } from './wsman.mjs'

describe('parseUsername()', () => {
  it('splits the domain of a down-level logon name', () => {
    assert.deepEqual(parseUsername('EXAMPLE\\jdoe'), { username: 'jdoe', domain: 'EXAMPLE' })
  })

  it('has no domain for a bare user name, a local account or a user principal name', () => {
    assert.deepEqual(parseUsername('Administrator'), { username: 'Administrator' })
    assert.deepEqual(parseUsername('.\\Administrator'), { username: 'Administrator', domain: undefined })
    assert.deepEqual(parseUsername('jdoe@example.org'), { username: 'jdoe@example.org' })
  })
})

describe('readAnswer()', () => {
  const HOST = 'hyperv.example.org'

  function rejection(statusCode: number, body: string): WinrmError {
    try {
      readAnswer(HOST, { statusCode, body }, parseCommandResponse)
    } catch (error) {
      assert.ok(error instanceof WinrmError)
      assert.equal(error.host, HOST)
      return error
    }
    assert.fail('an error is expected')
  }

  it('reads the content of a 200', () => {
    const body = readFixture('command-response.xml')

    assert.match(readAnswer(HOST, { statusCode: 200, body }, parseCommandResponse), /^[0-9A-F-]{36}$/)
  })

  it('reports a 200 which is not the expected answer', () => {
    const error = rejection(200, readFixture('create-response.xml'))

    assert.equal(error.code, 'WINRM_PROTOCOL')
    assert.match(String(error.cause), /no command id/)
  })

  it('reports the fault of a 500', () => {
    const error = rejection(500, readFixture('receive-timeout-response.xml'))

    assert.equal(error.code, 'WINRM_FAULT')
    assert.equal(error.fault?.code, 'w:TimedOut')
    assert.equal(error.fault?.wsmanCode, WSMAN_FAULT_OPERATION_TIMEOUT)
  })

  it('reports an access which is denied', () => {
    const error = rejection(500, readFixture('create-access-denied-response.xml'))

    assert.equal(error.code, 'WINRM_ACCESS_DENIED')
    assert.equal(error.message, 'hyperv.example.org denied the access: Access is denied.')
  })

  it('reports an error without a body, as the 413 of Windows to a message which is too large', () => {
    const error = rejection(413, '')

    assert.equal(error.code, 'WINRM_PROTOCOL')
    assert.equal(error.message, 'unexpected answer of hyperv.example.org (HTTP 413)')
  })

  it('does not read a fault in a 200', () => {
    assert.equal(rejection(200, readFixture('receive-timeout-response.xml')).code, 'WINRM_PROTOCOL')
  })
})
