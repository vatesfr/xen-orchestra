export type NtlmErrorCode =
  /** `unwrap()` received a message whose signature does not match */
  | 'NTLM_BAD_SIGNATURE'
  /** the CHALLENGE message is malformed */
  | 'NTLM_INVALID_CHALLENGE'
  /** a method has been called out of order */
  | 'NTLM_INVALID_STATE'
  /** the CHALLENGE message is well-formed but the server did not negotiate what this client requires */
  | 'NTLM_UNSUPPORTED_CHALLENGE'

export class NtlmError extends Error {
  readonly code: NtlmErrorCode

  constructor(code: NtlmErrorCode, message: string) {
    super(message)
    this.name = 'NtlmError'
    this.code = code
  }
}
