declare module '@vates/obfuscate' {
  export const OBFUSCATED_VALUE: string
  export function redactUrlPath(string: string, replacement?: string): string
}
