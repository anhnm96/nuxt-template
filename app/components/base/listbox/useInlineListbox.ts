import type { Ref, ShallowRef } from 'vue'
import type { ListboxClickPart } from './context'
import type { ListOption, UseOptionListReturn } from '~/composables/list/useOptionList'

export interface UseInlineListboxOptions<T> {
  list: UseOptionListReturn<T>
  /** The Search Query. The host owns it, because `useOptionList` reads it. */
  query: Ref<string>
  /** Holds the list and its search field. The Active Option moves by hover only while this has the focus. */
  root: Readonly<ShallowRef<HTMLElement | null>>
  /** The `role="listbox"` element, which takes the focus on a press. */
  listEl: () => HTMLElement | null | undefined
  /** The user can check several Options, so the list has ranges and `Ctrl`+`A`. */
  multiple: () => boolean
  /**
   * The user can change nothing. The host also removes the `tabindex` of the list, but the list can
   * still have the focus: it had it before, or the browser lets `Tab` reach a list that scrolls.
   */
  disabled?: () => boolean
  /** Whether a range can check the Option, and whether a range can start from it. */
  isCheckable: (option: ListOption<T>) => boolean
  /**
   * Where the focus puts the Active Option when the list has none. Without it, or when it returns
   * `-1`, that is the first Option.
   */
  startIndex?: () => number
  /**
   * The user acted on an Option by a click, `Enter` or `Space`. `part` is `check` for a click on the
   * check area and for `Space` in a `multiple` list. `range` is `true` with `Shift`.
   */
  act: (option: ListOption<T>, part: ListboxClickPart, range: boolean) => void
  /** Changes the state of one Option. */
  toggle: (option: ListOption<T>) => void
  /** Checks Options that are not checked. */
  add: (options: ListOption<T>[]) => void
  toggleAll: () => void
}

/** The keys that the search field gives to the list. The field keeps the others for its text. */
const FIELD_LIST_KEYS = new Set(['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp'])

/**
 * The behaviour of a listbox that is in the page and has the focus itself: where the Active Option
 * goes, the keys of the list and of its search field, and ranges. `Listbox` and each list of a
 * `TransferList` use it. A list in a popup does not: its trigger or its field has the focus.
 *
 * It holds no selection. What an action does to an Option stays with the host. See DESIGN.md,
 * "A listbox in the page".
 */
export function useInlineListbox<T>(options: UseInlineListboxOptions<T>) {
  const { list, query, isCheckable } = options
  const isDisabled = () => options.disabled?.() ?? false
  const { visibleOptions, activeKey, activeIndex, activeOption, activeDescendantId, isSelected, nav, navigate, firstReachableIndex } = list

  // Not `useFocusWithin`: it listens from the tick after the mount, so it misses an `autofocus`.
  const activeElement = useActiveElement()
  const hasFocus = computed(() => isNodeInside(options.root.value, activeElement.value))

  // ------------------------------------------------------------- Active Option

  // Without the focus there is no Active Option to follow, and a search must not make one.
  const { onUserMove } = useActiveFollowsSearch(list, {
    query,
    canFollow: () => activeKey.value !== null || hasFocus.value,
  })

  // The host can take the Active Option away, for example by a Transfer. The Option that is now at
  // its position takes its place, so a keyboard user can continue from there.
  watch(visibleOptions, (now, before) => {
    if (activeKey.value === null || activeIndex.value !== -1) return
    const position = before.findIndex(option => option.key === activeKey.value)
    navigate(Math.min(position, now.length - 1))
  })

  /** The list starts with no Active Option. Focus gives it one, and a return keeps it. */
  function onFocus() {
    if (isDisabled() || activeIndex.value !== -1) return
    const start = options.startIndex?.() ?? -1
    navigate(start === -1 ? firstReachableIndex() : start)
  }

  /** Without a scroll: a scroll under the pointer would move another Row under it. */
  function activate(index: number) {
    list.setActiveIndex(index)
    onUserMove()
  }

  /** Only the focus gives the list an Active Option. Without it, the `:hover` style shows the Row. */
  function hoverIndex(index: number) {
    if (hasFocus.value) activate(index)
  }

  /**
   * A press on a Row does not move the focus, so the list takes it. The press of the Row comes
   * first, so `onFocus` finds its Active Option.
   */
  function onListMousedown() {
    if (!isDisabled() && !hasFocus.value) options.listEl()?.focus({ preventScroll: true, focusVisible: false })
  }

  /**
   * The search field, from its first focus. `onFieldFocus` takes it from the event, because the field can
   * be in a slot of the consumer. Before that, it needs no `aria-activedescendant`.
   */
  const fieldEl = shallowRef<HTMLElement | null>(null)

  function onFieldFocus(event: FocusEvent) {
    fieldEl.value = event.target as HTMLElement
    onFocus()
  }

  // A binding in the template of the host would render the host, and with it every Row, on each move.
  // See DESIGN.md, "The attribute of the Active Option does not render the host".
  for (const target of [options.listEl, fieldEl]) {
    watch([target, activeDescendantId], ([el, id]) => {
      if (id) el?.setAttribute('aria-activedescendant', id)
      else el?.removeAttribute('aria-activedescendant')
    }, { flush: 'post' })
  }

  // -------------------------------------------------------------------- checks

  /** The Key of the Option that the user last toggled, or reached with `Shift` and an arrow. A range starts here. */
  let anchor: Key | null = null

  /** Checks every Option from the anchor to `option`, and unchecks none. The anchor stays. */
  function checkRange(option: ListOption<T>) {
    const visible = visibleOptions.value
    const to = visible.indexOf(option)
    const at = anchor === null ? -1 : visible.findIndex(o => o.key === anchor)
    const from = at === -1 ? to : at
    const range = visible.slice(Math.min(from, to), Math.max(from, to) + 1)
      .filter(o => isCheckable(o) && !isSelected(o))
    if (range.length) options.add(range)
    if (at === -1 && isCheckable(option)) anchor = option.key
  }

  /**
   * Checks or unchecks the Option. With `range`, checks the Options from the anchor to it and unchecks
   * none. A list without checks has no range.
   */
  function check(option: ListOption<T>, range: boolean) {
    if (range && options.multiple()) return checkRange(option)
    options.toggle(option)
    if (isCheckable(option)) anchor = option.key
  }

  function toggleAll() {
    options.toggleAll()
    anchor = null
  }

  /** `Shift` and an arrow: moves the Active Option and checks the Option it reaches. */
  function extend(step: 1 | -1) {
    nav.move(step, false)
    onUserMove()
    const option = activeOption.value
    if (!option || !isCheckable(option)) return
    if (!isSelected(option)) options.add([option])
    anchor = option.key
  }

  // ---------------------------------------------------------------------- keys

  /** A held key is one press, or each repeat would toggle the Option again. */
  function actOnActive(event: KeyboardEvent, part: ListboxClickPart = 'row') {
    if (activeOption.value && !event.repeat) options.act(activeOption.value, part, part === 'check' && event.shiftKey)
  }

  /** `handleFirst` gets each key of the list first, also in a disabled list. It returns `true` for a key that it uses. */
  function onListKeydown(event: KeyboardEvent, handleFirst: (event: KeyboardEvent) => boolean) {
    // The key belongs to a control in a row. The list itself keeps the focus while the user moves in it.
    if (event.target !== event.currentTarget) return
    if (handleFirst(event)) return
    // The browser keeps its own keys, so the user can still scroll the list.
    if (isDisabled()) return
    const isMultiple = options.multiple()
    if (event.key === ' ' || event.key === 'Enter') {
      // Typeahead keeps Space inside a buffer, for a Label of two words.
      if (event.key === ' ' && nav.isTyping()) return nav.handleKeydown(event)
      event.preventDefault()
      return actOnActive(event, event.key === ' ' && isMultiple ? 'check' : 'row')
    }
    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'a') {
      // Also without checks: the browser would select the text of the page.
      event.preventDefault()
      if (isMultiple && !event.repeat) toggleAll()
      return
    }
    // Without checks, the list has no range. `Shift` and an arrow only move the Active Option.
    if (isMultiple && event.shiftKey && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault()
      return extend(event.key === 'ArrowDown' ? 1 : -1)
    }
    if (nav.handleKeydown(event)) onUserMove()
  }

  function onFieldKeydown(event: KeyboardEvent) {
    // The `Enter` that ends an IME composition must not act on an Option.
    if (isComposing(event)) return
    if (event.key === 'Enter') {
      event.preventDefault()
      return actOnActive(event)
    }
    if (event.key === 'Escape' && query.value) {
      // The search has text, so `Escape` clears it and does not close a dialog around the list.
      event.preventDefault()
      event.stopPropagation()
      query.value = ''
      return
    }
    if (FIELD_LIST_KEYS.has(event.key) && !event.shiftKey && nav.handleKeydown(event)) onUserMove()
  }

  /**
   * What makes a text field control the list. The field is a combobox that is always expanded, so
   * the arrows and `Enter` reach the list. The host adds `aria-controls`. See DESIGN.md.
   */
  const fieldProps = {
    'role': 'combobox',
    'aria-expanded': 'true',
    'aria-autocomplete': 'list',
    'onFocus': onFieldFocus,
    'onKeydown': onFieldKeydown,
    'onInput': onAndroidCompositionStep(text => (query.value = text)),
  } as const

  function onOptionClick(option: ListOption<T>, event?: MouseEvent, part: ListboxClickPart = 'row') {
    // The press moved the Active Option already. A click with no press, such as one from
    // assistive technology, must move it too.
    activate(visibleOptions.value.indexOf(option))
    options.act(option, part, event?.shiftKey ?? false)
  }

  return {
    hasFocus,
    activate,
    hoverIndex,
    check,
    toggleAll,
    onFocus,
    onListMousedown,
    onListKeydown,
    fieldProps,
    onOptionClick,
  }
}
