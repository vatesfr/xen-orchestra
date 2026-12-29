import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { createServer as createHttpServer, type Server as HttpServer } from 'node:http'
import { connect, createServer, type Server, type Socket } from 'node:net'
import { after, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

import { WinrmClient, WinrmError, type PowerShellResult, type WinrmClientOptions } from './index.mjs'

// Against a real Windows host, with its default WinRM configuration:
//
//   WINRM_TEST_HOST=… WINRM_TEST_USERNAME=… WINRM_TEST_PASSWORD=… yarn test-integration
//
// Optional:
// - WINRM_ORACLE_PYTHONPATH: directory in which pywinrm has been installed
//   (`pip install --target <directory> pywinrm`), to compare with what it gets
// - WINRM_TEST_STANDARD_USERNAME / WINRM_TEST_STANDARD_PASSWORD: a local
//   account of the host which is a member of the Remote Management Users
//   group, but not an administrator

const {
  WINRM_ORACLE_PYTHONPATH: oraclePath,
  WINRM_TEST_HOST: host,
  WINRM_TEST_PASSWORD: password,
  WINRM_TEST_STANDARD_PASSWORD: standardPassword,
  WINRM_TEST_STANDARD_USERNAME: standardUsername,
  WINRM_TEST_USERNAME: username,
} = process.env

const WINRM_PORT = 5985
const KIB = 1024

const delay = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms))

/** The host of the lab is shared, and sometimes unreachable or frozen: a call which it did not answer is run again. */
async function insist<T>(fn: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; ++attempt) {
    try {
      return await fn()
    } catch (error) {
      const noAnswer =
        error instanceof WinrmError && (error.code === 'WINRM_UNREACHABLE' || error.fault?.code === 'w:TimedOut')
      if (attempt === 5 || !noAnswer) {
        throw error
      }
      await delay(5000)
    }
  }
}

/** What pywinrm gets for the same script. */
async function runOracle(script: string): Promise<{ exitCode: number; stdout: string }> {
  const child = promisify(execFile)(
    'python3',
    ['-I', fileURLToPath(new URL('../tests/oracle-run-ps.py', import.meta.url)), oraclePath ?? ''],
    { maxBuffer: 64 * KIB * KIB }
  )
  child.child.stdin?.end(script)
  const { exitCode, stdout } = JSON.parse((await child).stdout) as { exitCode: number; stdout: string }
  return { exitCode, stdout: Buffer.from(stdout, 'base64').toString() }
}

/** Forwards TCP connections to the host, and breaks them on demand. */
class TcpProxy {
  readonly #server: Server
  readonly #sockets = new Set<Socket>()
  connections = 0
  /** what happens to the next data sent by the client */
  nextRequest: 'forward' | 'drop the connection' | 'forward on a new connection' = 'forward'

  constructor(targetHost: string) {
    this.#server = createServer(downstream => {
      ++this.connections
      this.#track(downstream)
      const connectUpstream = (): Socket => {
        const socket = connect(WINRM_PORT, targetHost)
        this.#track(socket)
        socket.on('data', chunk => downstream.write(chunk))
        return socket
      }
      let upstream = connectUpstream()
      downstream.on('close', () => upstream.destroy())
      downstream.on('data', chunk => {
        const action = this.nextRequest
        this.nextRequest = 'forward'
        if (action === 'drop the connection') {
          downstream.destroy()
          return
        }
        if (action === 'forward on a new connection') {
          upstream.destroy()
          upstream = connectUpstream()
        }
        upstream.write(chunk)
      })
    })
  }

  #track(socket: Socket): void {
    this.#sockets.add(socket)
    // a broken connection is what these tests are about
    socket.on('error', () => socket.destroy())
    socket.on('close', () => this.#sockets.delete(socket))
  }

  async listen(): Promise<number> {
    await new Promise<void>(resolve => this.#server.listen(0, '127.0.0.1', resolve))
    return (this.#server.address() as { port: number }).port
  }

  closeConnections(): void {
    for (const socket of this.#sockets) {
      socket.destroy()
    }
  }

  async close(): Promise<void> {
    this.closeConnections()
    await new Promise(resolve => this.#server.close(resolve))
  }
}

describe('WinrmClient', { skip: host === undefined || username === undefined || password === undefined }, () => {
  const options: WinrmClientOptions = { host: host ?? '', username: username ?? '', password: password ?? '' }
  const client = new WinrmClient(options)
  const run = (script: string): Promise<PowerShellResult> => insist(() => client.runPowerShell(script))

  after(() => client.close())

  it('runs a script', async () => {
    const result = await run('Write-Output "hello from $env:COMPUTERNAME"')

    assert.match(result.stdout, /^hello from [\w-]+\r\n$/)
    assert.deepEqual({ ...result, stdout: '' }, { exitCode: 0, stdout: '', stderr: '' })
  })

  it('runs Windows PowerShell 5.1 without progress records, with an UTF-8 console', async () => {
    const result = await run(
      '"$($PSVersionTable.PSVersion.Major).$($PSVersionTable.PSVersion.Minor) $ProgressPreference $([Console]::OutputEncoding.WebName)"'
    )

    assert.deepEqual(result, { exitCode: 0, stdout: '5.1 SilentlyContinue utf-8\r\n', stderr: '' })
  })

  it('returns the exit code of the script', async () => {
    assert.deepEqual(await run('"before"; exit 3; "after"'), { exitCode: 3, stdout: 'before\r\n', stderr: '' })
  })

  it('returns 1 and the error for an uncaught terminating error', async () => {
    const result = await run('$ErrorActionPreference = "Stop"\nGet-Item C:\\xo-winrm-does-not-exist\n"after"')

    assert.equal(result.exitCode, 1)
    assert.equal(result.stdout, '')
    assert.match(
      result.stderr,
      /^Get-Item : Cannot find path 'C:\\xo-winrm-does-not-exist' because it does not exist\.\r\n/
    )
    assert.match(result.stderr, /\r\n {4}\+ FullyQualifiedErrorId : PathNotFound,/)
    assert.doesNotMatch(result.stderr, /CLIXML|<Objs|_x000D_/)
  })

  it('returns 0 when the script ends on an error which does not terminate it', async () => {
    // unlike `powershell -Command`, which pywinrm uses
    const result = await run('Get-Item C:\\xo-winrm-does-not-exist')

    assert.equal(result.exitCode, 0)
    assert.match(result.stderr, /^Get-Item : Cannot find path /)
  })

  it('returns 1 and the error for a script which cannot be parsed', async () => {
    const result = await run('"before"\nfunction Broken {\n')

    assert.equal(result.exitCode, 1)
    assert.equal(result.stdout, '')
    assert.match(result.stderr, /\r\n\+ function Broken \{\r\n.*\r\nMissing closing '\}' in statement block/s)
  })

  it('returns what the script writes on stderr', async () => {
    const result = await run(
      '[Console]::Error.WriteLine("raw é")\nGet-Item C:\\xo-winrm-does-not-exist\nWrite-Warning "a wärning"\n"done"'
    )

    assert.equal(result.exitCode, 0)
    assert.equal(result.stdout, 'done\r\n')
    assert.match(result.stderr, /^raw é\r\nGet-Item : Cannot find path .*\r\nWARNING: a wärning\r\n$/s)
    assert.doesNotMatch(result.stderr, /CLIXML|<Objs|_x000D_/)
  })

  it('round-trips characters which are not ASCII', async () => {
    const text = 'héllo wörld ✓ 日本語 😀 «ÿ»'

    const result = await run(`Write-Output '${text}'\n'${text}'.Length\n[Console]::Error.WriteLine('${text}')`)

    assert.deepEqual(result, { exitCode: 0, stdout: `${text}\r\n${text.length}\r\n`, stderr: `${text}\r\n` })
  })

  it('runs a script of more than 100 KiB with multi-line constructs, sent in several pieces', async () => {
    const functions = Array.from(
      { length: 400 },
      (_, index) => `function Get-Value${index} {
  param([int] $Factor)

  try {
    if ($Factor -lt 0) {
      throw 'negative'
    }
    $text = @'
value ${index} of a here-string, with 'quotes', "double quotes" and $dollars
  on two lines — ${'#'.repeat(40)}
'@
    return $Factor * ${index} + $text.Length - $text.Length
  } catch {
    return -1
  }
}
`
    ).join('\n')
    const script = `${functions}
$sum = 0
foreach ($index in 0..399) {
  $sum += & "Get-Value$index" 2
}
"sum=$sum"
exit 7
`
    assert.ok(Buffer.byteLength(script) > 100 * KIB)

    assert.deepEqual(await run(script), { exitCode: 7, stdout: `sum=${399 * 400}\r\n`, stderr: '' })
  })

  it('returns an output of several MiB', async () => {
    // 4096 lines of 1024 bytes
    const result = await run('1..4096 | ForEach-Object { "$_".PadLeft(8, "0") + ("x" * 1014) }')

    assert.equal(result.exitCode, 0)
    assert.equal(result.stdout.length, 4 * KIB * KIB)
    const lines = result.stdout.split('\r\n')
    assert.equal(lines.pop(), '')
    for (const [index, line] of lines.entries()) {
      assert.equal(line, String(index + 1).padStart(8, '0') + 'x'.repeat(1014))
    }
  })

  it('waits for a script which runs longer than the operation timeout', async () => {
    const start = Date.now()

    const result = await run('"started"\nStart-Sleep -Seconds 90\n"done"')

    assert.deepEqual(result, { exitCode: 0, stdout: 'started\r\ndone\r\n', stderr: '' })
    assert.ok(Date.now() - start >= 90_000)
  })

  it('runs 20 calls in a row', async t => {
    const durations: number[] = []
    for (let call = 0; call < 20; ++call) {
      const start = performance.now()
      assert.deepEqual(await run(`"call ${call}"`), { exitCode: 0, stdout: `call ${call}\r\n`, stderr: '' })
      durations.push(performance.now() - start)
    }
    durations.sort((a, b) => a - b)
    t.diagnostic(
      `per call: median ${durations[10].toFixed(0)} ms, min ${durations[0].toFixed(0)} ms, max ${durations[19].toFixed(0)} ms`
    )
  })

  it('runs concurrent calls one after the other', async () => {
    const results = await Promise.all([0, 1, 2, 3, 4].map(call => run(`Start-Sleep -Milliseconds 200; "call ${call}"`)))

    assert.deepEqual(
      results,
      [0, 1, 2, 3, 4].map(call => ({ exitCode: 0, stdout: `call ${call}\r\n`, stderr: '' }))
    )
  })

  it('gets the same result as pywinrm', { skip: oraclePath === undefined }, async () => {
    for (const script of [
      'Write-Output ("hello from " + $env:COMPUTERNAME)',
      '$PSVersionTable.PSVersion.ToString(); [Environment]::UserName; (Get-Location).Path',
      'Get-VM | Sort-Object Name | Select-Object Name, Generation | ConvertTo-Json -Compress',
      '"before"\nexit 3',
      'throw "failure"',
      '1..2000 | ForEach-Object { "line $_ " + ("y" * 100) }',
    ]) {
      const { exitCode, stdout } = await run(script)

      assert.deepEqual({ exitCode, stdout }, await runOracle(script), script)
    }
  })

  it('terminates the script when the call is aborted', async () => {
    const mutex = `Global\\xo-winrm-test-${randomUUID()}`
    const isRunning = async (): Promise<string> =>
      (await run(`$mutex = $null; [Threading.Mutex]::TryOpenExisting('${mutex}', [ref] $mutex)`)).stdout.trim()
    const reason = new Error('no longer needed')
    const controller = new AbortController()

    const aborted = client.runPowerShell(
      `$mutex = New-Object Threading.Mutex($false, '${mutex}')\nStart-Sleep -Seconds 120`,
      {
        signal: controller.signal,
      }
    )
    // the next call waits for its turn: it runs while the script sleeps
    const other = new WinrmClient(options)
    try {
      await delay(5000)
      assert.equal(
        (
          await insist(() =>
            other.runPowerShell(`$mutex = $null; [Threading.Mutex]::TryOpenExisting('${mutex}', [ref] $mutex)`)
          )
        ).stdout.trim(),
        'True'
      )
    } finally {
      await other.close()
    }

    const start = Date.now()
    controller.abort(reason)
    await assert.rejects(aborted, error => error === reason)

    assert.ok(Date.now() - start < 5000, `aborted in ${Date.now() - start} ms`)
    assert.equal(await isRunning(), 'False')
  })

  it('rejects immediately when the signal is already aborted', async () => {
    const reason = new Error('too late')

    await assert.rejects(
      client.runPowerShell('"never"', { signal: AbortSignal.abort(reason) }),
      error => error === reason
    )
  })

  it('authenticates again after the server has closed the connection', async () => {
    const proxy = new TcpProxy(options.host)
    const proxied = new WinrmClient({ ...options, host: '127.0.0.1', port: await proxy.listen() })
    try {
      assert.equal((await insist(() => proxied.runPowerShell('"first"'))).stdout, 'first\r\n')
      assert.equal((await insist(() => proxied.runPowerShell('"same connection"'))).stdout, 'same connection\r\n')
      assert.equal(proxy.connections, 1)

      // an idle connection closed by the server
      proxy.closeConnections()
      await delay(100)
      assert.equal((await proxied.runPowerShell('"second"')).stdout, 'second\r\n')
      assert.equal(proxy.connections, 2)

      // an idle connection which the server closes while the next request is on its way
      proxy.nextRequest = 'drop the connection'
      assert.equal((await proxied.runPowerShell('"third"')).stdout, 'third\r\n')
      assert.equal(proxy.connections, 3)

      // a request which reaches the server on a connection which is not authenticated
      proxy.nextRequest = 'forward on a new connection'
      assert.equal((await proxied.runPowerShell('"fourth"')).stdout, 'fourth\r\n')
      assert.equal(proxy.connections, 4)
    } finally {
      await proxied.close()
      await proxy.close()
    }
  })

  it('reports refused credentials', async () => {
    const refused = new WinrmClient({ ...options, password: `${options.password}-wrong` })

    await assert.rejects(
      insist(() => refused.runPowerShell('"never"')),
      (error: unknown) =>
        error instanceof WinrmError &&
        error.code === 'WINRM_AUTH_FAILED' &&
        error.host === options.host &&
        !error.message.includes(options.password)
    )
    await refused.close()
  })

  it(
    'reports an account which may use WinRM but is not an administrator',
    { skip: standardUsername === undefined },
    async () => {
      const standard = new WinrmClient({
        ...options,
        username: standardUsername ?? '',
        password: standardPassword ?? '',
      })

      await assert.rejects(
        insist(() => standard.runPowerShell('"never"')),
        (error: unknown) => error instanceof WinrmError && error.code === 'WINRM_ACCESS_DENIED'
      )
      await standard.close()
    }
  )

  it('reports a port which does not speak HTTP', async () => {
    // SMB
    const notHttp = new WinrmClient({ ...options, port: 445 })

    await assert.rejects(
      notHttp.runPowerShell('"never"'),
      (error: unknown) => error instanceof WinrmError && error.code === 'WINRM_UNREACHABLE'
    )
    await notHttp.close()
  })

  it('can be closed twice, and used again', async () => {
    const closed = new WinrmClient(options)
    assert.equal((await insist(() => closed.runPowerShell('"open"'))).stdout, 'open\r\n')

    await closed.close()
    await closed.close()

    assert.equal((await insist(() => closed.runPowerShell('"again"'))).stdout, 'again\r\n')
    await closed.close()
  })
})

describe('WinrmClient, without a Windows host', () => {
  const credentials = { username: 'user', password: 'password' }

  async function listen(server: Server | HttpServer): Promise<number> {
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    return (server.address() as { port: number }).port
  }

  it('reports a host which cannot be reached', async () => {
    // nothing listens on this port
    const server = createServer()
    const port = await listen(server)
    await new Promise(resolve => server.close(resolve))
    const client = new WinrmClient({ ...credentials, host: '127.0.0.1', port })

    await assert.rejects(
      client.runPowerShell('"never"'),
      (error: unknown) =>
        error instanceof WinrmError &&
        error.code === 'WINRM_UNREACHABLE' &&
        error.host === '127.0.0.1' &&
        (error.cause as { code?: string }).code === 'ECONNREFUSED'
    )
    await client.close()
  })

  for (const [what, statusCode, headers] of [
    ['is not a WinRM endpoint', 404, {}],
    ['does not accept the Negotiate authentication', 401, { 'WWW-Authenticate': 'Basic realm="WSMAN"' }],
  ] as const) {
    it(`reports an HTTP server which ${what}`, async () => {
      const server = createHttpServer((_request, response) => response.writeHead(statusCode, headers).end())
      const client = new WinrmClient({ ...credentials, host: '127.0.0.1', port: await listen(server) })
      try {
        await assert.rejects(
          client.runPowerShell('"never"'),
          (error: unknown) =>
            error instanceof WinrmError &&
            error.code === 'WINRM_PROTOCOL' &&
            error.message.includes(`(HTTP ${statusCode})`) &&
            !error.message.includes(credentials.password)
        )
      } finally {
        await client.close()
        server.closeAllConnections()
        await new Promise(resolve => server.close(resolve))
      }
    })
  }
})
