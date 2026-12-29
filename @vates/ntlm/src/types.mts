export interface NtlmCredentials {
  readonly username: string
  readonly password: string
  readonly domain?: string
}

export interface NtlmClientOptions {
  /** Name of the client machine, sent in the AUTHENTICATE message */
  readonly workstation?: string
  /** SPN of the service the client authenticates to (e.g. `HTTP/host`), sent as `MsvAvTargetName` */
  readonly targetName?: string
}

export interface SealedMessage {
  /** 16 bytes */
  readonly signature: Buffer
  readonly ciphertext: Buffer
}
