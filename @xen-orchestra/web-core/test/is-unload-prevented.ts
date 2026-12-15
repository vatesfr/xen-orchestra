/**
 * Whether the page refuses to unload as the user closes or reloads the tab: dispatches a `beforeunload` event on
 * `window` and reads whether a listener prevented it (the browser then shows its leave-page dialog).
 */
export function isUnloadPrevented() {
  const event = new Event('beforeunload', { cancelable: true })

  window.dispatchEvent(event)

  return event.defaultPrevented
}
