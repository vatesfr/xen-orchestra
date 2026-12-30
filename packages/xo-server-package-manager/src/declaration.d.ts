declare module 'xo-common/api-errors.js' {
  export function incorrectState(state: {
    actual: unknown
    expected: unknown
    object: unknown
    property: string
  }): Error
  export function invalidParameters(message?: string, errors?: unknown): Error
}
