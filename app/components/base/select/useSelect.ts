import type { MaybeRefOrGetter, Ref } from 'vue'
import type { UseListEndOptions } from '~/composables/list/useListEnd'
import type { ListOption, UseOptionListOptions } from '~/composables/list/useOptionList'
import { selectAllRow, syntheticRow, useSelectAll } from '~/components/base/listbox/useSelectAll'

/**
 * The option-list model — Items to Options, filtering, Groups, Visible Options and the Active
 * Option — lives in `useOptionList`, which `Autocomplete` shares. What stays here is the policy
 * this widget applies to it: who owns the Query, when the popup may open, and the keymap.
 * See ADR-0012.
 */

export interface UseSelectOptions<T>
  extends Pick<UseOptionListOptions<T>, 'items' | 'accessors' | 'id' | 'filterFn' | 'selectedValues'>, Pick<UseListEndOptions, 'loadMore'> {
  isOpen: Ref<boolean>
  searchable?: MaybeRefOrGetter<boolean | undefined>
  /** The parent narrows `items` itself (server-side search); render them untouched. */
  externalFilter?: MaybeRefOrGetter<boolean | undefined>
  disabled?: MaybeRefOrGetter<boolean | undefined>
  /** The options list is not yet authoritative. Blocks opening when there is nothing to show. */
  loading?: MaybeRefOrGetter<boolean | undefined>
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
  /** The component decides whether this replaces or toggles, and whether to close. */
  onSelect: (option: ListOption<T>) => void
  /** Whether several Options can be selected. `Alt`+`ArrowUp` then only closes. */
  multiple?: MaybeRefOrGetter<boolean | undefined>
}

/** The Key of the action Row. A symbol, so it is never the Key of an Option. */
const ACTION_KEY = Symbol('action')

/** The action Row shows also when the Search Query matches nothing: it can act on the Search Query. */
function actionRow<T>(state: { disabled: boolean } | null | undefined, id: string): ListOption<T> | null {
  return state ? syntheticRow(ACTION_KEY, '', state.disabled, `${id}-opt-action`) : null
}

function isPrintableKey(event: KeyboardEvent) {
  return event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey
}

export function useSelect<T>(options: UseSelectOptions<T>) {
  const searchText = ref('')
  /**
   * The Search Query. Internal, and reset on close — see `onClose` below. A closed Select has none: the
   * browser ends a composition when the search field leaves the document, and the field then sends a text
   * that would filter the next open.
   */
  const query = computed({
    get: () => searchText.value,
    set: (text) => {
      searchText.value = options.isOpen.value ? text : ''
    },
  })

  const list = useOptionList<T>({
    items: options.items,
    accessors: options.accessors,
    id: options.id,
    query,
    filterFn: options.filterFn,
    // `externalFilter` means the parent owns narrowing; render `items` untouched.
    skipFilter: options.externalFilter,
    selectedValues: options.selectedValues,
    // Arrows clamp here where a Menu wraps. See DESIGN.md — "Clamp, not wrap".
    loop: false,
    // A Search field owns the printable keys wherever there is one.
    typeahead: () => !(toValue(options.searchable) ?? false),
    componentName: 'Select',
    leading: matched => selectAllRow(toValue(options.selectAll), toValue(options.id), matched),
    trailing: () => actionRow(toValue(options.action), toValue(options.id)),
  })

  const { allOptions, matchedOptions, groups, activeIndex, activeOption, activeDescendantId, keyOfValue, selectedKeys, isSelected, setScrollToIndex, navigate, nav } = list

  // ---------------------------------------------------------------- select all

  const { isSelectAll, checkedState, withAllToggled } = useSelectAll(list)
  const isAction = (option: ListOption<T>) => option.key === ACTION_KEY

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

  const search = useActiveFollowsSearch(list, { query, canFollow: () => options.isOpen.value })

  /** A key or the pointer moved the Active Option. */
  function onUserMove() {
    search.onUserMove()
    end.onUserMove()
  }

  const { open, close } = useListboxOpen(list, {
    isOpen: options.isOpen,
    disabled: options.disabled,
    canOpen: () => !isBlocked.value,
    // A mouse click opens the Popover directly. It positions the way `ArrowDown` does, so
    // the current selection is highlighted and scrolled into view.
    defaultPosition: 'selected-or-first',
    onActiveLost: () => navigate(list.firstReachableIndex()),
    onClose() {
      // The Search Query resets on close — a stale invisible filter is a confusing state
      // to come back to.
      query.value = ''
      nav.resetTypeahead()
    },
  })

  /** The pointer moved to another Row. */
  function hoverIndex(index: number) {
    list.setActiveIndex(index)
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
    // A refused open (disabled, or loading with nothing to show) must leave no trace: the key
    // keeps its default, and Typeahead does not move the Active Option of a closed list.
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
    const index = list.lastReachableIndex()
    return index === -1 ? nav.lastEnabled() : index
  }

  function handleOpenKeydown(event: KeyboardEvent, searchable: boolean) {
    // `Home`, `End` and ⌘+arrow on an Apple platform do not go through the shared keymap, which
    // ignores an edge it cannot reach. Passing `-1` on to `navigate` is what clears the Active
    // Option when every Visible Option is disabled.
    const edge = nav.edgeOf(event)
    if (edge) {
      // `Shift` selects the text of the search field.
      if (searchable && event.shiftKey) return
      event.preventDefault()
      navigate(edge === 'first' ? nav.firstEnabled() : lastForEnd())
      return onUserMove()
    }
    switch (event.key) {
      case 'ArrowUp':
        // Caught before the shared keymap, which would read the arrow as a move.
        if (event.altKey) {
          event.preventDefault()
          // It sets the Value, as APG says, and does not run the action Row.
          if (!toValue(options.multiple) && activeOption.value && !isAction(activeOption.value)) selectActive()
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
    // A held key is one press. The `Enter` that opens the popup would otherwise also choose an Option.
    if (event.repeat && (event.key === 'Enter' || event.key === ' ')) return event.preventDefault()
    const searchable = toValue(options.searchable) ?? false
    if (options.isOpen.value) return handleOpenKeydown(event, searchable)
    handleClosedKeydown(event, searchable)
  }

  return {
    query,
    allOptions,
    matchedOptions,
    groups,
    actionRow: list.trailingRow,
    isBlocked,
    activeIndex,
    activeDescendantId,
    selectedKeys,
    isSelected,
    keyOfValue,
    setActiveIndex: hoverIndex,
    setScrollToIndex,
    handleKeydown,
    isLoadingMore: end.isLoadingMore,
    canLoadMore: end.canLoadMore,
    reachEnd: end.reachEnd,
    checkedState,
    isSelectAll,
    isAction,
    withAllToggled,
  }
}

export type UseSelectReturn<T> = ReturnType<typeof useSelect<T>>
