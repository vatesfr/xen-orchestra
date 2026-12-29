// End-to-end handshake and sealed exchange with pyspnego, the reference NTLM
// implementation, acting as the server (tests/oracle-acceptor.py).
//
// Needs python3 with the `cryptography` module, and the directory containing
// the `spnego` package (pip install --target <directory> pyspnego) in
// NTLM_ORACLE_PYTHONPATH; skipped otherwise.

import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import type { Writable } from 'node:stream'
import { after, before, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import { NtlmClient, type NtlmClientOptions, type NtlmCredentials } from './index.mjs'

const ORACLE_PYTHONPATH = process.env.NTLM_ORACLE_PYTHONPATH
const ACCEPTOR_SCRIPT = fileURLToPath(new URL('../tests/oracle-acceptor.py', import.meta.url))

const SIGNATURE_LENGTH = 16
const AUTHENTICATE_MIC_OFFSET = 72
const TEST_OPTIONS = { timeout: 30_000 }

const DOMAIN_USER: NtlmCredentials = { username: 'User', password: 'Password', domain: 'Domain' }
const LOCAL_USER: NtlmCredentials = { username: 'Zoé', password: 'pässwörd €1' }
const USER_FILE_CONTENT = 'Domain:User:Password\n:Zoé:pässwörd €1\n'

type AcceptorCommand = 'step' | 'unwrap' | 'wrap'

/** A pyspnego NTLM acceptor in a child process: one instance per handshake. */
class OracleAcceptor {
  readonly #stdin: Writable
  readonly #responses: AsyncIterator<string>
  readonly #exited: Promise<unknown>

  constructor(oraclePythonPath: string, userFile: string) {
    const acceptorProcess = spawn('python3', ['-I', ACCEPTOR_SCRIPT, oraclePythonPath], {
      env: { ...process.env, NTLM_USER_FILE: userFile },
      stdio: ['pipe', 'pipe', 'inherit'],
    })
    this.#stdin = acceptorProcess.stdin
    this.#responses = createInterface({ input: acceptorProcess.stdout })[Symbol.asyncIterator]()
    this.#exited = once(acceptorProcess, 'exit')
  }

  async request(command: AcceptorCommand, payload: Buffer): Promise<Buffer> {
    this.#stdin.write(`${command} ${payload.toString('base64')}\n`)
    const response = await this.#responses.next()
    if (response.done === true) {
      throw new Error('the oracle acceptor exited')
    }
    const [status, encodedResult = ''] = response.value.split(' ')
    const result = Buffer.from(encodedResult, 'base64')
    if (status !== 'ok') {
      throw new Error(`oracle acceptor: ${result.toString()}`)
    }
    return result
  }

  async stop(): Promise<void> {
    this.#stdin.end()
    await this.#exited
  }
}

describe(
  'NtlmClient against the pyspnego acceptor',
  { skip: ORACLE_PYTHONPATH === undefined && 'NTLM_ORACLE_PYTHONPATH is not set' },
  () => {
    let directory: string
    let userFile: string

    before(async () => {
      directory = await mkdtemp(join(tmpdir(), 'vates-ntlm-'))
      userFile = join(directory, 'users.txt')
      await writeFile(userFile, USER_FILE_CONTENT)
    })

    after(async () => {
      await rm(directory, { recursive: true })
    })

    async function withAcceptor(test: (acceptor: OracleAcceptor) => Promise<void>): Promise<void> {
      assert.ok(ORACLE_PYTHONPATH !== undefined)
      const acceptor = new OracleAcceptor(ORACLE_PYTHONPATH, userFile)
      try {
        await test(acceptor)
      } finally {
        await acceptor.stop()
      }
    }

    /** Run the handshake; the acceptor fails the last step if it rejects the NT response or the MIC. */
    async function authenticate(
      acceptor: OracleAcceptor,
      credentials: NtlmCredentials,
      options?: NtlmClientOptions
    ): Promise<NtlmClient> {
      const client = new NtlmClient(credentials, options)
      const challengeMessage = await acceptor.request('step', client.createNegotiateMessage())
      const lastToken = await acceptor.request('step', client.createAuthenticateMessage(challengeMessage))
      assert.equal(lastToken.length, 0)
      return client
    }

    async function assertClientToServer(client: NtlmClient, acceptor: OracleAcceptor, plaintext: Buffer) {
      const { signature, ciphertext } = client.wrap(plaintext)
      const unwrapped = await acceptor.request('unwrap', Buffer.concat([signature, ciphertext]))
      assert.deepEqual(unwrapped, plaintext)
    }

    async function assertServerToClient(client: NtlmClient, acceptor: OracleAcceptor, plaintext: Buffer) {
      const wrapped = await acceptor.request('wrap', plaintext)
      const unwrapped = client.unwrap({
        signature: wrapped.subarray(0, SIGNATURE_LENGTH),
        ciphertext: wrapped.subarray(SIGNATURE_LENGTH),
      })
      assert.deepEqual(unwrapped, plaintext)
    }

    it('authenticates a domain user and exchanges consecutive sealed messages', TEST_OPTIONS, () =>
      withAcceptor(async acceptor => {
        const client = await authenticate(acceptor, DOMAIN_USER, {
          workstation: 'CLIENT',
          targetName: 'HTTP/server.example',
        })

        // several messages in each direction, not strictly alternated: the
        // sequence numbers and the RC4 key streams of the two directions are independent
        await assertClientToServer(client, acceptor, Buffer.from('first request'))
        await assertClientToServer(client, acceptor, randomBytes(100_000))
        await assertServerToClient(client, acceptor, Buffer.from('first response'))
        await assertClientToServer(client, acceptor, Buffer.alloc(0))
        await assertServerToClient(client, acceptor, randomBytes(100_000))
        await assertServerToClient(client, acceptor, Buffer.alloc(0))
        await assertServerToClient(client, acceptor, Buffer.from('last response'))
        await assertClientToServer(client, acceptor, Buffer.from('last request'))
      })
    )

    it('authenticates a user without domain, with non-ASCII credentials and no option', TEST_OPTIONS, () =>
      withAcceptor(async acceptor => {
        const client = await authenticate(acceptor, LOCAL_USER)
        await assertClientToServer(client, acceptor, Buffer.from('request'))
        await assertServerToClient(client, acceptor, Buffer.from('response'))
      })
    )

    it('is rejected with a wrong password', TEST_OPTIONS, () =>
      withAcceptor(async acceptor => {
        const wrongCredentials = { ...DOMAIN_USER, password: 'password' }
        await assert.rejects(authenticate(acceptor, wrongCredentials), /Invalid NTLM response/)
      })
    )

    // shows that the acceptor does verify the MIC of the other tests
    it('is rejected with a tampered MIC', TEST_OPTIONS, () =>
      withAcceptor(async acceptor => {
        const client = new NtlmClient(DOMAIN_USER)
        const challengeMessage = await acceptor.request('step', client.createNegotiateMessage())
        const authenticateMessage = client.createAuthenticateMessage(challengeMessage)
        authenticateMessage[AUTHENTICATE_MIC_OFFSET] ^= 0x01
        await assert.rejects(acceptor.request('step', authenticateMessage), /Invalid MIC/)
      })
    )
  }
)
