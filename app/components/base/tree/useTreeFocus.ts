import type { Ref } from 'vue'
import type { TreeRowLayout } from './rowLayout'
import type { KeyPath, TreeNode, useTree } from './useTree'
import { keyPathOf, pathOf } from './useTree'

export interface UseTreeFocusOptions<I> {
  tree: ReturnType<typeof useTree<I>>
  root: Readonly<Ref<HTMLElement | null>>
  /** No row of a disabled Tree takes focus. */
  disabled: () => boolean
  isVirtual: () => boolean
  layout: () => TreeRowLayout<I>
  /** Focus is no longer on a row: it is on a control in a row, or outside the Tree. */
  onRowLeave: () => void
}

/**
 * The focus of a Tree, which roves real DOM focus: the Focused Node, the one row with `tabindex="0"`,
 * and the elements of the rows. Terms in Title Case are defined in CONTEXT.md, section Tree. See
 * DESIGN.md, "The Tree roves real DOM focus".
 */
export function useTreeFocus<I>(options: UseTreeFocusOptions<I>) {
  const { tree, root } = options

  // -------------------------------------------------------------------------- rows

  const rows = new Map<Key, HTMLElement>()
  /** A drag event gives an element, and a Move needs its Node. */
  const keyByRow = new WeakMap<Element, Key>()

  /** The Key of a Node that `focusNode` focuses when its row mounts, in the render that follows. */
  let pendingFocusKey: Key | null = null

  function registerRow(key: Key, el: HTMLElement) {
    rows.set(key, el)
    keyByRow.set(el, key)
    if (key === pendingFocusKey) {
      pendingFocusKey = null
      el.focus()
    }
  }

  /**
   * Only removes its own element. A row that moves to another parent mounts its new instance
   * before the old one unmounts, and both have the same Key.
   */
  function unregisterRow(key: Key, el: HTMLElement) {
    if (rows.get(key) === el) rows.delete(key)
  }

  /** The Key of the row that `el` is. `undefined` for an element in a row, such as a button. */
  function keyOfRow(el: Element) {
    return keyByRow.get(el)
  }

  // ------------------------------------------------------------------ Focused Node

  /**
   * The Node whose row had DOM focus last, while focus is in the Tree; `null` while focus is outside.
   * A control in the row counts as the row.
   * Read `focused` instead: this Node can be hidden, or its Item can be gone from `items`.
   *
   * A write of equal Keys keeps the current path, because each change makes Vue check every row. The setter
   * does not track the path, so an effect of a consumer that calls `focus` does not run again when focus moves.
   */
  const focusedPath = customRef<KeyPath | null>((track, trigger) => {
    let current: KeyPath | null = null
    return {
      get() {
        track()
        return current
      },
      set(next) {
        const isSame = next && current ? next.length === current.length && next.every((key, index) => key === current![index]) : next === current
        if (isSame) return
        current = next
        trigger()
      },
    }
  })

  /**
   * The Key of the row that holds DOM focus. It differs from the Focused Node only while focus moves
   * to a row that is not rendered yet; a virtual Tree keeps both rows until the move ends.
   */
  const focusHolderKey = shallowRef<Key | null>(null)

  /**
   * `focusedPath` resolved to a Visible Node of the current build: the Node, or its nearest ancestor
   * that is a Visible Node.
   */
  const focused = computed(() => focusedPath.value && tree.nearestVisibleOnPath(focusedPath.value))

  /** `focusedPath` from before focus left the Tree. */
  const lastFocusedPath = shallowRef<KeyPath | null>(null)

  /** The Node of the one row with `tabindex="0"`. See README, "Accessibility". */
  const tabStopNode = computed<TreeNode<I> | undefined>(() => {
    if (options.disabled()) return undefined
    if (focused.value) return focused.value
    const selected = tree.firstSelected.value
    // A search can hide the Selected Node and all its ancestors.
    return (selected && tree.nearestVisible(selected))
      ?? (lastFocusedPath.value && tree.nearestVisibleOnPath(lastFocusedPath.value))
      ?? tree.visibleNodes.value[0]
  })
  const tabStopKey = computed(() => tabStopNode.value?.key)

  function focusNode(node: TreeNode<I>) {
    focusedPath.value = keyPathOf(node)
    // `focus()` scrolls a row that is in the document.
    if (options.isVirtual()) options.layout().scrollToNode(node)
    // A row that is not rendered yet takes focus when it mounts: a virtual Tree renders the row of
    // the Focused Node, and an expansion in the same handler renders the rows below it. See
    // DESIGN.md, "Virtual mode".
    const row = rows.get(node.key)
    if (row) {
      pendingFocusKey = null
      row.focus()
      dropFailedFocus()
    } else {
      pendingFocusKey = node.key
      nextTick(dropFailedFocus)
    }
  }

  /**
   * Focus did not reach a row, for example because the Tree is hidden or `inert`. A Focused Node
   * without focus would make the watch below take focus from the user at the next change of `items`.
   * It reads the document and not `focusHolderKey`, for the same reason as the setter of `focusedPath`.
   */
  function dropFailedFocus() {
    if (isNodeInside(root.value, document.activeElement)) return
    focusedPath.value = null
    pendingFocusKey = null
  }

  /** The row of `node`, or a control in it, takes focus. */
  function onRowFocus(node: TreeNode<I>, event: FocusEvent) {
    focusedPath.value = keyPathOf(node)
    focusHolderKey.value = node.key
    // A control in the row owns its keys, so Escape and Enter no longer reach a keyboard Move.
    if (keyOfRow(event.target as Element) === undefined) options.onRowLeave()
  }

  function onFocusout(event: FocusEvent) {
    if (isNodeInside(root.value, event.relatedTarget)) return
    if (event.relatedTarget) leave()
    // Chrome sends `focusout` without `relatedTarget` when it removes the focused row, during a
    // render. The watch below moves focus back into the Tree after that render, before this check.
    // In a virtual Tree the target row can mount later, and `pendingFocusKey` then waits for it.
    else nextTick(() => {
      if (pendingFocusKey === null && !isNodeInside(root.value, document.activeElement)) leave()
    })
  }

  function leave() {
    options.onRowLeave()
    if (focusedPath.value) lastFocusedPath.value = focusedPath.value
    // Focus that returns to the Tree enters at the Selected Node, as APG specifies. Without one, it
    // enters at `lastFocusedPath`.
    focusedPath.value = null
    focusHolderKey.value = null
    pendingFocusKey = null
  }

  /** No Visible Nodes: no row can take focus, so the root takes it. See README, "Search". */
  const isEmpty = computed(() => tree.visibleNodes.value.length === 0)

  /**
   * Keeps DOM focus where `focused` says while focus is in the Tree. The Focused Node can leave the
   * Visible Nodes: its Parent Node collapses, its Item leaves `items`, or a search hides it.
   * `focused` then names its nearest ancestor that is a Visible Node, and focus moves there, so that
   * it does not go to `<body>`. Without such an ancestor, focus moves to the first Visible Node, or
   * to the root when there is none. When rows come back, focus moves from the root to a row,
   * because the root loses `tabindex`. Tab can also reach the empty root, and then no Node had
   * focus: focus moves to the tab stop.
   *
   * After the render, so that the row of the target exists. Focus inside the row or the root stays where
   * it is, so that a control in a row slot or in the `empty` slot keeps focus when `items` changes.
   *
   * Each change of `items` runs it, because the Focused Node can stay the same object while an
   * ancestor moves. The Focused Node then has other ancestors. Its row can also lose focus, because
   * the browser removes a nested row from its old place.
   */
  watch([focused, isEmpty, tree.roots], ([node]) => {
    const path = focusedPath.value
    if (!path && document.activeElement !== root.value) return
    if (path) focusedPath.value = tree.currentPath(path)
    const target = node ?? (path ? tree.visibleNodes.value[0] : tabStopNode.value)
    const holder = target ? rows.get(target.key) : root.value
    if (isNodeInside(holder, document.activeElement)) return
    if (target) focusNode(target)
    else root.value?.focus()
  }, { flush: 'post' })

  // ----------------------------------------------------------------------- methods

  /** The `focus` method. See `TreeExposed`. */
  function focusKey(key?: Key) {
    if (options.disabled()) return
    const node = key === undefined ? tabStopNode.value : tree.nodeByKey.value.get(key)
    const visible = node && tree.nearestVisible(node)
    if (visible) focusNode(visible)
    // Only an empty Tree has no tab stop, and its root takes focus.
    else if (key === undefined) root.value?.focus()
  }

  /** The number of `reveal` calls that expand Nodes now. */
  let reveals = 0
  /** While `true`, an expansion has no animation. It would move the row away from where the Tree scrolls to. */
  const isRevealing = () => reveals > 0

  /**
   * Expands the ancestors of the Node, when `mayExpand` allows it. Resolves to the Node, or to
   * `undefined` when it is not a Visible Node after the render.
   */
  async function expandTo(key: Key, mayExpand = () => true) {
    // Before the first wait, so that it covers an expansion in the same handler, such as a drop "on" a Node.
    reveals += 1
    try {
      // The consumer can change `items` in the same handler, and the Tree receives them at the next render.
      await nextTick()
      const node = tree.nodeByKey.value.get(key)
      if (!node || tree.isHiddenBySearch(node)) return undefined
      if (mayExpand()) tree.setExpanded(pathOf(node).slice(1), true)
      // The parent answers and the rows render. The parent can refuse the expansion.
      await nextTick()
      return tree.visibleIndex.value.has(key) ? tree.nodeByKey.value.get(key) : undefined
    } finally {
      reveals -= 1
    }
  }

  /** See `TreeExposed`. */
  async function reveal(key: Key, { focus = true }: { focus?: boolean } = {}) {
    const node = await expandTo(key)
    if (!node) return false
    if (focus && !options.disabled()) focusNode(node)
    // Also after `focusNode`: `focus()` does not scroll to a row that has focus already.
    options.layout().scrollToNode(node)
    // A virtual Tree renders the row now, so a caller can use the row after this promise.
    await nextTick()
    return true
  }

  /**
   * Focuses the first Moved Node after a Move, and reveals it at its new place. `isMoved` is `false`
   * while the consumer has not changed `items`: it saves the Move first, or refuses it. The Tree must
   * not expand the old place then.
   */
  async function focusMoved(key: Key, isMoved: () => boolean) {
    await expandTo(key, isMoved)
    focusKey(key)
  }

  return {
    rows: rows as ReadonlyMap<Key, HTMLElement>,
    registerRow,
    unregisterRow,
    keyOfRow,
    focused,
    focusHolderKey: readonly(focusHolderKey),
    tabStopKey,
    isEmpty,
    focusNode,
    onRowFocus,
    onFocusout,
    focusKey,
    reveal,
    focusMoved,
    isRevealing,
  }
}
