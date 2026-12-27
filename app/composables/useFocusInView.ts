import type { MaybeRefOrGetter } from 'vue'

/**
 * Keeps the focused element in view when its scroll box changes height.
 *
 * A Popover limits the height of its content only when it places it, and that is after a Host moves
 * focus inside. The browser scrolls to an element when it gets focus and not when the box shrinks later.
 *
 * It scrolls only the box, because `scrollIntoView` also scrolls the page. A user who scrolled the
 * focused element out of view stays where they are.
 */
export function useFocusInView(scrollBox: MaybeRefOrGetter<HTMLElement | null>) {
  const heights = new WeakMap<HTMLElement, number>()

  useResizeObserver(() => toValue(scrollBox), () => {
    const box = toValue(scrollBox)
    if (!box) return
    // Each open mounts a new box, which has no previous height.
    const previousHeight = heights.get(box) ?? Infinity
    heights.set(box, box.clientHeight)

    const focused = document.activeElement
    if (!focused || focused === box || !box.contains(focused)) return

    const boxRect = box.getBoundingClientRect()
    const rect = focused.getBoundingClientRect()
    // The enter transition of a Popover scales the box, and `scrollTop` is not scaled.
    const scale = boxRect.height / box.offsetHeight || 1
    const top = (rect.top - boxRect.top) / scale
    const bottom = (rect.bottom - boxRect.top) / scale
    if (top < 0 || bottom > previousHeight) return
    if (bottom > box.clientHeight) box.scrollTop += Math.ceil(bottom - box.clientHeight)
  })
}
