import type { ListOption, UseOptionListReturn } from '~/composables/list/useOptionList'
import { REORDER_HANDLE } from './context'
import { reorderRowsComponent } from './reorderRows'

/** The row that opened the Reorder menu. */
export interface ReorderMenuTarget {
  /** The Label of the row. */
  label: string
  /** The position of the row in the list now, from 0, or -1 when the list no longer has the row. */
  index: number
  /** The number of rows in the list now. */
  count: number
  /** The handle of the row. The menu shows beside it. */
  anchor: HTMLElement
}

/** A Reorder that the parent took. */
export interface ReorderResult {
  label: string
  /** The new position of the row, from 1. */
  position: number
  count: number
}

export interface UseListboxReorderOptions<T> {
  list: Pick<UseOptionListReturn<T>, 'allOptions' | 'matchedOptions' | 'visibleOptions' | 'activeOption' | 'navigate'>
  /** The rows have a handle. `Alt` and an arrow then never move only the Active Option. */
  enabled: () => boolean
  /**
   * The user cannot Reorder now, for a reason that only the host knows. It must be `true` while the
   * host gives `list` only a part of its Items.
   */
  suspended: () => boolean
  /** Makes the row at an index in the Visible Options the Active Option, with no scroll. */
  activate: (index: number) => void
  /** Moves the Item at `from` to `to`. The host writes the new order. */
  move: (from: number, to: number) => void
}

/**
 * The ways to Reorder a list in the page: a drag, the Reorder menu, and `Alt` with an arrow.
 * `Listbox` and the Chosen List of a `TransferList` use it. The order belongs to the host.
 *
 * `ListboxReorderRows` runs the drag, `ListboxReorderHandle` is the handle, and `ListboxReorder` has
 * the menu and the hint. See ADR-0025.
 */
export function useListboxReorder<T>(options: UseListboxReorderOptions<T>) {
  const { allOptions, matchedOptions, visibleOptions, activeOption, navigate } = options.list

  /**
   * `false` while the list hides a row or shows the rows in another order, because the user cannot
   * see where a row then lands. While it is `true`, an index in the matched Options is an index in
   * the Items.
   */
  const canReorder = computed(() => options.enabled() && !options.suspended() && isInFullOrder())

  function isInFullOrder() {
    const all = allOptions.value
    const matched = matchedOptions.value
    // Without a search they are the same array.
    return matched === all || all.every((option, index) => option === matched[index])
  }

  /** The last Reorder that the parent took, for a live region. */
  const reordered = shallowRef<ReorderResult | null>(null)

  /**
   * The Reorder that the parent did not take yet. The parent can take it later, such as after a save,
   * or refuse it. `passed` is the first row that the moved row must pass, and `isDown` is the
   * direction. `activeKey` is the Active Option at the time of the move.
   */
  const pending = shallowRef<{ key: Key, passed: Key, isDown: boolean, activeKey: Key | undefined } | null>(null)

  // A comparison with the row that it passed, and not with an index: the parent can choose another
  // position, and new Items above the row change its index with no move.
  watch(() => pending.value && allOptions.value, () => {
    if (!pending.value) return
    const { key, passed, isDown, activeKey } = pending.value
    const all = allOptions.value
    const index = all.findIndex(option => option.key === key)
    const passedIndex = all.findIndex(option => option.key === passed)
    if (index === -1 || passedIndex === -1) {
      pending.value = null
      return
    }
    if ((index > passedIndex) !== isDown) return
    pending.value = null
    reordered.value = { label: all[index]!.label, position: index + 1, count: all.length }
    // The user can move the Active Option before a late answer, and it then stays there.
    if (activeOption.value?.key !== activeKey) return
    const visibleIndex = visibleOptions.value.findIndex(option => option.key === key)
    if (visibleIndex !== -1) navigate(visibleIndex)
  }, { flush: 'post' })

  /**
   * Moves the row with `key` to the index `to` in the Items. After the parent writes the new order,
   * the Active Option goes to the row and the list scrolls to it.
   */
  function reorderTo(key: Key, to: number) {
    const matched = matchedOptions.value
    const from = matched.findIndex(option => option.key === key)
    const target = clamp(to, 0, matched.length - 1)
    // The select-all Row is not in the matched Options, so it stays.
    if (!canReorder.value || from === -1 || from === target) return
    const isDown = target > from
    pending.value = { key, passed: matched[from + (isDown ? 1 : -1)]!.key, isDown, activeKey: activeOption.value?.key }
    options.move(from, target)
  }

  const menuOpen = ref(false)
  /** The row that opened the menu. It is a copy, so the closing menu keeps its label. */
  const menuRow = shallowRef<{ key: Key, label: string, anchor: HTMLElement } | null>(null)
  /** `null` until the first open, and the menu mounts then. It stays after a close. */
  const menuTarget = computed<ReorderMenuTarget | null>(() => {
    const row = menuRow.value
    const all = allOptions.value
    // The Items can change while the menu is open, so the index and the count are not part of the copy.
    return row && { label: row.label, anchor: row.anchor, count: all.length, index: all.findIndex(option => option.key === row.key) }
  })
  watch(() => menuTarget.value?.index === -1, (isGone) => {
    if (isGone) menuOpen.value = false
  })

  // `ListboxView` replaces the Rows when the component arrives, so an open menu needs the new handle.
  watch(reorderRowsComponent, () => {
    const row = menuRow.value
    const option = row && allOptions.value.find(option => option.key === row.key)
    const anchor = option && document.getElementById(option.id)?.querySelector<HTMLElement>(REORDER_HANDLE)
    if (anchor) menuRow.value = { ...row, anchor }
  }, { flush: 'post' })

  /** A click with no press, such as one from assistive technology, also makes the row the Active Option. */
  function openMenu(option: ListOption<T>, event: MouseEvent) {
    if (!canReorder.value) return
    options.activate(visibleOptions.value.indexOf(option))
    menuRow.value = { key: option.key, label: option.label, anchor: event.currentTarget as HTMLElement }
    menuOpen.value = true
  }

  function onMenuReorder(to: number) {
    if (menuRow.value) reorderTo(menuRow.value.key, to)
  }

  /** Returns `true` for a key that it uses. `onListKeydown` of `useInlineListbox` gives the other keys to the list. */
  function handleKeydown(event: KeyboardEvent) {
    if (!options.enabled() || !event.altKey || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return false
    event.preventDefault()
    const option = activeOption.value
    if (option) reorderTo(option.key, matchedOptions.value.indexOf(option) + (event.key === 'ArrowDown' ? 1 : -1))
    return true
  }

  return { canReorder, reordered, reorderTo, menuOpen, menuTarget, openMenu, onMenuReorder, handleKeydown }
}

/** What `ListboxReorder` needs of the state. */
export type ListboxReorderState = Pick<ReturnType<typeof useListboxReorder>, 'reordered' | 'menuOpen' | 'menuTarget' | 'onMenuReorder'>
