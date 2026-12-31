import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { readFixture } from './fixtures.fixture.mjs'
import { BOOTSTRAP, encodeScript, POWERSHELL_ARGUMENTS, STDIN_CHUNK_SIZE } from './script.mjs'

describe('POWERSHELL_ARGUMENTS', () => {
  it('carries the bootstrap as pywinrm encodes it', () => {
    // tests/capture-fixtures.py has run tests/fixtures/bootstrap.ps1 on a Windows Server 2022
    assert.equal(BOOTSTRAP, readFixture('bootstrap.ps1'))
    assert.ok(readFixture('command-request.xml').includes(`<rsp:Arguments>${POWERSHELL_ARGUMENTS}</rsp:Arguments>`))
  })

  it('fits in a command line', () => {
    assert.ok(POWERSHELL_ARGUMENTS.length < 2000)
  })
})

describe('encodeScript()', () => {
  it('encodes a script in UTF-8, in one chunk when it is small', () => {
    // the script and the standard input which pywinrm has sent for it
    const stdin = /<rsp:Stream [^>]*>([^<]*)</.exec(readFixture('send-request.xml'))?.[1]

    const chunks = encodeScript(readFixture('script.ps1'))

    assert.equal(chunks.length, 1)
    assert.equal(chunks[0].toString('base64'), stdin)
  })

  it('splits a large script, even inside a character', () => {
    const script = 'é'.repeat(STDIN_CHUNK_SIZE) + 'x'

    const chunks = encodeScript(script)

    assert.deepEqual(
      chunks.map(chunk => chunk.length),
      [STDIN_CHUNK_SIZE, STDIN_CHUNK_SIZE, 1]
    )
    assert.equal(Buffer.concat(chunks).toString(), script)

    assert.deepEqual(
      encodeScript('aéb', 2).map(chunk => chunk.toString('hex')),
      ['61c3', 'a962']
    )
  })

  it('gives an empty chunk for an empty script: the standard input still has to be closed', () => {
    assert.deepEqual(encodeScript(''), [Buffer.alloc(0)])
  })
})
