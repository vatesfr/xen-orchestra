const resizeObservers = new Set<ManualResizeObserver>()

class ManualResizeObserver {
  readonly elements = new Set<Element>()

  constructor(readonly callback: ResizeObserverCallback) {}

  observe(element: Element) {
    this.elements.add(element)
    resizeObservers.add(this)
  }

  unobserve(element: Element) {
    this.elements.delete(element)
  }

  disconnect() {
    this.elements.clear()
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
 * Notifies every observer that is observing an element, or only the observers of `element` when given, as the browser
 * does once it has laid the page out again. The callbacks receive no entry: they read the sizes they need from the
 * elements.
 */
export function notifyResize(element?: Element) {
  resizeObservers.forEach(observer => {
    if (element === undefined || observer.elements.has(element)) {
      observer.callback([], observer as unknown as ResizeObserver)
    }
  })
}
