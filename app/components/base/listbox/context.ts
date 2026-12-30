import type { VirtualProp } from './useVirtualRows'
import type { ListOption, ScrollToIndex } from '~/composables/list/useOptionList'

/** The part of a Row that a click reached. See `onOptionSelect`. */
export type ListboxClickPart = 'row' | 'check'

/**
 * The drag handle in a Row of a `reorderable` ListboxView. `DragList` starts a drag only from it, and
 * `ListboxOption` does not cancel a press on it.
 */
export const REORDER_HANDLE = '[data-reorder-handle]'

/**
 * The live state an option row reads. A host provides it from its `useOptionList`.
 *
 * What `ListboxView` draws is not here. It arrives as props. See DESIGN.md.
 */
export interface ListboxContext {
  /** The id of the Active Option. A Row compares it with its own, because two Options can have one Key. */
  activeDescendantId: Readonly<Ref<string | undefined>>
  /** The index of the Active Option in the Visible Options, or `-1`. */
  activeIndex: Readonly<Ref<number>>
  isSelected: (option: ListOption<any>) => boolean
  /** Moves the Active Option without scrolling. A Row calls it when the pointer moves on it and it is not Active. */
  setActiveIndex: (index: number) => void
  /**
   * The host decides whether this replaces, toggles or commits, and whether to close. `event` is
   * the click, so a host can read `shiftKey` for a range. `part` is `check` for a click on the
   * check area of a Row in a list with `checkArea`, and `row` for every other click.
   */
  onOptionSelect: (option: ListOption<any>, event?: MouseEvent, part?: ListboxClickPart) => void
  /**
   * A press on a Row that the user can select, before the click. A host whose list takes the focus
   * on a press moves the Active Option here, as `TransferList` does.
   */
  onOptionPress?: (index: number) => void
  /**
   * `ListboxView` gives the list the function that scrolls an Option into view. Only `ListboxView`
   * knows which Rows are in the document.
   */
  setScrollToIndex: (scrollToIndex: ScrollToIndex) => void
  /** The `virtual` prop of the host. */
  virtual: () => VirtualProp | undefined
  /**
   * `ListboxView` calls it when the end of the list is in view. `byUser` is `true` for a scroll or
   * the wheel, and `false` for a check after a render or a settled load. See `useListEnd`.
   */
  reachEnd?: (byUser: boolean) => void
  /** Whether `reachEnd` can start a request now. `ListboxView` checks the end again when it becomes `true`. */
  canLoadMore?: Readonly<Ref<boolean>>
  /**
   * The state of a Row that is a checkbox over other Options, such as the select-all Row of a
   * `Select`. `undefined` for an Option, which shows `isSelected`.
   */
  checkedState?: (option: ListOption<any>) => boolean | 'mixed' | undefined
  /** The whole list is disabled, so the user can select no Option. For one Option, see `option.disabled`. */
  isDisabled?: () => boolean
}

export const [provideListboxContext, injectListboxContext]
  = createContext<ListboxContext>('ListboxContext')

/**
 * Provides `ListboxContext` from a host's option list. `list` is the return value of
 * `useOptionList`, or of a composable that passes its members through.
 */
export function provideListbox(
  list: Omit<ListboxContext, 'onOptionSelect' | 'virtual'>,
  onOptionSelect: ListboxContext['onOptionSelect'],
  virtual: ListboxContext['virtual'] = () => undefined,
) {
  provideListboxContext({ ...list, onOptionSelect, virtual })
}
