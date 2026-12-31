declare module 'promise-toolbox/timeout' {
  // a function taking the promise as `this`: only its `call()` form is typed, which is how it is used
  declare const timeout: {
    /** rejects with a `TimeoutError` if `promise` is still pending after `ms` */
    call<T>(promise: PromiseLike<T>, ms: number): Promise<T>
  }
  export default timeout
}
