import type { ShallowRef } from 'vue'
import type { DisclosureContext } from './context'

const HEIGHT = '--collapsible-content-height'

/**
 * `true` while find in page opens a section. Every section of the page then changes without an
 * animation, so that the match does not move after the browser scrolls to it.
 */
let revealing = false

/**
 * Shows, hides and animates the content of a disclosure. The height variable exists only while the
 * height moves, so that CSS `auto` applies at all other times. See DESIGN.md.
 */
export function useCollapse(
  content: Readonly<ShallowRef<HTMLElement | null>>,
  { open, disabled, setOpen, triggerEl }: DisclosureContext,
) {
  /** The content is closed, but stays on screen until its height reaches zero. */
  const closing = shallowRef(false)
  // Each change gets a number, so that an old animation cannot hide content that opened again.
  let run = 0

  const hidden = computed(() => {
    if (open.value || closing.value) return undefined
    // Find in page must not reveal a section that the user cannot open.
    return disabled.value ? '' : 'until-found'
  })

  // It runs before the render, so it can read the height on screen and the focused element.
  watch(open, async (isOpen) => {
    const el = content.value
    if (!el) return
    const current = ++run

    // Focus in content that closes would go to the page body.
    if (!isOpen && el.contains(document.activeElement)) triggerEl.value?.focus({ preventScroll: true })

    if (revealing) return settle(el)

    // Not `getBoundingClientRect`: a parent that scales would change the height.
    const from = el.offsetHeight
    closing.value = !isOpen
    await nextTick()
    if (current !== run) return

    el.toggleAttribute('data-animating', true)
    el.style.setProperty(HEIGHT, `${from}px`)
    // A forced reflow commits the start height, so that the transition runs from it.
    void el.offsetHeight
    el.style.setProperty(HEIGHT, isOpen ? `${el.scrollHeight}px` : '0px')

    // Only the height transition. An endless animation of the consumer never finishes.
    const transitions = (el.getAnimations?.() ?? []).filter(animation => (animation as CSSTransition).transitionProperty === 'height')
    await Promise.allSettled(transitions.map(animation => animation.finished))
    if (current === run) settle(el)
  })

  function settle(el: HTMLElement) {
    closing.value = false
    el.removeAttribute('data-animating')
    el.style.removeProperty(HEIGHT)
  }

  /** Handles `beforematch`. The content opens at once, because the browser scrolls to the match. */
  function reveal() {
    revealing = true
    setOpen(true)
    // The browser removes `hidden` after the event, so a microtask can be too early.
    setTimeout(() => {
      revealing = false
      if (hidden.value !== undefined) content.value?.setAttribute('hidden', hidden.value)
    })
  }

  return { hidden, closing, reveal }
}
