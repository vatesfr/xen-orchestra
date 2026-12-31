/**
 * Makes the initialization and the closing of a disk safe to be called several times, even concurrently.
 */
export class DiskLifecycle {
  #initPromise: Promise<void> | undefined
  #closePromise: Promise<void> | undefined
  #initialized = false

  /**
   * Runs open only once
   */
  init(open: () => Promise<void>, label: string): Promise<void> {
    if (this.#initPromise === undefined) {
      if (this.#closePromise !== undefined) {
        return Promise.reject(new Error(`Can't initialize the closed disk ${label}`))
      }
      this.#initPromise = (async () => {
        await open()
        this.#initialized = true
      })()
    }
    return this.#initPromise
  }

  /**
   * Runs close only once, after a pending initialization
   */
  close(close: () => Promise<void>): Promise<void> {
    this.#closePromise ??= (async () => {
      try {
        await this.#initPromise
      } catch {
        // the caller of init has the error
      }
      await close()
    })()
    return this.#closePromise
  }

  isInitialized(): boolean {
    return this.#initialized
  }
}
