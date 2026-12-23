import type { MaybeRefOrGetter, Ref } from 'vue'
import type { ListOption, OptionValueOf, UseOptionListOptions } from '~/composables/useOptionList'

/**
 * The option-list model — Items to Options, filtering, Groups, Visible Options and the Active
 * Option — lives in `useOptionList`, which `Select` shares. What stays here is the policy this
 * widget applies to it: the two models and the rule between them, the Last Commit and Abandon,
 * when the popup opens, and the keymap. See ADR-0012.
 */

/**
 * What `v-model` carries. Always nullable and never an array: `freeform` does not narrow it,
 * because the Query is a model of its own. See ADR-0012 — "Two models, not one".
 */
export type AutocompleteModel<T, VK> = MaybeNull<OptionValueOf<T, VK>>

export interface UseAutocompleteOptions<T> extends Pick<UseOptionListOptions<T>, 'items' | 'accessors' | 'id' | 'filterFn'> {
  isOpen: Ref<boolean>
  /**
   * The Query — the input's visible text, owned by the component's `v-model:query`. Unlike a
   * Select's Search Query it survives the popup closing. See CONTEXT.md — Query.
   */
  query: Ref<string>
  /** The parent narrows `items` itself (server-side search); render them untouched. */
  externalFilter?: MaybeRefOrGetter<boolean | undefined>
  /** A Dirty Query survives Abandon and stands as the value. See CONTEXT.md — Freeform. */
  freeform?: MaybeRefOrGetter<boolean | undefined>
  /** Whether typing highlights the first prefix-matching Option. Defaults to `!freeform`. */
  autoHighlight?: MaybeRefOrGetter<boolean | undefined>
  /**
   * The options list is not yet authoritative. Unlike Select this never refuses to open: the
   * keystroke that starts the request is the same one that should show the popup. See ADR-0012.
   */
  loading?: MaybeRefOrGetter<boolean | undefined>
  /**
   * Loads the next page into `items` when the user reaches the end of the list. See
   * `useListEnd`.
   */
  loadMore?: MaybeRefOrGetter<(() => unknown) | undefined>
  disabled?: MaybeRefOrGetter<boolean | undefined>
  /** Reads the model. */
  selectedValue: MaybeRefOrGetter<unknown>
  /** Writes the model. The composable never holds the Value itself. */
  onValueChange: (value: unknown) => void
  /** The user changed the text of the Query. It gets the text without the spaces around it. */
  onSearch?: (text: string) => void
}

export function useAutocomplete<T>(options: UseAutocompleteOptions<T>) {
  const query = options.query

  /**
   * The text of an IME composition that is not in the Query yet. The field shows it, because a render
   * during the composition, such as for the reply of a server search, would write the old Query over it.
   */
  const composition = ref<string>()
  /** What the field shows. */
  const fieldText = computed(() => composition.value ?? query.value)
  // The parent changed the Query, so the field must show that text. `commit` and `clear` end the
  // composition themselves: they can write a text that the Query has already.
  watch(query, () => (composition.value = undefined))

  /** Whether the model currently holds anything. */
  const hasValue = computed(() => !isNullish(toValue(options.selectedValue)))

  /**
   * The user edited the Query, and no commit, clear, Abandon or new Value from the parent followed.
   * The Value stays during an edit, so the Value alone does not say whether the text is its Label.
   */
  const isEdited = ref(false)

  /** A Query that does not describe the model. See CONTEXT.md — Dirty Query. */
  const isDirty = computed(() =>
    query.value.trim().length > 0 && (isEdited.value || !hasValue.value))

  /** The text that narrows the list. Empty while the Query is the Label of the Value. */
  const searchQuery = computed(() => isDirty.value ? query.value : '')

  /**
   * Abandon has text to undo. In Freeform the text is the value, so there is nothing to undo.
   */
  const canAbandon = computed(() => isDirty.value && !toValue(options.freeform))

  const list = useOptionList<T>({
    items: options.items,
    accessors: options.accessors,
    id: options.id,
    // Not `query`: the Label would narrow a filled field to the one Option already chosen, and the
    // chevron would browse nothing.
    query: searchQuery,
    filterFn: () => toValue(options.filterFn),
    // `externalFilter` means the parent owns narrowing; render `items` untouched.
    skipFilter: () => toValue(options.externalFilter),
    selectedValues: () => {
      const value = toValue(options.selectedValue)
      return isNullish(value) ? [] : [value]
    },
    // Arrows clamp here where a Menu wraps, matching Select.
    loop: false,
    // The input owns every printable key, so there is no Typeahead. See CONTEXT.md — Query.
    typeahead: false,
    componentName: 'Autocomplete',
  })

  const { allOptions, groups, visibleOptions, activeKey, activeOption, activeDescendantId, keyOfValue, isSelected, setScrollToIndex, navigate, nav } = list

  /** The Option behind the current Value, once `items` can resolve it. */
  const selectedOption = computed(() => allOptions.value.find(isSelected) ?? null)

  // ----------------------------------------------------------------- the model

  /**
   * The Last Commit — see CONTEXT.md. `items` may no longer hold the Option of the Value, because
   * each search replaces them under `externalFilter`. Abandon restores its Label.
   */
  const lastCommit = shallowRef<ListOption<T> | null>(null)

  /**
   * By Key, because a parent can give an equal object on each render. `undefined` and `null` are the
   * same: a form that normalises its shape changes nothing.
   */
  function isSameValue(a: unknown, b: unknown) {
    if ((a ?? null) === (b ?? null)) return true
    // A Value whose Item is missing can have no Key.
    const key = keyOfValue(a)
    return key !== null && key === keyOfValue(b)
  }

  /**
   * Every write to the model goes through here, so the watcher below can tell this component's
   * writes from the parent's.
   */
  let ownWrite: { value: unknown } | null = null
  function writeValue(value: unknown) {
    ownWrite = { value }
    options.onValueChange(value)
  }

  /**
   * Keeps the text and the Last Commit in line with a Value that this component did not write: an
   * initial model, a form reset, or a Value whose Item arrives with a later `items`. One watcher,
   * because a new Value must end the edit before its Label is written.
   */
  watch([() => toValue(options.selectedValue), selectedOption, query], ([value, option, text], [previousValue, previousOption, previousText]) => {
    const isNewValue = !isSameValue(value, previousValue)

    if (isNewValue) {
      const isOwnWrite = ownWrite !== null && isSameValue(ownWrite.value, value)
      ownWrite = null
      if (!isOwnWrite) {
        // The text belongs to the old Value: an edit that started from it, or a Label. Another text
        // that changed together with the Value stays. See DESIGN.md, "The parent writes the Value".
        if (text === previousText || text === lastCommit.value?.label) text = ''
        isEdited.value = false
      }
    }

    if (option) lastCommit.value = option
    else if (lastCommit.value && !isSameValue(lastCommit.value.value, value)) lastCommit.value = null

    // New `items` during an edit resolve the same Value again. They must not write over the text.
    if (option && !isEdited.value && (isNewValue || option !== previousOption)) text = option.label
    if (text !== query.value) query.value = text
  }, { immediate: true })

  /** Nothing has arrived yet, so the popup shows a spinner rather than an empty list. */
  const isLoadingFirstPage = computed(() =>
    !!toValue(options.loading) && allOptions.value.length === 0)

  const end = useListEnd({
    loadMore: options.loadMore,
    list,
    query,
    isOpen: options.isOpen,
    busy: options.loading,
  })

  /**
   * Whether the popup is currently rendering the listbox. The popup branches on it and the
   * input's `aria-controls` / `aria-activedescendant` hang off it, so it lives here rather
   * than being recomputed in both — an `aria-controls` pointing at an id that resolves to
   * nothing is worse than no relationship at all.
   */
  const listboxIsRendered = computed(() =>
    options.isOpen.value && !isLoadingFirstPage.value)

  // ---------------------------------------------------------------- navigation

  /**
   * Highlights the first enabled Visible Option whose Label *starts with* the Query, and
   * nothing otherwise.
   *
   * Prefix rather than "whatever is first": the default filter matches substrings, so the top
   * row may merely contain the Query. Committing that on `Enter` is the Freeform trap — the
   * user types a custom value in full and gets a suggestion they were ignoring. Falling back
   * to no Active Option makes `Enter` mean "use my text", which is the safe reading.
   */
  function syncAutoHighlight() {
    if (!(toValue(options.autoHighlight) ?? !toValue(options.freeform))) {
      activeKey.value = null
      return
    }
    const q = foldText(query.value.trim())
    const index = list.firstReachableIndex()
    if (!q || index === -1 || !foldText(visibleOptions.value[index]!.label).startsWith(q)) {
      activeKey.value = null
      return
    }
    navigate(index)
  }

  // -------------------------------------------------------------- open / close

  /**
   * The user edited the Query since the popup opened, so new Options can be its matches. Under
   * `externalFilter` they arrive after the edit. In a list that the user only browses, they are a page
   * from `loadMore`, and a highlight there would scroll the list back to its top.
   */
  let followsQuery = false

  // A watcher and not a call in `handleInput`: with `v-model:query`, the old text and its matches stay
  // until the parent renders.
  watch(query, () => {
    if (!followsQuery) return
    syncAutoHighlight()
    // The matches of a new Query start at the top. An Active Option already scrolls into view.
    if (activeKey.value === null) nextTick(() => list.scrollToIndex(0))
  })

  /**
   * `selected-or-none` is what a mouse open uses: browsing is not navigating, so with nothing
   * selected it leaves `Enter` meaning "use my text" rather than committing whichever Option
   * happens to be first.
   *
   * A close does not reset the Query: it is the input's visible text, not a filter.
   */
  const { open, close } = useListboxOpen(list, {
    isOpen: options.isOpen,
    canOpen: () => !toValue(options.disabled),
    defaultPosition: 'selected-or-none',
    onActiveLost() {
      // `syncAutoHighlight` also clears a stale Key when it declines to highlight.
      if (activeKey.value !== null || followsQuery) syncAutoHighlight()
    },
    onClose() {
      followsQuery = false
    },
  })

  /** The pointer moved to another Row. */
  function hoverIndex(index: number) {
    list.setActiveIndex(index)
    end.onUserMove()
  }

  /** Commits an Option. Its Label becomes the text, and that is not a search. */
  function commit(option: ListOption<T>) {
    if (option.disabled) return
    const valueBefore = toValue(options.selectedValue)
    const lastCommitBefore = lastCommit.value
    writeValue(option.value)
    composition.value = undefined
    query.value = option.label
    isEdited.value = false
    lastCommit.value = option
    close()

    // A parent can take the Value and reset the model at once, or not take it. The model then never
    // changes here and the watcher sees no new Value, so the field goes back to the Value that stayed.
    nextTick(() => {
      const value = toValue(options.selectedValue)
      if (isSameValue(value, option.value) || !isSameValue(value, valueBefore)) return
      lastCommit.value = lastCommitBefore
      query.value = lastCommitBefore?.label ?? ''
    })
  }

  /** Empties both models. The user asked for it, so the list goes back to an empty search. */
  function clear() {
    const hadText = query.value.trim().length > 0
    writeValue(null)
    composition.value = undefined
    query.value = ''
    isEdited.value = false
    lastCommit.value = null
    activeKey.value = null
    if (hadText) options.onSearch?.('')
  }

  /**
   * See CONTEXT.md — Abandon. Runs on blur, on `Tab`, and on the second `Escape`. It restores only
   * the Label: the Value never left the model, so there is nothing to emit.
   *
   * A Value whose Item never arrived has no Label, and the field goes back to empty. The watcher on
   * the Value writes the Label when the Item arrives.
   */
  function abandon() {
    if (!canAbandon.value) return
    isEdited.value = false
    query.value = lastCommit.value?.label ?? ''
  }

  // ------------------------------------------------------------------ keyboard

  /**
   * The user edited the Query. This is the single place the Query changes by typing, so the rule
   * for the Value is here and not in a watcher: a watcher would also run for the Label that
   * `commit` and `abandon` write.
   */
  function handleInput(text: string) {
    composition.value = undefined
    // The end of a composition can send a text that is not an edit: Safari sends it two times, on Android
    // each step was in the Query before, and a commit during the composition wrote its Label. An empty
    // text still clears a Value that has no Label yet.
    if (text === query.value && (text || !hasValue.value)) return
    // Spaces are not a search.
    const isNewSearch = text.trim() !== query.value.trim()
    query.value = text
    isEdited.value = true
    // An empty field is a clear. In Freeform the text is the value, and an old Value would win
    // over it. Any other edit is only a search until the user chooses. See ADR-0012.
    if (hasValue.value && (!text.trim() || toValue(options.freeform))) writeValue(null)
    if (!options.isOpen.value) open('none')
    followsQuery = true
    if (isNewSearch) options.onSearch?.(text.trim())
  }

  /** A step of a composition. It is not an edit until the composition ends, and `handleInput` gets the text. */
  function handleComposition(text: string) {
    composition.value = text
  }

  /** Returns whether anything was committed, so `Enter` knows whether to consume the key. */
  function selectActive() {
    const option = activeOption.value
    if (!option || option.disabled) return false
    commit(option)
    return true
  }

  function handleClosedKeydown(event: KeyboardEvent) {
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault()
        open(event.altKey ? 'none' : 'selected-or-first')
        return
      case 'ArrowUp':
        event.preventDefault()
        open('selected-or-last')
        return
      case 'Enter':
        if (canAbandon.value) event.preventDefault()
        return
      case 'Escape':
        // Stage two. Consumed only when there is an edit to undo, so an enclosing dialog
        // still sees the key in every other case.
        if (!canAbandon.value) return
        event.preventDefault()
        event.stopPropagation()
        abandon()
    }
    // Printable keys, `Home`/`End` and `Delete`/`Backspace` all belong to the input.
    // Typing reaches `handleInput` through the native `input` event, which is what opens the
    // popup — so unlike Select there is no keystroke to seed.
  }

  function handleOpenKeydown(event: KeyboardEvent) {
    switch (event.key) {
      case 'ArrowUp':
        // Caught before the movement keys, which would read the arrow as a move.
        if (event.altKey) {
          event.preventDefault()
          close()
          return
        }
        break
      case 'Enter':
        // With no Active Option the key submits the form, unless Abandon would undo the text: the
        // form would then send a Value that the text does not describe. See ADR-0012.
        if (selectActive() || canAbandon.value) event.preventDefault()
        return
      case 'Escape':
        /**
         * Stage one: dismiss the popup, leave the text alone. Stopped here because `Popover`
         * would otherwise close it with `stopImmediatePropagation`, and stage two could then
         * never be told apart from stage one.
         */
        event.preventDefault()
        event.stopPropagation()
        close()
        return
      case 'Tab':
        // "Focus moved" and "value changed" are never the same gesture: no commit. The blur
        // that follows runs `abandon`.
        close()
        return
    }
    // Movement only: Typeahead is off, so the shared keymap takes no printable key. `Home` and
    // `End` are caret keys in an editable combobox, so they are not forwarded. See ADR-0012.
    if (event.key !== 'Home' && event.key !== 'End' && nav.handleKeydown(event)) end.onUserMove()
  }

  function handleKeydown(event: KeyboardEvent) {
    if (toValue(options.disabled) || isComposing(event)) return
    if (options.isOpen.value) return handleOpenKeydown(event)
    handleClosedKeydown(event)
  }

  return {
    query,
    fieldText,
    allOptions,
    groups,
    visibleOptions,
    activeKey,
    activeDescendantId,
    activeOption,
    hasValue,
    isDirty,
    searchQuery,
    isLoadingFirstPage,
    listboxIsRendered,
    lastCommit,
    isSelected,
    keyOfValue,
    open,
    close,
    commit,
    clear,
    abandon,
    setActiveIndex: hoverIndex,
    setScrollToIndex,
    handleInput,
    handleComposition,
    handleKeydown,
    isLoadingMore: end.isLoadingMore,
    canLoadMore: end.canLoadMore,
    reachEnd: end.reachEnd,
  }
}

export type UseAutocompleteReturn<T> = ReturnType<typeof useAutocomplete<T>>
