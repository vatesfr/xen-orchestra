export type VhdxErrorCode =
  | 'VHDX_BASE_NOT_FOUND'
  | 'VHDX_BLOCK_NOT_PRESENT'
  | 'VHDX_INVALID'
  | 'VHDX_LOG_NOT_EMPTY'
  | 'VHDX_OPEN_FAILED'
  | 'VHDX_PARENT_MISMATCH'
  | 'VHDX_PARENT_NOT_FOUND'
  | 'VHDX_SHORT_READ'
  | 'VHDX_UNSUPPORTED'

/**
 * `context` (path of the file, block index, …) is copied on the error
 */
export class VhdxError extends Error {
  readonly code: VhdxErrorCode

  constructor(code: VhdxErrorCode, message: string, context: Readonly<Record<string, unknown>> = {}, cause?: unknown) {
    super(message, { cause })
    this.name = 'VhdxError'
    Object.assign(this, context)
    this.code = code
  }
}
