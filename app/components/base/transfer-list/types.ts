import type { VirtualProp } from '../listbox/useVirtualRows'

/** The normalised view of an Item that both lists draw. */
export interface TransferOption<I, K extends Key = Key> {
  item: I
  key: K
  label: string
  description: string | undefined
  keywords: readonly string[]
  /** A Locked Item. See CONTEXT.md. */
  locked: boolean
}

export type TransferListSide = 'available' | 'chosen'

/**
 * What a click on a row does. `check` checks the Item, and a Transfer moves the Checked Items.
 * `click` Transfers the Item at once. Only `chosenCheckable` gives checks in `click` mode, and
 * only to the Chosen List.
 */
export type TransferListMode = 'check' | 'click'

/**
 * `TransferList` gives each pane this type, with the `optionHeight` of that list. It is the
 * `VirtualProp` of `ListboxView` without `groupHeight`, because the lists have no Groups.
 */
export type TransferPaneVirtual = boolean | Omit<Exclude<VirtualProp, boolean>, 'groupHeight'>

/**
 * The `virtual` prop of `TransferList`. `optionHeight` is one height for both lists, or a height
 * for each list, for an `#available-item` and a `#chosen-item` of different heights. A list with
 * no height uses 32px. The other fields apply to both lists.
 */
export type TransferVirtualProp = boolean | (Omit<Exclude<TransferPaneVirtual, boolean>, 'optionHeight'> & {
  optionHeight?: number | Partial<Record<TransferListSide, number>>
})

/** Turns a chevron to point down and up when the lists sit in a column. */
const COLUMN_ROTATION = 'rotate-90 md:rotate-0'

/**
 * The chevron that points from each list at the other one. It points down and up when the lists
 * sit in a column.
 */
export const TRANSFER_ICONS = {
  available: { name: 'mdi:chevron-right', class: COLUMN_ROTATION },
  chosen: { name: 'mdi:chevron-left', class: COLUMN_ROTATION },
} as const satisfies Record<TransferListSide, { name: string, class: string }>

/** The double chevron of the button that Transfers all the Visible Items of a list, in `click` mode. */
export const TRANSFER_ALL_ICONS = {
  available: { name: 'mdi:chevron-double-right', class: COLUMN_ROTATION },
  chosen: { name: 'mdi:chevron-double-left', class: COLUMN_ROTATION },
} as const satisfies Record<TransferListSide, { name: string, class: string }>

/** A List Filter. Return `false` to hide the Item from that list. See CONTEXT.md. */
export type TransferListFilter<I> = (item: I, list: TransferListSide) => boolean

/**
 * The props of the `#item` slot. `#available-item` and `#chosen-item` get the same props, with
 * `L` set to their own list.
 */
export interface TransferItemSlotProps<I, L extends TransferListSide = TransferListSide> {
  item: I
  /** The list that shows the row. */
  list: L
  /** The Label, from `itemLabel`. */
  label: string
  /** The description, from `itemDescription`. */
  description: string | undefined
  checked: boolean
  locked: boolean
}

export interface TransferFilterSlotProps {
  list: TransferListSide
  /** The Search Query of the list, as typed. */
  query: string
  /** Sets the Search Query. The list matches it against the Label and `itemKeywords`. */
  setQuery: (query: string) => void
  /**
   * Bind it to the text field of the slot with `v-bind`. The arrows, `PageUp` and `PageDown` then
   * move the Active Option, `Enter` acts on it, and `Escape` clears the search. A screen reader
   * announces the Active Option. It holds no value, label or placeholder; give them yourself.
   */
  fieldProps: TransferFieldProps
}

/** The ARIA and the handlers that make a text field control the list, as the built-in search field does. */
export interface TransferFieldProps {
  'role': 'combobox'
  'aria-expanded': 'true'
  'aria-autocomplete': 'list'
  'aria-controls': string
  'aria-describedby': string | undefined
  /**
   * Requires the native event. The list takes the field from it, and then writes `aria-activedescendant`
   * on the field itself. So this object does not hold that attribute.
   */
  'onFocus': (event: FocusEvent) => void
  'onKeydown': (event: KeyboardEvent) => void
  /** Searches during a composition on Android, where `v-model` and an IME check would wait. */
  'onInput': (event: Event) => void
}

export interface TransferEmptySlotProps {
  list: TransferListSide
  /** The trimmed Search Query of the list, or `''` when the list itself has no Items. */
  query: string
  /** True when the list has Items, but the search or the List Filter hides all of them. */
  filtered: boolean
}
