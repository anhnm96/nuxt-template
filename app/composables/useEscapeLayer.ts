import type { Ref } from 'vue'

/** The open layers of the page, with the topmost one last. */
const openLayers: symbol[] = []

/**
 * Calls `onEscape` when the user presses `Escape` and this layer is the topmost open one. A layer
 * covers the page, such as a dialog or the full view mode. The layer that opened last is on top.
 *
 * The listener is on the window, which gets the event last, so everything in the layer sees the key
 * first. A component that uses the key must stop the event, as a Popover does.
 * `defaultPrevented` is not a sign that something used the key: a ProseMirror editor cancels every
 * `Escape`.
 */
export function useEscapeLayer(isOpen: Readonly<Ref<boolean>>, onEscape: () => void) {
  // A server render would add the layers of every request to one list.
  if (import.meta.server) return

  const id = Symbol('escape-layer')

  function remove() {
    const index = openLayers.indexOf(id)
    if (index !== -1) openLayers.splice(index, 1)
  }

  watch(isOpen, (open) => {
    if (open) openLayers.push(id)
    else remove()
  }, { immediate: true })
  onScopeDispose(remove)

  useEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || isComposing(event) || openLayers.at(-1) !== id) return
    event.stopImmediatePropagation()
    onEscape()
  })
}
