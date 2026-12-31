// Ambient declarations for untyped external packages used by this module.

declare module 'promise-toolbox' {
  /**
   * Reject the promise it is bound to with a `TimeoutError` if it does not
   * settle within `delay` milliseconds. Used as `pTimeout.call(promise, delay)`.
   */
  interface PTimeout {
    call<T>(promise: Promise<T>, delay: number): Promise<T>
  }
  export const pTimeout: PTimeout
}
