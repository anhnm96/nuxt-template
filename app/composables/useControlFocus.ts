import { defaultDocument } from '@vueuse/core'

export interface UseControlFocusOptions {
  /** Whether the element is a part of the control. Its popup is one, although a teleport moved it away. */
  contains: (el: EventTarget | null) => boolean
  onFocus: () => void
  onBlur: () => void
}

/**
 * Reports when the focus enters and leaves a control as a whole. A native `blur` also fires when the
 * focus moves from the trigger into the popup of the same control, and a form that validates on `blur`
 * would then show an error before the user can choose.
 *
 * A switch to another window reports nothing: the control keeps the focus of its document.
 *
 * It listens on the document, because the popup is not a child of the control and mounts later. See
 * the Select DESIGN.md, "`focus` and `blur` belong to the control".
 */
export function useControlFocus({ contains, onFocus, onBlur }: UseControlFocusOptions) {
  let hasFocus = false

  function report(value: boolean) {
    if (value === hasFocus) return
    hasFocus = value
    if (value) onFocus()
    else onBlur()
  }

  // It also reads a `focusin` outside the control: a control whose focused element a render removed can
  // lose the focus with no `focusout`.
  useEventListener(defaultDocument, 'focusin', (event: FocusEvent) => report(contains(event.target)), { capture: true, passive: true })

  useEventListener(defaultDocument, 'focusout', (event: FocusEvent) => {
    if (!hasFocus || contains(event.relatedTarget)) return
    // At once, so the control reports its `blur` before the next control reports its `focus`.
    if (event.relatedTarget) return report(false)
    // The focus went to `<body>`, and it may return: a Popover restores it in a timer when it closes,
    // and Select moves it to the trigger when the clear button unmounts.
    setTimeout(() => {
      if (!contains(document.activeElement)) report(false)
    })
  }, { capture: true, passive: true })
}
