import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { decodeClixml } from './clixml.mjs'
import { readFixture } from './fixtures.fixture.mjs'
import { parseReceiveResponse } from './wsman.mjs'

const OBJS = '<Objs Version="1.1.0.1" xmlns="http://schemas.microsoft.com/powershell/2004/04">'

describe('decodeClixml()', () => {
  it('decodes the error and the warning of a script, after what the script wrote itself on stderr', () => {
    // stderr of tests/fixtures/script.ps1 on Windows Server 2022
    const stderr = parseReceiveResponse(readFixture('receive-response.xml')).stderr.toString()
    assert.match(stderr, /^raw stderr\r\n#< CLIXML\r\n<Objs /)

    assert.equal(
      decodeClixml(stderr),
      [
        'raw stderr',
        "Get-Item : Cannot find path 'C:\\xo-winrm-does-not-exist' because it does not exist.",
        'At line:3 char:1',
        '+ Get-Item C:\\xo-winrm-does-not-exist',
        '+ ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
        '    + CategoryInfo          : ObjectNotFound: (C:\\xo-winrm-does-not-exist:String) [Get-Item], ItemNotFoundException',
        '    + FullyQualifiedErrorId : PathNotFound,Microsoft.PowerShell.Commands.GetItemCommand',
        ' ',
        'WARNING: a wärning',
        '',
      ].join('\r\n')
    )
  })

  it('drops the progress records', () => {
    // a run of pywinrm, which does not disable them: text written between the header and the document, which only
    // contains progress records
    const stderr = parseReceiveResponse(readFixture('pywinrm-receive-response.xml')).stderr.toString()
    assert.match(stderr, /^#< CLIXML\r\nthis goes to stderr\r\n<Objs .*<Obj S="progress"/)

    assert.equal(decodeClixml(stderr), 'this goes to stderr\r\n')
  })

  it('names the streams which are not the error one', () => {
    // what Windows PowerShell 5.1 writes for Write-Verbose, Write-Debug, Write-Warning and Write-Information
    const stderr =
      `#< CLIXML\r\n${OBJS}<S S="verbose">v1</S><S S="debug">d1</S><S S="warning">w1</S><S S="warning">w2</S>` +
      '<Obj S="information" RefId="0"><ToString>i1</ToString><Props><S N="MessageData">i1</S></Props></Obj></Objs>'

    assert.equal(decodeClixml(stderr), 'VERBOSE: v1\r\nDEBUG: d1\r\nWARNING: w1\r\nWARNING: w2\r\n')
  })

  it('decodes the escaped characters', () => {
    const stderr = `#< CLIXML\r\n${OBJS}<S S="Error">a &lt;b&gt; &amp; c_x0009_d_x005F_x000A_ _xD83D__xDE00__x000D__x000A_</S></Objs>`

    assert.equal(decodeClixml(stderr), 'a <b> & c\td_x000A_ 😀\r\n')
  })

  it('keeps what is not CLIXML', () => {
    assert.equal(decodeClixml(''), '')
    assert.equal(decodeClixml('plain <Objs> text\r\n'), 'plain <Objs> text\r\n')
    // a document which is not complete
    assert.equal(decodeClixml(`${OBJS}<S S="Error">trunca`), `${OBJS}<S S="Error">trunca`)
  })
})
