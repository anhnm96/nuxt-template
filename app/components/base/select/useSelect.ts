import type { MaybeRefOrGetter, Ref } from 'vue'
import type { FilterFn, ListOption, OptionAccessors, OptionValueOf } from '~/composables/useOptionList'

/**
 * The option-list model — Items to Options, filtering, Groups, Visible Options and the Active
 * Option — lives in `useOptionList`, which `Autocomplete` shares. What stays here is the policy
 * this widget applies to it: who owns the Query, when the popup may open, and the keymap.
 * See ADR-0012.
 */

/**
 * What `v-model` carries, given the selection mode. `M` is threaded from Select's `multiple`
 * prop, whose `M & boolean` declaration is load-bearing — see that prop's note, or ADR-0003.
 */
export type SelectModel<T, VK, M extends boolean>
  = M extends true ? OptionValueOf<T, VK>[] : MaybeNull<OptionValueOf<T, VK>>

export interface UseSelectOptions<T> {
  /** Raw `items`: Options when flat, Groups when `itemChildren` is set. */
  items: MaybeRefOrGetter<any[]>
  /** The `item*` accessors, passed to `useOptionList` as they are. */
  accessors: MaybeRefOrGetter<OptionAccessors<T>>
  /** Base id for the control; Option ids derive from it. */
  id: MaybeRefOrGetter<string>
  isOpen: Ref<boolean>
  searchable?: MaybeRefOrGetter<boolean | undefined>
  /**
   * How an Option is matched, and optionally ranked. See `FilterFn`. Defaults to a substring
   * match on the Label or a Keyword that ignores case and accents, in the order of `items`.
   */
  filterFn?: MaybeRefOrGetter<FilterFn<T> | undefined>
  /** The parent narrows `items` itself (server-side search); render them untouched. */
  externalFilter?: MaybeRefOrGetter<boolean | undefined>
  disabled?: MaybeRefOrGetter<boolean | undefined>
  /** The options list is not yet authoritative. Blocks opening when there is nothing to show. */
  loading?: MaybeRefOrGetter<boolean | undefined>
  /** Clears the selection. `Delete`/`Backspace` on the closed trigger calls it. */
  onClear?: () => void
  /** Whether there is anything to clear right now. */
  canClear?: MaybeRefOrGetter<boolean | undefined>
  /** The currently selected Values — zero or one in single mode, many when `multiple`. */
  selectedValues: MaybeRefOrGetter<unknown[]>
  /** The component decides whether this replaces or toggles, and whether to close. */
  onSelect: (option: ListOption<T>) => void
}

function isPrintableKey(event: KeyboardEvent) {
  return event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey
}

export function useSelect<T>(options: UseSelectOptions<T>) {
  /** The Search Query. Internal, and reset on close — see `onClose` below. */
  const query = ref('')

  const list = useOptionList<T>({
    items: options.items,
    accessors: options.accessors,
    id: options.id,
    query,
    filterFn: () => toValue(options.filterFn),
    // `externalFilter` means the parent owns narrowing; render `items` untouched.
    skipFilter: () => toValue(options.externalFilter),
    selectedValues: () => toValue(options.selectedValues),
    // Arrows clamp here where a Menu wraps. See DESIGN.md — "Clamp, not wrap".
    loop: false,
    // A Search field owns the printable keys wherever there is one.
    typeahead: () => !(toValue(options.searchable) ?? false),
    componentName: 'Select',
  })

  const { allOptions, groups, visibleOptions, activeKey, activeOption, activeDescendantId, keyOfValue, selectedKeys, isSelected, setActiveIndex, setScrollToIndex, navigate, nav } = list

  // -------------------------------------------------------------- open / close

  /**
   * Nothing to show and nothing to do: the popup would be an empty box with a spinner the
   * trigger is already showing. Blocking here (rather than in the click handler) keeps mouse
   * and keyboard consistent — otherwise the Select would refuse to open by click but open on
   * ArrowDown.
   */
  const isBlocked = computed(() =>
    !!toValue(options.loading) && allOptions.value.length === 0)

  const { open, close } = useListboxOpen(list, {
    isOpen: options.isOpen,
    canOpen: () => !toValue(options.disabled) && !isBlocked.value,
    // A mouse click opens the Popover directly. It positions the way `ArrowDown` does, so
    // the current selection is highlighted and scrolled into view.
    defaultPosition: 'selected-or-first',
    onActiveLost: () => navigate(nav.firstEnabled()),
    onClose() {
      // The Search Query resets on close — a stale invisible filter is a confusing state
      // to come back to.
      query.value = ''
      nav.resetTypeahead()
    },
  })

  // ------------------------------------------------------------------ keyboard

  function selectActive() {
    const option = activeOption.value
    if (!option || option.disabled) return
    options.onSelect(option)
  }

  function handleClosedKeydown(event: KeyboardEvent, searchable: boolean) {
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault()
        return open(event.altKey ? 'none' : 'selected-or-first')
      case 'ArrowUp':
        event.preventDefault()
        return open('selected-or-last')
      case 'Enter':
      case ' ':
        event.preventDefault()
        return open()
      case 'Delete':
      case 'Backspace':
        // Unambiguous only while closed: once open there is a query these keys must edit.
        if (!toValue(options.canClear)) return
        event.preventDefault()
        return options.onClear?.()
    }
    if (!isPrintableKey(event)) return
    // A refused open (disabled, or loading with nothing to show) must leave no trace:
    // seeding the query anyway would survive until the *next* close and silently filter
    // the list the first time the user genuinely opens it.
    if (!open('none')) return
    event.preventDefault()
    if (!searchable) return nav.typeahead(event.key)
    // DOM focus is on the trigger, so this keystroke would be swallowed by the
    // search input that is about to take focus. Seed it instead.
    query.value = event.key
  }

  function handleOpenKeydown(event: KeyboardEvent, searchable: boolean) {
    // `Home`, `End` and ⌘+arrow on an Apple platform do not go through the shared keymap, which
    // ignores an edge it cannot reach. Passing `-1` on to `navigate` is what clears the Active
    // Option when every Visible Option is disabled.
    const edge = nav.edgeOf(event)
    if (edge) {
      event.preventDefault()
      return navigate(edge === 'first' ? nav.firstEnabled() : nav.lastEnabled())
    }
    switch (event.key) {
      case 'ArrowUp':
        // Caught before the shared keymap, which would read the arrow as a move.
        if (event.altKey) {
          event.preventDefault()
          return close()
        }
        break
      case 'Enter':
        event.preventDefault()
        return selectActive()
      case ' ':
        // When searchable, Space must type a space — otherwise searching "call of duty"
        // selects something mid-word.
        if (searchable) return
        // Inside a Typeahead buffer, Space is part of the typed text. The shared keymap takes it.
        if (nav.isTyping()) break
        event.preventDefault()
        return selectActive()
      case 'Tab':
        // "Focus moved" and "value changed" are never the same gesture: no commit.
        return close()
    }
    // The arrows, the page keys and Typeahead. It prevents the default on what it takes and
    // leaves everything else alone, including every printable key while searchable.
    nav.handleKeydown(event)
    // Escape is handled by Popover, which owns dismissal for every host.
  }

  function handleKeydown(event: KeyboardEvent) {
    if (toValue(options.disabled)) return
    const searchable = toValue(options.searchable) ?? false
    if (options.isOpen.value) return handleOpenKeydown(event, searchable)
    handleClosedKeydown(event, searchable)
  }

  return {
    query,
    allOptions,
    groups,
    visibleOptions,
    isBlocked,
    activeKey,
    activeDescendantId,
    selectedKeys,
    isSelected,
    keyOfValue,
    open,
    close,
    setActiveIndex,
    setScrollToIndex,
    handleKeydown,
  }
}

export type UseSelectReturn<T> = ReturnType<typeof useSelect<T>>
