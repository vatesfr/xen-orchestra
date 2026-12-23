declare module 'golike-defer' {
  type Cb = () => Promise<unknown> | unknown

  export type Defer = ((cb: Cb) => void) & {
    onFailure: (cb: Cb) => void
    onSuccess: (cb: Cb) => void
  }

  function defer<R, A extends Array<unknown>>(fn: ($defer: Defer, ...args: A) => R): (...args: A) => R

  export { defer }
}
