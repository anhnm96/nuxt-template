import type { MaybeRefOrGetter, Ref } from 'vue'
import type { UseOptionListReturn } from './useOptionList'

/**
 * Where the Active Option lands when the popup opens.
 *
 * `selected-or-none` leaves no Active Option when nothing is selected. An editable host uses
 * it so that `Enter` after a mouse open means "use my text" and does not commit the first row.
 */
export type OpenPosition = 'selected-or-first' | 'selected-or-last' | 'selected-or-none' | 'none'

export interface UseListboxOpenOptions {
  /** The open state. The host owns it; a Popover and the consumer can both write it. */
  isOpen: Ref<boolean>
  /**
   * The user can change nothing. `open()` refuses, and an open popup closes: a disabled control takes no
   * key, so `Escape` could not close it.
   */
  disabled?: MaybeRefOrGetter<boolean | undefined>
  /**
   * Whether the popup may open now, apart from `disabled`. Checked by `open()` only, so it closes
   * nothing. A host must also give both answers to its Popover as `disabled`, or a mouse click opens
   * what the keyboard refuses.
   */
  canOpen?: () => boolean
  /**
   * The position for `open()` with no argument, and for an open that did not go through
   * `open()` at all.
   */
  defaultPosition: Exclude<OpenPosition, 'none'>
  /**
   * Called while open, when the Visible Options change and no longer hold the Active Option.
   * The host puts the Active Option somewhere valid, or clears it.
   */
  onActiveLost: () => void
  /** Called after the popup closes and the Active Option is cleared. */
  onClose?: () => void
}

/**
 * The open protocol that `Select` and `Autocomplete` share: where the Active Option starts,
 * and how it stays valid while the popup is open.
 *
 * It owns the mechanism only. Whether the popup may open, where an undriven open lands and
 * what replaces a lost Active Option are the host's policy, which is the cut ADR-0012 makes
 * for `useOptionList`. That is also why this is a separate composable and the list does not
 * take `isOpen`.
 */
export function useListboxOpen<T>(list: UseOptionListReturn<T>, options: UseListboxOpenOptions) {
  const { visibleOptions, activeIndex, isSelected, setActiveIndex, scrollActiveIntoView, navigate } = list

  /**
   * Positions the Active Option for a freshly-opened popup. The Selected Option goes to the
   * middle of the view, so the user sees the Options on both sides of it. Without one, the
   * first or the last Option is at an end of the list, so `navigate` and its smallest scroll
   * show it at that edge.
   */
  function positionOnOpen(position: Exclude<OpenPosition, 'none'>) {
    const selected = visibleOptions.value.findIndex(isSelected)
    if (selected !== -1) {
      setActiveIndex(selected)
      scrollActiveIntoView('center')
      return
    }
    if (position === 'selected-or-none') return setActiveIndex(-1)
    navigate(position === 'selected-or-first' ? list.firstReachableIndex() : list.lastReachableIndex())
  }

  /**
   * Set by `open()` so the `isOpen` watcher can tell an open that is already positioned,
   * possibly deliberately to nothing, from one that `open()` did not drive. A mouse click
   * reaches the Popover directly, and a consumer can write `isOpen` itself.
   */
  let openWasHandled = false

  /** Returns whether the popup actually opened; callers must not act on a refused open. */
  function open(position: OpenPosition = options.defaultPosition): boolean {
    if (toValue(options.disabled) || options.canOpen?.() === false) return false
    openWasHandled = true
    options.isOpen.value = true
    if (position === 'none') setActiveIndex(-1)
    else positionOnOpen(position)
    return true
  }

  function close() {
    options.isOpen.value = false
  }

  watch(options.isOpen, (isOpen) => {
    if (!isOpen) {
      setActiveIndex(-1)
      openWasHandled = false
      options.onClose?.()
      return
    }
    if (!openWasHandled) positionOnOpen(options.defaultPosition)
  })

  // A re-narrowing, or `items` that arrive late, can remove the Active Option from the list.
  watch(visibleOptions, () => {
    if (!options.isOpen.value) return
    // `activeIndex` already scans the new list for this answer, and the template reads it
    // through `activeDescendantId` on the same tick. A second scan here would repeat it.
    if (activeIndex.value !== -1) return
    options.onActiveLost()
  })

  watch(() => toValue(options.disabled), isDisabled => isDisabled && close())

  return { open, close }
}
