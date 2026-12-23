import type { VirtualProp } from './useVirtualRows'
import type { ListOption, ScrollToIndex } from '~/composables/useOptionList'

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
 * What `ListboxView` draws is not here. It arrives as props, so a host can freeze it — see
 * DESIGN.md.
 */
export interface ListboxContext {
  activeKey: Ref<Key | null>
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
  /** The `virtual` prop of the host. It is a mode and not content, so a host does not freeze it. */
  virtual: () => VirtualProp | undefined
  /**
   * `ListboxView` calls it when the end of the list is in view. `byUser` is `true` for a scroll or
   * the wheel, and `false` for a check after a render or a settled load. See `useListEnd`.
   */
  onEndReached?: (byUser: boolean) => void
  /**
   * Whether `onEndReached` can start a request now. `ListboxView` checks the end again when it
   * becomes `true`.
   */
  canLoadMore?: () => boolean
  /**
   * The state of a Row that is a checkbox over other Options, such as the select-all Row of a
   * `Select`. `undefined` for an Option, which shows `isSelected`.
   */
  checkedState?: (option: ListOption<any>) => boolean | 'mixed' | undefined
  /**
   * An Option that the keyboard reaches but that the user cannot select, such as a Locked Item of
   * a `TransferList`. APG lets a listbox keep a disabled Option focusable. `option.disabled`
   * instead takes the Option out of navigation, unless the host sets `skipDisabled: false`.
   */
  isUnselectable?: (option: ListOption<any>) => boolean
}

export const [provideListboxContext, injectListboxContext]
  = createContext<ListboxContext>('ListboxContext')

/**
 * Provides `ListboxContext` from a host's option list. `list` is the return value of
 * `useOptionList`, or of a composable that passes its members through.
 */
export function provideListbox(
  list: Pick<ListboxContext, 'activeKey' | 'isSelected' | 'setActiveIndex' | 'setScrollToIndex' | 'checkedState' | 'isUnselectable' | 'onOptionPress'>
    & { reachEnd?: (byUser: boolean) => void, canLoadMore?: Readonly<Ref<boolean>> },
  onOptionSelect: ListboxContext['onOptionSelect'],
  virtual: ListboxContext['virtual'] = () => undefined,
) {
  provideListboxContext({
    activeKey: list.activeKey,
    isSelected: list.isSelected,
    setActiveIndex: list.setActiveIndex,
    setScrollToIndex: list.setScrollToIndex,
    onOptionSelect,
    virtual,
    onEndReached: list.reachEnd,
    canLoadMore: list.canLoadMore && (() => list.canLoadMore!.value),
    checkedState: list.checkedState,
    isUnselectable: list.isUnselectable,
    onOptionPress: list.onOptionPress,
  })
}
