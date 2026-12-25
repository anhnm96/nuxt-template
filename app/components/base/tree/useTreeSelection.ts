import type { MaybeRefOrGetter } from 'vue'
import type { TreeNode, useTree } from './useTree'
import type { GestureModifiers } from '~/utils/modifiers'

/**
 * How a click, a key and a focus move change the selection: the Selection Behavior, the Anchor
 * Node and the Range. Terms in Title Case are defined in CONTEXT.md, section Tree.
 *
 * It owns no focus and no DOM. The caller gives the Node that had focus before a gesture, so
 * that this file never reads focus. See DESIGN.md, "Selection gestures".
 */

export type TreeSelectionBehavior = 'toggle' | 'replace'

export interface UseTreeSelectionOptions<I> {
  tree: ReturnType<typeof useTree<I>>
  multiple: MaybeRefOrGetter<boolean>
  behavior: MaybeRefOrGetter<TreeSelectionBehavior>
  /** The Values the model holds, as `useTree` reads them. */
  selectedValues: MaybeRefOrGetter<unknown[]>
  /**
   * Writes the model: an array for a multiple Tree, a Value or `null` for a single Tree.
   * `selectedValues` must return the write at once, as a model from `useSameTickModel` does.
   */
  write: (value: unknown) => void
}

interface Anchor<I> {
  /**
   * The Node object and not its Key, so that it resolves to its nearest Visible ancestor when
   * it is hidden or its Item leaves `items`. The same pattern as `focusedNode` in `useTreeFocus`.
   */
  node: TreeNode<I>
  /** A gesture gave the Node its state. Otherwise the Node only had focus. */
  isChosen: boolean
  /** The Values of the model after the last gesture. A copy, because the parent can change the array in place. */
  values: unknown[]
}

export function useTreeSelection<I>(options: UseTreeSelectionOptions<I>) {
  const { tree } = options
  const isMultiple = () => toValue(options.multiple)
  const isReplace = () => toValue(options.behavior) === 'replace'

  /** The Anchor Node. See CONTEXT.md. */
  let anchor: Anchor<I> | null = null

  /** Raw, because a read of each Value through a proxy is slow in a large selection. */
  const currentValues = () => toRaw(toValue(options.selectedValues))

  function setAnchor(node: TreeNode<I>, isChosen: boolean) {
    anchor = { node, isChosen, values: [...currentValues()] }
  }

  function write(value: unknown) {
    options.write(value)
    if (anchor) anchor.values = [...currentValues()]
  }

  /**
   * The model changed outside the Tree since the last gesture, for example with a "Clear" button.
   * Only a Shift gesture asks, so a selection change costs no comparison.
   */
  function isChangedOutside(known: unknown[]) {
    const values = currentValues()
    if (values.length !== known.length) return true
    if (values.every((value, index) => value === known[index])) return false
    // The parent can answer with copies of the Items, or in another order.
    const keys = tree.selectedKeys.value
    return known.some((value) => {
      const key = tree.keyOfValue(value)
      return key !== null && !keys.has(key)
    })
  }

  /**
   * The Anchor Node resolved to a Visible Node. Without one, `fallback` becomes the Anchor
   * Node. `fallback` is the Node that had focus before the gesture.
   */
  function resolveAnchor(fallback: TreeNode<I> | null | undefined): Pick<Anchor<I>, 'node' | 'isChosen'> | undefined {
    // The user cannot see an Anchor Node of an old selection, so its Range would look random.
    if (anchor && isChangedOutside(anchor.values)) anchor = null
    if (anchor) {
      // After a new build, the Anchor Node moves to the Node with the same Key, so that it does
      // not keep the old build in memory. A removed Node keeps its old object, so that it still
      // resolves to its nearest Visible ancestor.
      anchor.node = tree.nodeByKey.value.get(anchor.node.key) ?? anchor.node
      const node = tree.nearestVisible(anchor.node)
      // An ancestor only stands for the hidden Anchor Node, and no gesture gave it its state.
      if (node) return { node, isChosen: anchor.isChosen && node.key === anchor.node.key }
    }
    const node = fallback ? tree.nearestVisible(fallback) : undefined
    if (!node) return undefined
    setAnchor(node, false)
    return { node, isChosen: false }
  }

  /** The Range from `a` to `b`, both included, in the order of the Visible Nodes. */
  function range(a: TreeNode<I>, b: TreeNode<I>): TreeNode<I>[] {
    const from = tree.visibleIndex.value.get(a.key)
    const to = tree.visibleIndex.value.get(b.key)
    if (from === undefined || to === undefined) return [b]
    return tree.visibleNodes.value.slice(Math.min(from, to), Math.max(from, to) + 1)
  }

  // ---------------------------------------------------------------- model writes

  /**
   * Sets each Node that can be selected to `selected`. Keeps the Values of other Nodes. Under
   * a Cascade, each Parent Node also sets the Nodes below it.
   */
  function setNodes(nodes: TreeNode<I>[], selected: boolean) {
    // A Partly Selected Node differs from both states, so it changes to either.
    const state = selected ? 'selected' : 'unselected'
    const targets = nodes.filter(node => tree.canChangeState(node) && tree.selectionState(node) !== state)
    if (!targets.length) return
    const current = toValue(options.selectedValues)
    const next = tree.nextValues(targets, selected)
    // Under a Cascade, a target with only disabled leaves below it changes nothing.
    if (next.length !== current.length || next.some((value, i) => value !== current[i])) write(next)
  }

  /**
   * A multiple Tree: makes the Nodes that can be selected the only Selected Nodes. When no Node
   * can be selected, the selection stays, as it does when focus moves to such a Node.
   */
  function selectOnly(nodes: TreeNode<I>[]) {
    const targets = nodes.filter(tree.canSelect)
    if (!targets.length) return
    const current = toValue(options.selectedValues)
    const unchanged = current.length === targets.length && targets.every(tree.isSelected)
    if (!unchanged) write(targets.map(node => node.value))
  }

  /**
   * Makes `node` the only Selected Node and the Anchor Node. A Node that cannot be selected
   * changes nothing. In a single Tree this is every selection, and it never clears the model.
   */
  function replaceWith(node: TreeNode<I>) {
    if (!tree.canSelect(node)) return
    setAnchor(node, true)
    if (isMultiple()) selectOnly([node])
    else if (!tree.isSelected(node)) write(node.value)
  }

  // ------------------------------------------------------------------ operations

  /**
   * Adds or removes one Node and keeps the others. In a single Tree it clears the model when
   * the Node is selected. Sets the Anchor Node.
   */
  function toggleSelected(node: TreeNode<I>) {
    if (!tree.canSelect(node)) return
    setAnchor(node, true)
    if (isMultiple()) setNodes([node], !tree.isSelected(node))
    else write(tree.isSelected(node) ? null : node.value)
  }

  /**
   * A press: a click on a row or its checkbox, or Enter and Space on the Focused Node. `origin` is
   * the Node that had focus before the gesture.
   *
   * Returns `false` and changes nothing when `node` cannot be selected, so that the caller can
   * toggle it instead. A target that cannot be selected never makes a Range.
   */
  function press(node: TreeNode<I>, mods: GestureModifiers, origin: TreeNode<I> | null | undefined): boolean {
    if (!tree.canSelect(node)) return false
    if (!isMultiple()) {
      replaceWith(node)
      return true
    }

    // Without an Anchor Node and a Focused Node, a Range has no fixed end, and a Shift
    // gesture acts as the same gesture without Shift.
    const start = mods.shift ? resolveAnchor(origin) : undefined
    if (start) {
      const nodes = range(start.node, node)
      if (!isReplace()) setNodes(nodes, !tree.isSelected(node))
      else if (mods.primary) setNodes(nodes, true)
      else selectOnly(nodes)
      // The Range gave the Anchor Node its state too, unless an ancestor stands for it.
      if (anchor?.node.key === start.node.key) anchor.isChosen = true
    } else if (isReplace() && !mods.primary) {
      replaceWith(node)
    } else {
      toggleSelected(node)
    }
    return true
  }

  /**
   * The selection after a key that moves focus from `from` to `to`. Under replace, the
   * selection follows focus. Under toggle, it changes only with Shift. The caller clears
   * `shift` for a key that cannot extend a Range.
   *
   * At the end of the list, a key does not move focus and `from` is `to`. With Shift it still
   * makes a Range, so that Shift+End on the last Node acts. Without Shift it does nothing, so
   * that a plain arrow key there does not replace a selection made with Ctrl.
   */
  function followFocus(from: TreeNode<I>, to: TreeNode<I>, mods: GestureModifiers) {
    if (from.key === to.key && !mods.shift) return
    if (!isMultiple()) {
      if (isReplace()) replaceWith(to)
      return
    }

    const start = mods.shift ? resolveAnchor(from) : undefined

    if (isReplace()) {
      // Ctrl+Shift adds the Range, as Ctrl+Shift+click does.
      if (start && mods.primary) setNodes(range(start.node, to), true)
      else if (start) selectOnly(range(start.node, to))
      // A Node that cannot be selected takes focus only, and the selection stays.
      else if (!mods.primary) replaceWith(to)
      return
    }

    if (!start) return
    // The Nodes passed over take the state of the Anchor Node. `from` is already done, so a
    // move back towards the Anchor Node undoes nothing and the run does not shrink.
    const nodes = range(from, to).filter(node => node.key !== from.key)
    // The state of an Anchor Node that no gesture chose is not a choice of the user, so the walk
    // selects. The same holds for one that cannot be selected.
    setNodes(nodes, start.isChosen && tree.canSelect(start.node) ? tree.isSelected(start.node) : true)
  }

  return { press, followFocus, toggleSelected }
}
