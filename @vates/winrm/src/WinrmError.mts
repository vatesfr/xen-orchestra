export type WinrmErrorCode =
  /** the user is authenticated but is not allowed to use WinRM (not an administrator of the host) */
  | 'WINRM_ACCESS_DENIED'
  /** the server refused the credentials */
  | 'WINRM_AUTH_FAILED'
  /** the server answered with a SOAP / WS-Management fault, described by `fault` */
  | 'WINRM_FAULT'
  /** the server answered something this client does not understand */
  | 'WINRM_PROTOCOL'
  /** the server cannot be reached, or stopped answering (DNS, connection, timeout) */
  | 'WINRM_UNREACHABLE'

export interface WinrmFault {
  /** SOAP fault subcode (e.g. `w:TimedOut`), or its code when it has no subcode */
  readonly code: string
  /** numeric code of the `WSManFault` detail (e.g. `2150858793`), when there is one */
  readonly wsmanCode?: number
  readonly message: string
}

export class WinrmError extends Error {
  readonly code: WinrmErrorCode
  readonly host: string
  readonly fault?: WinrmFault

  constructor(
    code: WinrmErrorCode,
    message: string,
    { host, cause, fault }: { readonly host: string; readonly cause?: unknown; readonly fault?: WinrmFault }
  ) {
    super(message, { cause })
    this.name = 'WinrmError'
    this.code = code
    this.host = host
    this.fault = fault
  }
}
