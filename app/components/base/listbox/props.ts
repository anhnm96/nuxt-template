import type { VirtualProp } from './useVirtualRows'
import type { FilterFn, ListGroup, ListOption, OptionAccessor, OptionTypeOf } from '~/composables/list/useOptionList'

/**
 * The props and the slots that more than one of `Listbox`, `Select` and `Autocomplete` has. Each of them
 * `extends` what it needs, so a prop has one type and one description.
 *
 * Vue reads these interfaces when it compiles a component. It cannot resolve a conditional type, or keys
 * that come from a type parameter (`keyof I`), so keep them plain.
 */

/** The props of every list of Options. */
export interface OptionListProps<
  I extends Record<string, any>,
  CK extends keyof I | ((item: I) => any[]) | undefined,
  VK extends keyof OptionTypeOf<I, CK> | ((item: OptionTypeOf<I, CK>) => any) | undefined,
> {
  /** Options when flat; Groups when `itemChildren` is given. */
  items: I[]
  /**
   * Reads a Group's Options. Passing it switches `items` from Options to Groups, and every
   * other `item*` accessor except `itemGroup` then keys off the *children*.
   */
  itemChildren?: CK
  /**
   * Rendered, and matched by the search. A `Listbox` and a `Select` also match it by Typeahead, and an
   * `Autocomplete` shows it in its input.
   */
  itemLabel?: OptionAccessor<OptionTypeOf<I, CK>, string>
  /** What `v-model` emits. Omit to emit the whole Item — then `itemKey` is required. */
  itemValue?: VK
  /** Identity. Defaults to `itemValue`, which is why the common case needs no Key at all. */
  itemKey?: OptionAccessor<OptionTypeOf<I, CK>, Key>
  /** The user cannot select a disabled Option. Only in a `Listbox` can the keyboard reach it. */
  itemDisabled?: OptionAccessor<OptionTypeOf<I, CK>, boolean>
  /** Other words that the default filter matches, such as `['US', 'USA']` for "United States". Never rendered. */
  itemKeywords?: OptionAccessor<OptionTypeOf<I, CK>, string[]>
  /**
   * The Group label, read from an element of `items`: the Option itself when flat, the Group
   * object when nested. Omit for a list with no Groups.
   */
  itemGroup?: OptionAccessor<I, string>
  /**
   * How an Option is matched. Return `true` or `false`, or a score: a number above 0 keeps the Option
   * and ranks it, best first. Defaults to a substring match on the Label and `itemKeywords` that
   * ignores case, accents and the kana script, in the order of `items`.
   */
  filterFn?: FilterFn<OptionTypeOf<I, CK>>
  /** Shown, and announced, when there is no Option to show. */
  emptyText?: string
  /** `items` are not complete yet. It does not disable the control. */
  loading?: boolean
  /**
   * Renders only the Options in view, for a list of some thousand Options. Every Option then
   * has one height and the list does not follow the width of its Labels. See README,
   * "Virtual list".
   */
  virtual?: VirtualProp
  disabled?: boolean
  invalid?: boolean
  required?: boolean
}

/** What `Listbox` and `Select` add for several Values. */
export interface SelectionProps<M extends boolean> {
  /**
   * Whether several Options can be selected, and what narrows `modelValue` to `V[]` or
   * `V | null`.
   *
   * `M & boolean`, never a bare `M`: a naked type parameter compiles to `type: null`, so Vue
   * skips Boolean casting and a bare `multiple` attribute arrives as `''` — falsy — silently behaving
   * as single-select. The intersection gives the compiler a concrete `boolean` to emit while
   * TypeScript still infers the literal. Guarded by `pages/playground/select-types.vue` and
   * `listbox-types.vue` (narrowing), and by the cases for a bare `multiple` in `SelectModes.spec.ts` and
   * `Listbox.spec.ts` (casting). See ADR-0003.
   */
  multiple?: M & boolean
  /**
   * Adds a Row before the Options that selects every Option the Search Query matches and that
   * is enabled, or unselects them when all are selected. Needs `multiple`. See README,
   * "Several values".
   */
  selectAll?: boolean
  selectAllLabel?: string
}

/** What `Listbox` and `Select` add for a search. An `Autocomplete` is a search field itself. */
export interface SearchFieldProps {
  /** Shows a search field. In a `Select`, `externalFilter` decides who filters. */
  searchable?: boolean
  searchPlaceholder?: string
}

/** What `Select` and `Autocomplete` add: a list in a popup, for a control that holds its Value. */
export interface PopupListProps {
  id?: string
  placeholder?: string
  /**
   * The parent narrows `items` itself (server-side search); render them untouched. Debouncing
   * belongs to the parent too. See README, on a search on a server.
   */
  externalFilter?: boolean
  clearable?: boolean
  clearLabel?: string
  /**
   * Loads the next page into `items` when the user reaches the end of the list, by the
   * keyboard, the pointer or a scroll. Return a promise: the list shows a spinner row until
   * it settles. The component asks one time for each end of the list, so a page that adds
   * nothing ends the requests until the search or `items` change. See README, "Loading more".
   */
  loadMore?: () => unknown
}

/** The slots of every list. `T` is the type of an Item, and of a child of an Item in a nested list. */
export interface OptionListSlots<T> {
  /** The content of an Option, beside the indicator. */
  option?: (props: { option: ListOption<T>, selected: boolean, active: boolean }) => any
  /** The content of a Group label. */
  group?: (props: { group: ListGroup<T> }) => any
  /** Replaces `emptyText`. */
  empty?: (props: { query: string }) => any
}

/** The slot that `Select` and `Autocomplete` add. */
export interface PopupListSlots {
  /** Replaces the spinner that shows while the list loads and has no Options. */
  loading?: () => any
}
