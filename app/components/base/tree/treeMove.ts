import type { TreeNode } from './useTree'
import { isParent } from './useTree'

/**
 * The rules of a Move that need no DOM: the Moved Nodes, the Drop Targets, and where a drop
 * puts the Nodes. Terms in Title Case are defined in CONTEXT.md, section Tree. See ADR-0021.
 */

/** See CONTEXT.md — Drop Position. */
export type TreeDropPosition = 'before' | 'after' | 'on'

/** See CONTEXT.md — Drop Target. */
export interface TreeDropTarget<I> {
  node: TreeNode<I>
  position: TreeDropPosition
}

/** A Drop Target by Key, so that it survives a new build of `items`. */
export interface TreeDropTargetByKey {
  key: Key
  position: TreeDropPosition
}

/** The payload of the `move` event. See ADR-0021. */
export interface TreeMoveEvent<I> {
  /** The Moved Nodes, in tree order. */
  nodes: TreeNode<I>[]
  target: TreeDropTarget<I>
  /** The new parent of the Moved Nodes. `null` for the root. */
  parent: TreeNode<I> | null
  /**
   * The index in the children of `parent` where the Moved Nodes go. It counts the children after
   * the Moved Nodes are removed, so that the consumer removes them and then inserts them at
   * `index` with no correction.
   */
  index: number
}

/**
 * The share of the height of a Parent Node row that "before" takes at its top and "after" at
 * its bottom. "On" is the middle. The hover expansion uses the same middle.
 */
export const ON_EDGE = 0.25

export function isAtOrBelow<I>(node: TreeNode<I>, keys: ReadonlySet<Key>) {
  for (let current: TreeNode<I> | null = node; current; current = current.parent) {
    if (keys.has(current.key)) return true
  }
  return false
}

/**
 * A Parent Node whose children are loaded. Only such a Node takes "on": the consumer would
 * otherwise write the Moved Nodes into an Item whose other children never load.
 */
export function acceptsOn<I>(node: TreeNode<I>) {
  return isParent(node) && !node.unloaded
}

/** The place below the row of the Node is "before" its first child. */
export function showsChildren<I>(node: TreeNode<I>, isExpanded: (node: TreeNode<I>) => boolean) {
  return isExpanded(node) && !!node.children?.length
}

/** The new parent of the Moved Nodes after a drop on `target`. `null` for the root. */
export function parentOf<I>(target: TreeDropTarget<I>) {
  return target.position === 'on' ? target.node : target.node.parent
}

/**
 * The Nodes of `nodes` that `include` accepts, without a Node below another accepted Node:
 * that Node moves with its ancestor. `nodes` must be in tree order, so that an ancestor comes
 * before the Nodes below it.
 */
export function topmostNodes<I>(nodes: Iterable<TreeNode<I>>, include: (node: TreeNode<I>) => boolean) {
  const result: TreeNode<I>[] = []
  const keys = new Set<Key>()
  for (const node of nodes) {
    if (!include(node) || (node.parent && isAtOrBelow(node.parent, keys))) continue
    keys.add(node.key)
    result.push(node)
  }
  return result
}

/**
 * The structural rules for a Drop Target. A Drop Target on a Moved Node or below one has no
 * meaning after the Moved Nodes leave their place.
 */
export function isPossibleTarget<I>(target: TreeDropTarget<I>, movedKeys: ReadonlySet<Key>) {
  if (isAtOrBelow(target.node, movedKeys)) return false
  return target.position !== 'on' || acceptsOn(target.node)
}

/** The level of the Moved Nodes after a drop on `target`, as `aria-level` counts. */
export function levelAt<I>(target: TreeDropTarget<I>) {
  return target.position === 'on' ? target.node.level + 1 : target.node.level
}

/**
 * Where a drop on `target` puts `nodes`: the new parent and the index after removal. `null`
 * when every Moved Node stays where it is, so that the Tree emits no `move`.
 */
export function placementOf<I>(nodes: TreeNode<I>[], target: TreeDropTarget<I>, roots: TreeNode<I>[]) {
  const parent = parentOf(target)
  const siblings = parent ? parent.children! : roots
  const movedKeys = new Set(nodes.map(node => node.key))
  const rest = siblings.filter(node => !movedKeys.has(node.key))

  let index = rest.length
  if (target.position !== 'on') {
    index = rest.findIndex(node => node.key === target.node.key)
    if (target.position === 'after') index += 1
  }

  const after = [...rest.slice(0, index), ...nodes, ...rest.slice(index)]
  const unchanged = after.length === siblings.length && after.every((node, i) => node.key === siblings[i]!.key)
  return unchanged ? null : { parent, index }
}

/**
 * Every Drop Target over the Visible Nodes, in the order the keyboard steps through them, with
 * each place between two rows one time. See DESIGN.md, "Moves".
 */
export function dropTargetSequence<I>(visible: TreeNode<I>[], isExpanded: (node: TreeNode<I>) => boolean) {
  const result: TreeDropTarget<I>[] = []
  for (const node of visible) {
    if (node.position === 1) result.push({ node, position: 'before' })
    if (isParent(node)) result.push({ node, position: 'on' })
    if (showsChildren(node, isExpanded)) continue
    for (let current: TreeNode<I> | null = node; current; current = current.parent) {
      result.push({ node: current, position: 'after' })
      if (current.position !== current.setSize) break
    }
  }
  return result
}

export interface PointerReading<I> {
  /** The row below the pointer. */
  node: TreeNode<I>
  /** The pointer from the top of the row, from 0 to 1. */
  fraction: number
  isExpanded: (node: TreeNode<I>) => boolean
  /** The pointer from the inline start of the Tree, in px. */
  inline: number
  /** The inline start of the row of a Node, from the inline start of the Tree, in px. */
  rowStart: (node: TreeNode<I>) => number
}

/**
 * The Drop Target under the pointer. A row that `acceptsOn` splits into before, on and after,
 * with `ON_EDGE` of its height at each edge. Any other row splits in half. See DESIGN.md, "Moves".
 *
 * Below a last child, the pointer picks the level: the deepest of the Node and its ancestors
 * whose row starts at or before the pointer. Left of all of them, it is the outermost one.
 */
export function pointerTarget<I>(reading: PointerReading<I>): TreeDropTarget<I> {
  const { node, fraction } = reading
  const takesOn = acceptsOn(node)
  const edge = takesOn ? ON_EDGE : 0.5
  if (fraction < edge) return { node, position: 'before' }
  if (takesOn && fraction <= 1 - edge) return { node, position: 'on' }
  if (showsChildren(node, reading.isExpanded)) return { node: node.children![0]!, position: 'before' }

  let chosen = node
  for (let current: TreeNode<I> | null = node; current; current = current.parent) {
    chosen = current
    if (reading.inline >= reading.rowStart(current) || current.position !== current.setSize || !current.parent) break
  }
  return { node: chosen, position: 'after' }
}

/**
 * Applies a `move` to Items that hold their children in an array, in place: removes the Items of
 * the Moved Nodes from their arrays and inserts them in the array of the new parent at `index`.
 * Give `getChildren` when the children are not in `item.children`.
 *
 * `items` must be the array that the Tree receives, or a reactive proxy of it.
 */
export function moveTreeItems<I>(
  items: I[],
  move: TreeMoveEvent<I>,
  getChildren: (item: I) => I[] | null | undefined = item => (item as { children?: I[] | null }).children,
) {
  function listOf(node: TreeNode<I> | null) {
    if (!node) return items
    const list = getChildren(node.item)
    if (!Array.isArray(list)) throw new Error(`[moveTreeItems] The Item of the Node ${String(node.key)} has no children array.`)
    return list
  }

  // Before the first change: a read of `parent` after a change runs the build of a reactive `items` again.
  const sources = move.nodes.map(node => ({ item: node.item, list: listOf(node.parent) }))
  for (const { item, list } of sources) {
    const index = list.indexOf(item)
    if (index !== -1) list.splice(index, 1)
  }
  listOf(move.parent).splice(move.index, 0, ...move.nodes.map(node => node.item))
}
