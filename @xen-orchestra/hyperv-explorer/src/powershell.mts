import type { PowerShellHost } from './types.mjs'

export type HypervErrorCode = 'VM_NOT_FOUND' | 'POWERSHELL_FAILED'

export class HypervError extends Error {
  readonly code: HypervErrorCode
  readonly vmId?: string

  constructor(code: HypervErrorCode, message: string, { vmId, cause }: { vmId?: string; cause?: unknown } = {}) {
    super(message, { cause })
    this.name = 'HypervError'
    this.code = code
    this.vmId = vmId
  }
}

export type ScriptParams = Readonly<Record<string, string>>

type OkEnvelope = { ok: true; result: unknown }
type ErrEnvelope = { ok: false; error: string }
type Envelope = OkEnvelope | ErrEnvelope

function isEnvelope(value: unknown): value is Envelope {
  return typeof value === 'object' && value !== null && 'ok' in value && typeof value.ok === 'boolean'
}

/**
 * Wraps the body of a script so that it reads its parameters from `$xoParams` and outputs, as its last
 * line, a JSON envelope: `{ ok: true, result }` or `{ ok: false, error }`.
 *
 * The parameters are never interpolated in the script: they travel as base64 of their JSON, whose
 * alphabet cannot leave the single-quoted string it is embedded in.
 */
export function buildScript(body: string, params: ScriptParams = {}): string {
  const encodedParams = Buffer.from(JSON.stringify(params), 'utf8').toString('base64')
  return `$ErrorActionPreference = 'Stop'
$xoEnvelope = try {
  $xoParams = ConvertFrom-Json ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encodedParams}')))
  $xoResult = & {
${body}
  }
  @{ ok = $true; result = $xoResult }
} catch {
  @{ ok = $false; error = [string]$_.Exception.Message }
}
ConvertTo-Json -InputObject $xoEnvelope -Depth 8 -Compress
`
}

/**
 * Runs the body of a script on the host, and returns what it output.
 *
 * @throws {HypervError} `VM_NOT_FOUND` when the body threw it, `POWERSHELL_FAILED` for any other failure
 */
export async function runScript(
  powerShell: PowerShellHost,
  body: string,
  params: ScriptParams,
  { signal }: { readonly signal?: AbortSignal } = {}
): Promise<unknown> {
  const { exitCode, stdout, stderr } = await powerShell.runPowerShell(buildScript(body, params), { signal })

  const { vmId } = params
  const noResult = (cause?: unknown): HypervError =>
    new HypervError(
      'POWERSHELL_FAILED',
      `PowerShell exited with code ${exitCode} without a result: ${(stderr || stdout).trim().slice(-1000)}`,
      { cause, vmId }
    )

  // warnings of the cmdlets are written to stdout too, before the envelope
  const lastLine = stdout.trimEnd().split('\n').pop() ?? ''
  let envelope: unknown
  try {
    envelope = JSON.parse(lastLine)
  } catch (cause) {
    throw noResult(cause)
  }
  if (!isEnvelope(envelope)) {
    throw noResult()
  }
  if (envelope.ok) {
    return envelope.result
  }
  if (envelope.error === 'VM_NOT_FOUND') {
    throw new HypervError('VM_NOT_FOUND', `no such VM ${vmId} on the Hyper-V host`, { vmId })
  }
  throw new HypervError('POWERSHELL_FAILED', envelope.error, { vmId })
}
