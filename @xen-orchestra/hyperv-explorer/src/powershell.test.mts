import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { FAILURE_STDOUT, VM_NOT_FOUND_STDOUT } from './fixtures/inventory.fixture.mjs'
import { buildScript, HypervError, runScript } from './powershell.mjs'
import type { PowerShellHost, PowerShellResult } from './types.mjs'

function hostAnswering(result: Partial<PowerShellResult>): PowerShellHost {
  return { runPowerShell: async () => ({ exitCode: 0, stdout: '', stderr: '', ...result }) }
}

describe('buildScript', () => {
  const BODY = '(Get-VM -Id $xoParams.vmId).Name'
  const ENCODED_PARAMS = /FromBase64String\('([A-Za-z0-9+/=]*)'\)/

  it('never lets a parameter change the script', () => {
    const reference = buildScript(BODY, { vmId: 'a' }).replace(ENCODED_PARAMS, '')
    for (const vmId of [
      `'; Remove-VM * -Force; '`,
      `"; Remove-VM * -Force; "`,
      '$(Remove-VM * -Force)',
      '`n`"; Remove-VM * -Force',
      "')))\nRemove-VM * -Force\n((('",
      "'@\nRemove-VM * -Force\n@'",
      'é日本 \u2019 \u0000',
    ]) {
      const script = buildScript(BODY, { vmId })
      const encodedParams = ENCODED_PARAMS.exec(script)?.[1]
      assert.ok(encodedParams, vmId)
      assert.deepEqual(JSON.parse(Buffer.from(encodedParams, 'base64').toString('utf8')), { vmId })
      assert.equal(script.replace(ENCODED_PARAMS, ''), reference, vmId)
    }
  })

  it('embeds the body as it is', () => {
    assert.ok(buildScript(BODY).includes(`\n${BODY}\n`))
  })
})

describe('runScript', () => {
  it('returns the result of the envelope, and passes the signal', async () => {
    const { signal } = new AbortController()
    const calls: Array<[string, { readonly signal?: AbortSignal } | undefined]> = []
    const powerShell: PowerShellHost = {
      async runPowerShell(script, options) {
        calls.push([script, options])
        return { exitCode: 0, stdout: '{"result":{"name":"é日本"},"ok":true}\r\n', stderr: '' }
      },
    }
    assert.deepEqual(await runScript(powerShell, 'body', { vmId: 'x' }, { signal }), { name: 'é日本' })
    assert.deepEqual(calls, [[buildScript('body', { vmId: 'x' }), { signal }]])
  })

  it('throws VM_NOT_FOUND with the id of the VM', async () => {
    await assert.rejects(
      runScript(hostAnswering({ stdout: VM_NOT_FOUND_STDOUT }), 'body', { vmId: 'some-id' }),
      (error: unknown) => error instanceof HypervError && error.code === 'VM_NOT_FOUND' && error.vmId === 'some-id'
    )
  })

  it('throws POWERSHELL_FAILED with the message of PowerShell, ignoring the warnings before the envelope', async () => {
    await assert.rejects(
      runScript(hostAnswering({ stdout: FAILURE_STDOUT }), 'body', {}),
      (error: unknown) =>
        error instanceof HypervError &&
        error.code === 'POWERSHELL_FAILED' &&
        error.message === "Cannot find path 'C:\\does-not-exist' because it does not exist."
    )
  })

  it('throws POWERSHELL_FAILED when there is no envelope', async () => {
    for (const result of [
      { exitCode: 1, stderr: 'Missing closing ) in expression.' },
      { exitCode: 0, stdout: 'not JSON' },
      { exitCode: 0, stdout: '"a string is not an envelope"' },
    ]) {
      await assert.rejects(
        runScript(hostAnswering(result), 'body', { vmId: 'some-id' }),
        (error: unknown) =>
          error instanceof HypervError &&
          error.code === 'POWERSHELL_FAILED' &&
          error.vmId === 'some-id' &&
          error.message.includes(`code ${result.exitCode}`) &&
          error.message.includes(result.stderr ?? result.stdout)
      )
    }
  })
})
