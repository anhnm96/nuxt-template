import type { TreeDropPosition } from './treeMove'
import type { TreeNode } from './useTree'

export interface TreeSlotProps<I> {
  item: I
  node: TreeNode<I>
  level: number
  expanded: boolean
  selected: boolean
  /** See CONTEXT.md — Partly Selected Node. Always `false` without a Cascade. */
  partlySelected: boolean
  /** The Focused Node. See CONTEXT.md. */
  focused: boolean
  disabled: boolean
  /** `loadChildren` runs for this Unloaded Parent Node. */
  loading: boolean
  /** The last load of this Unloaded Parent Node failed. The next load of the Node clears it. */
  loadFailed: boolean
  /** The Node is one of the Moved Nodes of a Move. See CONTEXT.md — Moved Nodes. */
  moving: boolean
  /** The Node is a Matching Node. Always `false` without a search. See CONTEXT.md — Matching Node. */
  matched: boolean
  /** The Drop Position when the Drop Target is on this Node, else `null`. */
  dropPosition: TreeDropPosition | null
  /** Expands or collapses the Node. Does nothing on a Leaf Node or in a disabled Tree. */
  toggleExpanded: () => void
  /**
   * Adds or removes this one Node and keeps the other Selected Nodes, under both Selection
   * Behaviors. Sets the Anchor Node. Does nothing on a Node that cannot be selected.
   */
  toggleSelected: () => void
}

export interface TreeSlots<I> {
  /** The row content after the Expander. Replaces `item-leading`, `item-label` and `item-trailing`. */
  'item'?: (props: TreeSlotProps<I>) => any
  /** Replaces the built-in checkbox. Shown only where the Tree shows a checkbox. */
  'item-checkbox'?: (props: TreeSlotProps<I>) => any
  'item-leading'?: (props: TreeSlotProps<I>) => any
  'item-label'?: (props: TreeSlotProps<I>) => any
  'item-trailing'?: (props: TreeSlotProps<I>) => any
  /** Shown when there are no Visible Nodes, for example when no Node matches the Search Query. */
  'empty'?: (props: { query: string }) => any
}

/**
 * What a `TreeRow` reads from its `Tree`. The state is here as Keys and predicates, so that each
 * row derives its own booleans and re-renders only when one of them changes. See DESIGN.md.
 */
export interface TreeContext {
  /** The slots of the `Tree`. A row calls them, so that the consumer writes them one time. */
  slots: TreeSlots<any>
  /** The row with `tabindex="0"`. `undefined` when no row takes focus: the Tree is disabled or empty. */
  tabStopKey: Readonly<Ref<Key | undefined>>
  /** Without a tab stop, no row takes focus, not even from a click. */
  hasTabStop: Readonly<Ref<boolean>>
  /** The Focused Node, only while focus is in the Tree. */
  focusedKey: Readonly<Ref<Key | undefined>>
  isExpanded: (node: TreeNode<any>) => boolean
  isSelected: (node: TreeNode<any>) => boolean
  isPartlySelected: (node: TreeNode<any>) => boolean
  /** The Node takes `aria-selected`, or `aria-checked` under a Cascade. Not the same as "not disabled". */
  hasSelectionState: (node: TreeNode<any>) => boolean
  isMatch: (node: TreeNode<any>) => boolean
  /** A search shows the Node only because a Matching Node is below it. */
  isContextNode: (node: TreeNode<any>) => boolean
  /** The children that a row renders: during a search, only the ones that can be Visible Nodes. */
  searchedChildren: (parent: TreeNode<any>) => TreeNode<any>[]
  /** `aria-posinset` and `aria-setsize`. During a search they count only the siblings that the search shows. */
  positionOf: (node: TreeNode<any>) => number
  setSizeOf: (node: TreeNode<any>) => number
  /** The Node or the whole Tree is disabled. */
  isNodeDisabled: (node: TreeNode<any>) => boolean
  isLoading: (node: TreeNode<any>) => boolean
  isLoadFailed: (node: TreeNode<any>) => boolean
  /** The row is a drag source: `draggable` is set, and the Node can move. */
  canDrag: (node: TreeNode<any>) => boolean
  isMoving: (node: TreeNode<any>) => boolean
  /** The Node is a Moved Node or below one. A virtual Tree dims its row, because its rows are not nested. */
  isInsideMove: (node: TreeNode<any>) => boolean
  dropPositionOf: (node: TreeNode<any>) => TreeDropPosition | null
  /** The rows show a checkbox column. A row without a selection state leaves it empty. */
  showCheckboxes: Readonly<Ref<boolean>>
  /** The Tree cascades. The rows then use `aria-checked` and not `aria-selected`. See ADR-0019. */
  isCascade: Readonly<Ref<boolean>>
  onRowClick: (node: TreeNode<any>, event: MouseEvent) => void
  onExpanderClick: (node: TreeNode<any>, event: MouseEvent) => void
  toggleExpanded: (node: TreeNode<any>) => void
  toggleSelected: (node: TreeNode<any>) => void
  /** While `true`, an expansion has no animation. Not reactive: a row reads it in the render that expands it. */
  isRevealing: () => boolean
  /** The row or a control in it takes focus. */
  onRowFocus: (node: TreeNode<any>, event: FocusEvent) => void
  /** The Tree moves DOM focus, so it must find the row element of a Key. */
  registerRow: (key: Key, el: HTMLElement) => void
  unregisterRow: (key: Key, el: HTMLElement) => void
}

export const [provideTreeContext, injectTreeContext] = createContext<TreeContext>('Tree')
