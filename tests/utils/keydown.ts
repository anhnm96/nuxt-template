/** Sends a `keydown` to the element. The returned event says whether the page cancelled the key. */
export function keydown(element: Element, init: KeyboardEventInit) {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
  // Vue drops an event of the same millisecond as the mount. Vue Test Utils sets the same field.
  Object.assign(event, { _vts: Date.now() + 1 })
  element.dispatchEvent(event)
  return event
}
