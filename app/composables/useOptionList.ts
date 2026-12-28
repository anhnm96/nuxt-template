import type { MaybeRefOrGetter } from 'vue'
import type { ScrollAlign } from './useVirtualListScroll'

/**
 * The option-list model shared by `Select` and `Autocomplete`: Items normalised into Options,
 * narrowed by a Query, clustered into Groups, and navigated as Visible Options. Terms in Title
 * Case are defined in CONTEXT.md.
 *
 * It owns the *model* and nothing else. Who owns the Query, when the popup opens, what a key
 * means and what selecting does all stay with the host — which is why `query` and `skipFilter`
 * are inputs here rather than policy. That cut is the one ADR-0009 already made one layer down,
 * where `useListNavigation` owns the movement arithmetic and each host keeps its own cursor.
 * See ADR-0012.
 */

/** How an Item's Label / Value / Key / disabled state is read. Mirrors `useCheckbox`'s `valueAdapter`. */
export type OptionAccessor<T, R> = keyof T | ((item: T) => R)

/**
 * Decides whether an Item matches the trimmed Query.
 *
 * Return `true` to keep the Item, or `false` to hide it. To rank the Items, return a score
 * instead. A score above 0 keeps the Item, and a higher score puts it nearer the top. A score
 * of 0 or less hides the Item. Items with equal scores keep the order of `items`.
 */
export type FilterFn<T> = (item: T, query: string) => boolean | number

/** Keywords that an Option does not have. One array, so that no Option allocates its own. */
const NO_KEYWORDS: readonly string[] = Object.freeze([])

type ElementOf<A> = A extends (infer U)[] ? U : never

type ChildrenOf<I, CK>
  = CK extends keyof I ? ElementOf<I[CK]>
    : CK extends (item: I) => infer R ? ElementOf<R>
      : never

/**
 * The Option type. `items` holds Options directly when flat, or Groups when `itemChildren`
 * is given — in which case the Options are the children, and every other `item*` accessor
 * keys off *them*, not off the Group.
 *
 * Key accessors (`item-value="gameId"`) infer through this in every mode. The accessors that
 * are *type parameters* — `itemChildren`, `itemValue` — need a function form typed explicitly
 * (`(g: Game) => g.gameId`), because an implicit `g` has no contextual type at an inference
 * site: the parameter reports TS7006, and the type parameter falls back to its `undefined`
 * default, so the prop reports TS2322 too. That limitation predates nesting and applies to
 * the flat form too. Every other accessor is typed over an already-resolved parameter and
 * takes a bare arrow.
 *
 * Guarded at real call sites by `playground/select-types.vue` and
 * `playground/autocomplete-types.vue`.
 */
export type OptionTypeOf<I, CK> = [CK] extends [undefined] ? I : ChildrenOf<I, CK>

/**
 * The Value a model carries, derived from how `itemValue` was specified.
 * Omitting `itemValue` means the whole Item is the Value.
 */
export type OptionValueOf<T, VK>
  = VK extends keyof T ? T[VK]
    : VK extends (item: T) => infer R ? R
      : T

/**
 * What `v-model` carries in a host with a `multiple` prop. `M` comes from that prop, whose
 * `M & boolean` declaration is load-bearing. See ADR-0003.
 */
export type OptionModel<T, VK, M extends boolean>
  = M extends true ? OptionValueOf<T, VK>[] : MaybeNull<OptionValueOf<T, VK>>

/** The normalised view of an Item. See CONTEXT.md — Option. */
export interface ListOption<T> {
  item: T
  /** Primitive, stable identity. Never compared against Value. */
  key: Key
  /** What the model emits. May be the whole Item. */
  value: any
  label: string
  /** Matched by the default filter as well as the Label. Never rendered. */
  keywords: readonly string[]
  disabled: boolean
  /** `${id}-opt-${index}`, for `aria-activedescendant`. See `toOptionId`. */
  id: string
  /** Display label of the Group this Option belongs to. Empty string means ungrouped. */
  group: string
}

/** A run of Options sharing a Group label. Rendering only — navigation stays flat. */
export interface ListGroup<T> {
  label: string
  /** `${id}-grp-N`, referenced by the group's `aria-labelledby`. */
  id: string
  options: ListOption<T>[]
}

/** The `item*` props of a host, as one object. A host passes its own `props`. */
export interface OptionAccessors<T> {
  /** Reads a Group's Options. Its presence is what puts the list in nested mode. */
  itemChildren?: OptionAccessor<any, T[]>
  itemLabel?: OptionAccessor<T, string>
  itemValue?: OptionAccessor<T, any>
  itemKey?: OptionAccessor<T, Key>
  itemDisabled?: OptionAccessor<T, boolean>
  /** Other words that the default filter matches, such as `['US', 'USA']` for "United States". */
  itemKeywords?: OptionAccessor<T, string[]>
  /**
   * The Group label, read from an element of `items` — the Option itself when flat, the
   * Group object when nested. Omit for an ungrouped list.
   */
  itemGroup?: OptionAccessor<any, string>
}

/** Scrolls the list to show the Option at `index` within Visible Options. */
export type ScrollToIndex = (index: number, align?: ScrollAlign) => void

export interface UseOptionListOptions<T> {
  /** Raw `items`: Options when flat, Groups when `itemChildren` is set. */
  items: MaybeRefOrGetter<any[]>
  /**
   * Read on every use, so an accessor that changes at runtime stays reactive. Copy the accessors only
   * inside a `computed`: another copy does not follow a change. See `base/listbox/DESIGN.md`, "Known
   * limitations".
   */
  accessors: MaybeRefOrGetter<OptionAccessors<T>>
  /** Base id for the control; Option ids derive from it. */
  id: MaybeRefOrGetter<string>
  /**
   * The text Options are matched against. Owned by the host: a Select resets it when the popup
   * closes, and an Autocomplete gives its Query only while that is a search. See CONTEXT.md —
   * Search Query, Query.
   */
  query?: MaybeRefOrGetter<string>
  /**
   * How an Option is matched, and optionally ranked. See `FilterFn`. Defaults to a substring
   * match on the Label or a Keyword that ignores case, accents and the kana script, in the order of `items`.
   */
  filterFn?: MaybeRefOrGetter<FilterFn<T> | undefined>
  /**
   * Render every Option untouched, whatever the Query holds. The hosts pass `externalFilter`
   * through it.
   */
  skipFilter?: MaybeRefOrGetter<boolean | undefined>
  /** The currently selected Values — zero or one for a single-select, many for a multiple. */
  selectedValues: MaybeRefOrGetter<unknown[]>
  /** Arrow keys come round at the ends. A listbox clamps. @defaultValue false */
  loop?: MaybeRefOrGetter<boolean | undefined>
  /** Printable characters jump the cursor. Off wherever a text field owns them. */
  typeahead?: MaybeRefOrGetter<boolean | undefined>
  /**
   * The Active Option skips a disabled Option. `false` in a `Listbox` and in a `TransferList`, where it is
   * content that the user must be able to reach. The host must then refuse to select it. @defaultValue true
   */
  skipDisabled?: MaybeRefOrGetter<boolean | undefined>
  /** Names the host in dev warnings, e.g. `'Select'`. */
  componentName: string
  /**
   * Gives one Row before all Groups, such as the "select all" Row of a `Select`, from the
   * Options that the Query matches. The Query does not filter the Row, and it is not in `allOptions`.
   * Its Key must not be the Key of an Option.
   */
  leading?: (matched: ListOption<T>[]) => ListOption<T> | null
  /**
   * Gives one Row after all Groups, such as the action Row of a `Select`. It is not in `groups`,
   * because the view pins it below them, but it is the last of the Visible Options. It is not in
   * `allOptions`, and its Key must not be the Key of an Option.
   */
  trailing?: () => ListOption<T> | null
}

/**
 * Option ids are derived from the Option's *position*, not its Key.
 *
 * Keys are consumer-supplied and arbitrary: sanitising one into a DOM id can collide
 * (`'a b'` and `'a_b'` both become `a_b`), and in whole-Item mode with `itemKey` omitted
 * every Key stringifies to `[object Object]`, giving every Option the same id. Duplicate
 * ids break `aria-activedescendant`, and each Row with the id of the Active Option shows as Active.
 */
function toOptionId(id: string, index: number) {
  return `${id}-opt-${index}`
}

/**
 * Reads one field through an accessor: a key of the object or a function. Returns `fallback`
 * when the accessor is omitted.
 *
 * The object is usually an Item. A Group has a different shape from the Items it holds, so a
 * caller that reads a Group passes `any` as `T`.
 */
export function readAccessor<T, R>(item: T, accessor: OptionAccessor<T, R> | undefined, fallback: R): R {
  if (accessor === undefined) return fallback
  if (typeof accessor === 'function') return accessor(item)
  return item[accessor] as unknown as R
}

/** The two accessors that decide identity. */
type IdentityAccessors<T> = Pick<OptionAccessors<T>, 'itemKey' | 'itemValue'>

/**
 * The Key of an Item. `itemKey` defaults to `itemValue`. In the common primitive case Key and
 * Value are then the same, and a Value resolves to a Key before `items` has loaded.
 */
export function readKey<T>(item: T, acc: IdentityAccessors<T>): Key {
  return readAccessor<T, any>(item, acc.itemKey ?? acc.itemValue, item)
}

/**
 * Resolves a Value to a Key. Callers always match on Key and never on Value: two
 * structurally-equal Values from different sources are not reference-equal.
 *
 * `findKey` resolves the Value through the Items. It runs only when `itemKey` and `itemValue`
 * are both given. Only then can the Value itself not give the Key. It gets the raw Value: a `ref` gives
 * an object as a proxy, which is not equal to the object in the Items.
 */
export function resolveKeyOfValue<T>(
  value: unknown,
  acc: IdentityAccessors<T>,
  findKey: (value: unknown) => Key | null | undefined,
): Key | null {
  if (isNullish(value)) return null
  // Whole-Item mode: the Value *is* an Item, so the accessor applies directly.
  if (acc.itemValue === undefined) return readKey(value as T, acc)
  // Key defaults to Value, so no lookup is needed and no Items need to be loaded.
  if (acc.itemKey === undefined) return value as Key
  return findKey(toRaw(value)) ?? null
}

/**
 * A dev warning that shows one time. An accessor that is wrong for one Item is wrong for every
 * Item, so one warning says what fifty would. A host creates a new one for each build, so the
 * warning shows again if `items` changes and is still wrong.
 */
export function createWarnOnce() {
  let hasWarned = false
  return (...args: unknown[]) => {
    if (hasWarned) return
    hasWarned = true
    console.warn(...args)
  }
}

/**
 * The dev warning for a Key that is an object, or `null` for any other Key. Such a Key means
 * that `itemKey` and `itemValue` are both omitted, so the whole Item became the Key.
 */
export function objectKeyWarning(componentName: string, key: Key): string | null {
  if (key === null || typeof key !== 'object') return null
  return `[${componentName}] \`itemKey\` is required when \`itemValue\` is omitted: `
    + 'without it the whole Item becomes the Key, so Items cannot be matched by identity '
    + 'and a Value restored from JSON will not resolve.'
}

/**
 * The match rule of a query, which `Select`, `Autocomplete` and `Tree` share. It returns a score:
 * an Item matches when the score is above 0. `filterFn` gets the trimmed query, and `true` scores
 * 1. Without `filterFn`, a Label or a keyword that contains the query matches, ignoring case, accents
 * and the kana script (see `foldText`), and every match scores 1. `null` for a blank query.
 */
export function createQueryMatcher<T>(
  query: string,
  filterFn: FilterFn<T> | undefined,
): ((item: T, label: string, keywords?: readonly string[]) => number) | null {
  const q = query.trim()
  if (!q) return null
  if (filterFn) return item => Number(filterFn(item, q))
  // Folded one time, not for each Item.
  const needle = foldText(q)
  return (_item, label, keywords = NO_KEYWORDS) =>
    foldText(label).includes(needle) || keywords.some(word => foldText(word).includes(needle)) ? 1 : 0
}

/**
 * The Options that `matches` scores above 0, best first. A sort runs only when the scores are out
 * of order, and it is stable. A filter that returns only `true` or `false` therefore keeps the
 * order of `items`.
 */
function rankMatches<T>(
  options: readonly ListOption<T>[],
  matches: (item: T, label: string, keywords: readonly string[]) => number,
): ListOption<T>[] {
  const scored: { option: ListOption<T>, score: number }[] = []
  let ordered = true
  let previous = Infinity
  for (const option of options) {
    const score = matches(option.item, option.label, option.keywords)
    // `> 0` is false for `NaN`, so a broken score hides the Option.
    if (!(score > 0)) continue
    if (score > previous) ordered = false
    previous = score
    scored.push({ option, score })
  }
  if (!ordered) scored.sort((a, b) => b.score - a.score)
  return scored.map(entry => entry.option)
}

/**
 * Maps each raw Value to its Key, for `resolveKeyOfValue`. A Map compares as `===` does. The first
 * entry with a Value wins, as a scan in order would find it.
 */
export function mapKeyByValue(entries: readonly { value: unknown, key: Key }[]): Map<unknown, Key> {
  const map = new Map<unknown, Key>()
  for (const entry of entries) {
    const value = toRaw(entry.value)
    if (!map.has(value)) map.set(value, entry.key)
  }
  return map
}

export function useOptionList<T>(options: UseOptionListOptions<T>) {
  /**
   * The Active Option is tracked by Key, not index — filtering reorders indices
   * but a Key keeps pointing at the same Option. The id tells two Options with one Key apart, such as
   * one in "Recent" and in "All".
   */
  const activeIdentity = shallowRef<Pick<ListOption<T>, 'key' | 'id'> | null>(null)
  const activeKey = computed(() => activeIdentity.value?.key ?? null)

  const accessors = () => toValue(options.accessors)

  // The functions below take the accessors as `acc`. A caller calls `accessors()` one time for each
  // rebuild. Each field is still a read of the object that the host gives, for each Option.

  function toOption(
    item: T,
    group: string,
    index: number,
    id: string,
    acc: OptionAccessors<T>,
    warn: (...args: unknown[]) => void,
  ): ListOption<T> {
    const key = readKey(item, acc)
    if (import.meta.dev) {
      const message = objectKeyWarning(options.componentName, key)
      if (message) warn(message, item)
    }
    return {
      item,
      key,
      // Omitting `itemValue` makes the whole Item the Value, which is what the fallback is.
      value: readAccessor<T, any>(item, acc.itemValue, item),
      label: String(readAccessor<T, any>(item, acc.itemLabel, item)),
      keywords: readAccessor<T, string[] | undefined>(item, acc.itemKeywords, undefined) ?? NO_KEYWORDS,
      disabled: readAccessor(item, acc.itemDisabled, false),
      group,
      id: toOptionId(id, index),
    }
  }

  function readGroupLabel(raw: any, acc: OptionAccessors<T>) {
    if (acc.itemGroup === undefined) return ''
    return String(readAccessor<any, any>(raw, acc.itemGroup, '') ?? '')
  }

  /**
   * Flattens the two accepted input shapes into one list of Options.
   *
   * Nested input is expanded here rather than at the call site so that everything downstream
   * — filtering, grouping, keyboard navigation — keeps seeing a single flat array. A Group's
   * own position is preserved, and `groups` below re-clusters by label, so nested input and
   * pre-clustered flat input produce identical output.
   */
  const allOptions = computed<ListOption<T>[]>(() => {
    const raw = toValue(options.items)
    const acc = accessors()
    const children = acc.itemChildren
    // Read once rather than per Option: `id` is a computed in the component above.
    const listId = toValue(options.id)
    const warn = createWarnOnce()
    if (children === undefined) {
      return raw.map((item, index) => toOption(item as T, readGroupLabel(item, acc), index, listId, acc, warn))
    }
    // One counter across all Groups, so ids stay unique once the Groups are flattened.
    let index = 0
    return raw.flatMap((group) => {
      const label = readGroupLabel(group, acc)
      const items = readAccessor<any, T[]>(group, children, []) ?? []
      return items.map(item => toOption(item, label, index++, listId, acc, warn))
    })
  })

  const matchedOptions = computed(() => {
    if (toValue(options.skipFilter)) return allOptions.value
    const matches = createQueryMatcher(toValue(options.query) ?? '', toValue(options.filterFn))
    return matches ? rankMatches(allOptions.value, matches) : allOptions.value
  })

  const leadingRow = computed(() => options.leading?.(matchedOptions.value) ?? null)
  // It does not read the matches, so a change of the Query does not build it again.
  const trailingRow = computed(() => options.trailing?.() ?? null)

  /**
   * Groups in **first-appearance order**: a Group takes the position of its first member,
   * and Options keep their relative order within it. When `items` are already clustered this
   * is a no-op, so grouping never reorders tidy data. Ungrouped Options form a Group with an
   * empty label, which renders without a header.
   *
   * A Group whose Options are all filtered out disappears entirely — it is built from the
   * matched Options, so an empty Group can never exist.
   *
   * With a ranking `filterFn`, the matched Options arrive best first. Each Group then takes the
   * position of its best Option, and its Options stay best first.
   */
  const groups = computed<ListGroup<T>[]>(() => {
    const byLabel = new Map<string, ListGroup<T>>()
    const ordered: ListGroup<T>[] = []
    for (const option of matchedOptions.value) {
      let group = byLabel.get(option.group)
      if (!group) {
        group = { label: option.group, id: `${toValue(options.id)}-grp-${ordered.length}`, options: [] }
        byLabel.set(option.group, group)
        ordered.push(group)
      }
      group.options.push(option)
    }
    const leading = leadingRow.value
    // A Group of its own, out of `byLabel`, so ungrouped Options do not join it.
    return leading ? [{ label: '', id: `${toValue(options.id)}-grp-leading`, options: [leading] }, ...ordered] : ordered
  })

  /**
   * Visible Options — what every keyboard behaviour navigates. Never `items`.
   * Flattened in *visual* order, so arrows and Home/End follow what the user sees. The trailing
   * Row is last, where the view pins it.
   */
  const visibleOptions = computed(() => {
    const rows = groups.value.flatMap(g => g.options)
    const trailing = trailingRow.value
    // `flatMap` gives a new array, so the push copies nothing.
    if (trailing) rows.push(trailing)
    return rows
  })

  const activeIndex = computed(() => {
    if (!activeIdentity.value) return -1
    const { key, id } = activeIdentity.value
    const index = visibleOptions.value.findIndex(o => o.key === key && o.id === id)
    // New `items` can give the Option another id.
    return index === -1 ? visibleOptions.value.findIndex(o => o.key === key) : index
  })

  const activeOption = computed(() => visibleOptions.value[activeIndex.value] ?? null)
  const activeDescendantId = computed(() => activeOption.value?.id)

  /** Built only when `itemKey` and `itemValue` are both given: only then does a lookup need it. */
  const keyByValue = computed(() => mapKeyByValue(allOptions.value))

  /** See `resolveKeyOfValue`. */
  function keyOfValue(value: unknown): Key | null {
    return resolveKeyOfValue(value, accessors(), v => keyByValue.value.get(v))
  }

  const selectedKeys = computed(() => {
    const keys = new Set<Key>()
    for (const value of toValue(options.selectedValues)) {
      const key = keyOfValue(value)
      if (key !== null) keys.add(key)
    }
    return keys
  })

  function isSelected(option: ListOption<T>) {
    return selectedKeys.value.has(option.key)
  }

  // ---------------------------------------------------------------- navigation

  /** An Option of `items`: not the leading Row and not the trailing Row. */
  function isItemOption(option: ListOption<T>) {
    return option !== leadingRow.value && option !== trailingRow.value
  }

  const skipsDisabled = () => toValue(options.skipDisabled) ?? true

  /** An Option of `items` that the Active Option can be on. */
  function isReachable(option: ListOption<T>) {
    return isItemOption(option) && !(option.disabled && skipsDisabled())
  }

  /**
   * The index of the first enabled Option of `items`, or with `skipDisabled: false` of the first
   * Option. An open, a new Query or a lost Active Option moves the Active Option here, so `Enter`
   * does not use the leading or the trailing Row by accident. The arrows still reach both Rows.
   */
  function firstReachableIndex() {
    return visibleOptions.value.findIndex(isReachable)
  }

  /**
   * The index of the last enabled Option of `items`, or with `skipDisabled: false` of the last
   * Option. An open from the end lands here, and the end of the list for `loadMore` is here.
   */
  function lastReachableIndex() {
    return visibleOptions.value.findLastIndex(isReachable)
  }

  /**
   * Pure state change, and `-1` leaves no Active Option. Pointer hover uses this: see `navigate` for why it
   * must not scroll.
   */
  function setActiveIndex(index: number) {
    activeIdentity.value = visibleOptions.value[index] ?? null
  }

  /**
   * The view scrolls, not this model. In a Virtual List the Active Option can be a Row that
   * is not in the document, and only `ListboxView` knows where that Row is.
   */
  let scrollView: ScrollToIndex | undefined
  function setScrollToIndex(fn: ScrollToIndex) {
    scrollView = fn
  }

  /** Shows an Option and does not make it the Active Option. Does nothing until the view mounts. */
  const scrollToIndex: ScrollToIndex = (index, align) => scrollView?.(index, align)

  /**
   * Nothing is focused inside the list, so the browser will not reveal the Active Option for us.
   *
   * Only keyboard navigation scrolls. If hovering scrolled too, the "nearest" scroll would
   * shift the list by a few pixels to reveal a partly-visible row, the next `mousemove`
   * would land on a different option, and the highlight would run ahead of the cursor —
   * making clicks select the wrong row.
   */
  async function scrollActiveIntoView(align?: ScrollAlign) {
    await nextTick()
    if (activeIndex.value !== -1) scrollToIndex(activeIndex.value, align)
  }

  /** Keyboard-driven move: change the Active Option *and* reveal it. */
  function navigate(index: number) {
    setActiveIndex(index)
    scrollActiveIntoView()
  }

  /**
   * A `ListOption` already carries `disabled` and `label`, so `entries` needs a mapping only when
   * the Active Option can be on a disabled Option. `Tree` maps its Nodes in the same way.
   */
  const navEntries = computed(() => skipsDisabled()
    ? visibleOptions.value
    : visibleOptions.value.map(option => ({ disabled: false, label: option.label })))

  /**
   * The movement arithmetic — stepping, the edges, the page keys, seeking past disabled
   * Options and Typeahead — is shared with `Menu`. ADR-0009 explains why only the algorithm
   * is shared and not the data: the cursor stays here, because the Active Option is a listbox's
   * (ADR-0001) and "move" for these widgets means `navigate`, which never takes DOM focus.
   */
  const nav = useListNavigation({
    entries: () => navEntries.value,
    index: () => activeIndex.value,
    onMove: navigate,
    loop: () => toValue(options.loop) ?? false,
    typeahead: () => toValue(options.typeahead) ?? false,
  })

  return {
    allOptions,
    matchedOptions,
    groups,
    trailingRow,
    visibleOptions,
    activeKey,
    activeIndex,
    activeOption,
    activeDescendantId,
    keyOfValue,
    selectedKeys,
    isSelected,
    setActiveIndex,
    setScrollToIndex,
    scrollToIndex,
    scrollActiveIntoView,
    navigate,
    nav,
    firstReachableIndex,
    lastReachableIndex,
  }
}

export type UseOptionListReturn<T> = ReturnType<typeof useOptionList<T>>
