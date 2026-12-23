const resizeObservers = new Set<ManualResizeObserver>()

class ManualResizeObserver {
  constructor(readonly callback: ResizeObserverCallback) {}

  observe() {
    resizeObservers.add(this)
  }

  unobserve() {}

  disconnect() {
    resizeObservers.delete(this)
  }
}

/**
 * Replaces `ResizeObserver`, which happy-dom never notifies, by one that `notifyResize` notifies. To call in a
 * `beforeEach`, with `vi.unstubAllGlobals()` in the `afterEach`.
 */
export function stubResizeObserver() {
  resizeObservers.clear()
  vi.stubGlobal('ResizeObserver', ManualResizeObserver)
}

/**
 * Notifies every observer that is observing an element, as the browser does once it has laid the page out again. The
 * callbacks receive no entry: they read the sizes they need from the elements.
 */
export function notifyResize() {
  resizeObservers.forEach(observer => observer.callback([], observer as unknown as ResizeObserver))
}
