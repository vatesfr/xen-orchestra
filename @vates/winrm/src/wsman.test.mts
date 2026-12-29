import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { XMLParser } from 'fast-xml-parser'

import { readFixture } from './fixtures.fixture.mjs'
import {
  buildCommand,
  buildCreateShell,
  buildDeleteShell,
  buildReceive,
  buildSend,
  parseCommandResponse,
  parseCreateShellResponse,
  parseFault,
  parseReceiveResponse,
  WSMAN_FAULT_OPERATION_TIMEOUT,
} from './wsman.mjs'

// The requests of the fixtures have been built by pywinrm 0.5.0 (tests/capture-fixtures.py) and accepted by Windows.

const parser = new XMLParser({ ignoreAttributes: false, parseTagValue: false })

/** Content of an envelope, without the declarations of the namespaces: pywinrm declares some it does not use. */
function content(xml: string): unknown {
  const { 'env:Envelope': envelope } = parser.parse(xml) as { 'env:Envelope': Record<string, unknown> }
  return Object.fromEntries(Object.entries(envelope).filter(([name]) => !name.startsWith('@_xmlns:')))
}

/** What identifies a request of pywinrm. */
function target(request: string): {
  to: string
  messageId: string
  operationTimeoutSeconds: number
  shellId: string
  commandId: string
} {
  const read = (pattern: RegExp): string => pattern.exec(request)?.[1] ?? ''
  return {
    to: read(/<a:To>([^<]+)</),
    messageId: read(/<a:MessageID>([^<]+)</),
    operationTimeoutSeconds: Number(read(/<w:OperationTimeout>PT(\d+)S</)),
    shellId: read(/<w:Selector Name="ShellId">([^<]+)</),
    commandId: read(/CommandId="([^"]+)"/),
  }
}

describe('requests', () => {
  it('creates a shell as pywinrm', () => {
    const request = readFixture('create-request.xml')

    assert.deepEqual(content(buildCreateShell(target(request))), content(request))
  })

  it('runs a command as pywinrm', () => {
    const request = readFixture('command-request.xml')
    const args = /<rsp:Arguments>([^<]+)</.exec(request)?.[1] ?? ''

    assert.deepEqual(content(buildCommand(target(request), { command: 'powershell.exe', args })), content(request))
  })

  it('sends the standard input as pywinrm', () => {
    const request = readFixture('send-request.xml')
    const data = Buffer.from(readFixture('script.ps1'))

    assert.deepEqual(
      content(buildSend(target(request), { data, end: true })),
      // pywinrm declares the namespace of the stream once more
      content(request.replace(/(<rsp:Stream [^>]*) xmlns:rsp="[^"]+"/, '$1'))
    )
    assert.match(buildSend(target(request), { data, end: false }), / End="false">/)
  })

  it('receives the output as pywinrm', () => {
    const request = readFixture('receive-request.xml')

    assert.deepEqual(content(buildReceive(target(request))), content(request))
  })

  it('deletes the shell as pywinrm', () => {
    const request = readFixture('delete-request.xml')

    assert.deepEqual(content(buildDeleteShell(target(request))), content(request))
  })

  it('escapes what it is given', () => {
    const request = buildCommand(target(readFixture('command-request.xml')), { command: 'a<b>&"c"', args: "'d'" })
    const { 'env:Body': body } = content(request) as { 'env:Body': unknown }

    assert.deepEqual(body, { 'rsp:CommandLine': { 'rsp:Command': 'a<b>&"c"', 'rsp:Arguments': "'d'" } })
  })
})

describe('answers', () => {
  it('reads the id of the created shell', () => {
    const shellId = parseCreateShellResponse(readFixture('create-response.xml'))

    assert.equal(shellId, target(readFixture('command-request.xml')).shellId)
    assert.match(shellId, /^[0-9A-F-]{36}$/)
  })

  it('reads the id of the command', () => {
    const commandId = parseCommandResponse(readFixture('command-response.xml'))

    assert.equal(commandId, target(readFixture('receive-request.xml')).commandId)
    assert.match(commandId, /^[0-9A-F-]{36}$/)
  })

  it('reads the output and the exit code of a command which has exited', () => {
    const { stdout, stderr, exitCode } = parseReceiveResponse(readFixture('receive-response.xml'))

    assert.equal(stdout.toString(), 'héllo ✓\r\n')
    assert.match(stderr.toString(), /^raw stderr\r\n#< CLIXML\r\n<Objs .*<S S="warning">a wärning<\/S><\/Objs>$/)
    assert.equal(exitCode, 3)
  })

  it('joins the pieces of a stream in order', () => {
    // a run of pywinrm: stdout and stderr are interleaved, in 3 pieces each
    const { stdout, stderr, exitCode } = parseReceiveResponse(readFixture('pywinrm-receive-response.xml'))

    assert.equal(stdout.toString(), 'hello\r\n{"answer":42}\r\n')
    assert.match(
      stderr.toString(),
      /^#< CLIXML\r\nthis goes to stderr\r\n<Objs .*Preparing modules for first use\..*<\/Objs>$/
    )
    assert.equal(exitCode, 3)
  })

  it('joins the pieces of a character split between two pieces', () => {
    const response = readFixture('receive-running-response.xml').replace(
      /<rsp:Stream .*<\/rsp:Stream>/,
      // é
      '<rsp:Stream Name="stdout">ww==</rsp:Stream><rsp:Stream Name="stdout">qQ==</rsp:Stream>'
    )

    assert.equal(parseReceiveResponse(response).stdout.toString(), 'é')
  })

  it('has no exit code while the command is running', () => {
    const { stdout, stderr, exitCode } = parseReceiveResponse(readFixture('receive-running-response.xml'))

    assert.equal(stdout.toString(), 'started\r\n')
    assert.equal(stderr.length, 0)
    assert.equal(exitCode, undefined)
  })

  it('refuses an answer which is not the expected one', () => {
    const fault = readFixture('receive-timeout-response.xml')

    assert.throws(() => parseCreateShellResponse(fault), /no shell id/)
    assert.throws(() => parseCommandResponse(fault), /no command id/)
    assert.throws(() => parseReceiveResponse(fault), /no ReceiveResponse/)
    assert.throws(() => parseReceiveResponse('HTTP Error 500'), /not a SOAP envelope/)
  })
})

describe('parseFault()', () => {
  it('reads the fault of a Receive when the command wrote nothing during the operation timeout', () => {
    assert.deepEqual(parseFault(readFixture('receive-timeout-response.xml')), {
      code: 'w:TimedOut',
      wsmanCode: WSMAN_FAULT_OPERATION_TIMEOUT,
      message: 'The WS-Management service cannot complete the operation within the time specified in OperationTimeout.',
    })
  })

  it('reads the fault of an operation on a shell which no longer exists', () => {
    const fault = parseFault(readFixture('receive-deleted-shell-response.xml'))

    assert.equal(fault?.code, 'w:InvalidSelectors')
    assert.equal(fault?.wsmanCode, 2150858843)
    assert.match(fault?.message ?? '', /shell was not found/)
  })

  it('reads the fault answered to a user who is not an administrator', () => {
    const fault = parseFault(readFixture('create-access-denied-response.xml'))

    assert.equal(fault?.code, 'w:AccessDenied')
    assert.equal(fault?.wsmanCode, 5)
    assert.match(fault?.message ?? '', /Access is denied/)
  })

  it('is undefined for what is not a fault', () => {
    assert.equal(parseFault(readFixture('create-response.xml')), undefined)
    assert.equal(parseFault(''), undefined)
    assert.equal(parseFault('HTTP Error 500'), undefined)
  })
})
