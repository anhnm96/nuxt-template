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
  /**
   * Loads the next page into `items` when the user reaches the end of the list. See
   * `useListEnd`.
   */
  loadMore?: MaybeRefOrGetter<(() => unknown) | undefined>
  /** Clears the selection. `Delete`/`Backspace` on the closed trigger calls it. */
  onClear?: () => void
  /** Whether there is anything to clear right now. */
  canClear?: MaybeRefOrGetter<boolean | undefined>
  /**
   * The Label of a Row before the Options that selects every Option the Search Query matches
   * and that is enabled, or unselects them when all are selected. Omit for no Row. See DESIGN.md — "Select all".
   */
  selectAll?: MaybeRefOrGetter<string | undefined>
  /**
   * A Row after the Options that the view pins at the end of the list, such as "Create new".
   * Give an object to add the Row, with `disabled` for its state. Using it calls `onSelect` with
   * that Row, which `isAction` tells apart. Omit, or give `null`, for no Row. The Row has no
   * Label: the consumer draws its content. See DESIGN.md — "Action Row".
   */
  action?: MaybeRefOrGetter<{ disabled: boolean } | null | undefined>
  /** The currently selected Values — zero or one in single mode, many when `multiple`. */
  selectedValues: MaybeRefOrGetter<unknown[]>
  /** The component decides whether this replaces or toggles, and whether to close. */
  onSelect: (option: ListOption<T>) => void
}

/** The Key of the select-all Row. A symbol, so it is never the Key of an Option. */
const SELECT_ALL_KEY = Symbol('select-all')

/** The Key of the action Row. A symbol, so it is never the Key of an Option. */
const ACTION_KEY = Symbol('action')

/** A Row that is not an Item, such as the select-all Row. It has no Item and no Value. */
function syntheticRow<T>(key: symbol, label: string, disabled: boolean, id: string): ListOption<T> {
  return { item: undefined as T, key, value: undefined, label, keywords: [], disabled, id, group: '' }
}

/** The action Row shows also when the Search Query matches nothing: it can act on the Search Query. */
function actionRow<T>(state: { disabled: boolean } | null | undefined, id: string): ListOption<T> | null {
  return state ? syntheticRow(ACTION_KEY, '', state.disabled, `${id}-opt-action`) : null
}

/** No Row when the Search Query matches nothing, so the empty state still shows. */
function selectAllRow<T>(label: string | undefined, id: string, matched: ListOption<T>[]): ListOption<T> | null {
  if (!label || !matched.length) return null
  return syntheticRow(SELECT_ALL_KEY, label, matched.every(option => option.disabled), `${id}-opt-all`)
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
    leading: matched => selectAllRow(toValue(options.selectAll), toValue(options.id), matched),
    trailing: () => actionRow(toValue(options.action), toValue(options.id)),
  })

  const { allOptions, matchedOptions, groups, visibleOptions, activeKey, activeOption, activeDescendantId, keyOfValue, selectedKeys, isSelected, setActiveIndex, setScrollToIndex, navigate, nav } = list

  // ---------------------------------------------------------------- select all

  /** The Options that the select-all Row selects: what the Search Query matches, and is enabled. */
  const selectAllCovers = computed(() => matchedOptions.value.filter(option => !option.disabled))

  const selectAllChecked = computed<boolean | 'mixed'>(() => {
    const covered = selectAllCovers.value
    const count = covered.filter(isSelected).length
    if (count === 0) return false
    return count === covered.length ? true : 'mixed'
  })

  const isSelectAll = (option: ListOption<T>) => option.key === SELECT_ALL_KEY
  const isAction = (option: ListOption<T>) => option.key === ACTION_KEY

  /**
   * The checked state of a Row that is a checkbox over other Options. Other Rows give
   * `undefined`.
   */
  function checkedState(option: ListOption<T>) {
    return isSelectAll(option) ? selectAllChecked.value : undefined
  }

  /**
   * The Values after the user uses the select-all Row: the Values of the Options it covers are
   * added, or removed when all of them are selected. Other selected Values stay.
   */
  function toggleAll(values: readonly unknown[]) {
    const covered = selectAllCovers.value
    if (selectAllChecked.value === true) {
      const removed = new Set(covered.map(option => option.key))
      return values.filter((value) => {
        const key = keyOfValue(value)
        return key === null || !removed.has(key)
      })
    }
    return [...values, ...covered.filter(option => !isSelected(option)).map(option => option.value)]
  }

  // -------------------------------------------------------------- open / close

  /**
   * Nothing to show and nothing to do: the popup would be an empty box with a spinner the
   * trigger is already showing. Blocking here (rather than in the click handler) keeps mouse
   * and keyboard consistent — otherwise the Select would refuse to open by click but open on
   * ArrowDown.
   */
  const isBlocked = computed(() =>
    !!toValue(options.loading) && allOptions.value.length === 0)

  const end = useListEnd({
    loadMore: options.loadMore,
    list,
    query,
    isOpen: options.isOpen,
    busy: options.loading,
  })

  /** Whether the Active Option follows the first match. See `moveToFirst`. */
  let followsFirst = false

  const { open, close } = useListboxOpen(list, {
    isOpen: options.isOpen,
    canOpen: () => !toValue(options.disabled) && !isBlocked.value,
    // A mouse click opens the Popover directly. It positions the way `ArrowDown` does, so
    // the current selection is highlighted and scrolled into view.
    defaultPosition: 'selected-or-first',
    onActiveLost: () => navigate(list.firstEnabledIndex()),
    onClose() {
      // The Search Query resets on close — a stale invisible filter is a confusing state
      // to come back to.
      query.value = ''
      nav.resetTypeahead()
      followsFirst = false
    },
  })

  /**
   * A new Search Query puts the Active Option on the first enabled match. With a ranking
   * `filterFn` that is the best match, and `Enter` then selects what the user searched for and
   * not an Option that was Active before. An empty Search Query leaves the Active Option where
   * it is.
   *
   * The Active Option stays on the first match until the user moves it. Under `externalFilter`
   * the matches arrive after the Search Query, and an Option that was first before can still be
   * in them. See DESIGN.md — "Search and filtering".
   */
  function moveToFirst() {
    const index = list.firstEnabledIndex()
    // The same first Option, as after a page that `loadMore` adds, keeps the list where it is.
    if (visibleOptions.value[index]?.key !== activeKey.value) navigate(index)
  }

  watch(query, (value) => {
    followsFirst = options.isOpen.value && !!value.trim()
    if (followsFirst) moveToFirst()
  })

  // It reads the Search Query too: this watcher can run before the one above clears the flag.
  watch(visibleOptions, () => {
    if (followsFirst && options.isOpen.value && query.value.trim()) moveToFirst()
  })

  /**
   * A key or the pointer moved the Active Option. It no longer follows the first match, and on
   * the last enabled Option it reaches the end of the list.
   */
  function onUserMove() {
    followsFirst = false
    end.onUserMove()
  }

  /** Pointer hover. A `mousemove` that stays on the same Row is not a move. */
  function hoverIndex(index: number) {
    if (index === list.activeIndex.value) return
    setActiveIndex(index)
    onUserMove()
  }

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

  /**
   * Where `End` goes: the last enabled Option, before the action Row. `End` then reaches the end
   * of the list and loads the next page, and `ArrowDown` goes on to the Row. With no Option,
   * `End` goes to the Row.
   */
  function lastForEnd() {
    const index = list.lastEnabledIndex()
    return index === -1 ? nav.lastEnabled() : index
  }

  function handleOpenKeydown(event: KeyboardEvent, searchable: boolean) {
    // `Home`, `End` and ⌘+arrow on an Apple platform do not go through the shared keymap, which
    // ignores an edge it cannot reach. Passing `-1` on to `navigate` is what clears the Active
    // Option when every Visible Option is disabled.
    const edge = nav.edgeOf(event)
    if (edge) {
      event.preventDefault()
      navigate(edge === 'first' ? nav.firstEnabled() : lastForEnd())
      return onUserMove()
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
    if (nav.handleKeydown(event)) onUserMove()
    // Escape is handled by Popover, which owns dismissal for every host.
  }

  function handleKeydown(event: KeyboardEvent) {
    if (toValue(options.disabled) || isComposing(event)) return
    const searchable = toValue(options.searchable) ?? false
    if (options.isOpen.value) return handleOpenKeydown(event, searchable)
    handleClosedKeydown(event, searchable)
  }

  return {
    query,
    allOptions,
    groups,
    actionRow: list.trailingRow,
    visibleOptions,
    isBlocked,
    activeKey,
    activeDescendantId,
    selectedKeys,
    isSelected,
    keyOfValue,
    open,
    close,
    setActiveIndex: hoverIndex,
    setScrollToIndex,
    handleKeydown,
    isLoadingMore: end.isLoadingMore,
    canLoadMore: end.canLoadMore,
    reachEnd: end.reachEnd,
    checkedState,
    isSelectAll,
    isAction,
    toggleAll,
  }
}

export type UseSelectReturn<T> = ReturnType<typeof useSelect<T>>
