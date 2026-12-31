declare module '@vates/otp' {
  export function generateTotp(opts: { secret: string }): Promise<string>
  export function verifyTotp(token: string, opts: { secret: string }): Promise<boolean>
}
