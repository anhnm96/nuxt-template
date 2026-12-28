/** Sends a `mousedown` to the element. A cancelled one leaves the focus where it is. */
export function isPressCancelled(element: Element) {
  return !element.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
}
