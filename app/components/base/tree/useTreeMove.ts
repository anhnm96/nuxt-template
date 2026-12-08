import type { Ref } from 'vue'
import type { TreeRowLayout } from './rowLayout'
import type { TreeDropPosition, TreeDropTarget, TreeMoveEvent } from './treeMove'
import type { TreeNode, useTree } from './useTree'
import { upperFirst } from 'lodash-es'
import { closestElement, dragLeaveTarget, suspendScrollAnchoring } from '~/components/base/dnd/context'
import { readModifiers } from '~/utils/modifiers'
import { dropTargetSequence, isAtOrBelow, isPossibleTarget, levelAt, ON_EDGE, placementOf, pointerTarget, topmostNodes } from './treeMove'
import { isParent } from './useTree'

/** The text of the live region during a keyboard Move. Pass `$t()` output to translate. */
export interface TreeMoveMessages<I> {
  /** A keyboard Move starts. */
  start: (nodes: TreeNode<I>[]) => string
  /** A key chooses a new Drop Target. `level` is the level of the Moved Nodes after a drop there. */
  target: (target: TreeDropTarget<I>, level: number) => string
  drop: (nodes: TreeNode<I>[], target: TreeDropTarget<I>) => string
  /** Also after a drop that changes nothing. */
  cancel: () => string
  /** The drag image of a pointer Move of more than one Node. */
  dragImage: (nodes: TreeNode<I>[]) => string
}

function movedNodesText(nodes: TreeNode<unknown>[]) {
  return nodes.length === 1 ? nodes[0]!.label : `${nodes.length} items`
}

const positionText: Record<TreeDropPosition, string> = { before: 'before', after: 'after', on: 'into' }

export const defaultTreeMoveMessages: TreeMoveMessages<any> = {
  start: nodes => `Moving ${movedNodesText(nodes)}. Press the arrow keys to choose a place, Enter to drop, Escape to cancel.`,
  target: (target, level) => `${upperFirst(positionText[target.position])} ${target.node.label}, level ${level}.`,
  drop: (nodes, target) => `Moved ${movedNodesText(nodes)} ${positionText[target.position]} ${target.node.label}.`,
  cancel: () => 'Move cancelled.',
  dragImage: movedNodesText,
}

export interface UseTreeMoveOptions<I> {
  tree: ReturnType<typeof useTree<I>>
  /** `draggable` is set, and the Tree is not disabled. */
  enabled: () => boolean
  /** The Node can be one of the Moved Nodes. */
  canMove: (node: TreeNode<I>) => boolean
  canDrop: () => ((nodes: TreeNode<I>[], target: TreeDropTarget<I>) => boolean) | undefined
  messages: () => TreeMoveMessages<I>
  root: Readonly<Ref<HTMLElement | null>>
  /** Read at each use, because the `virtual` prop can change. */
  layout: () => TreeRowLayout<I>
  keyOfRow: (el: Element) => Key | undefined
  focusNode: (node: TreeNode<I>) => void
  onMove: (event: TreeMoveEvent<I>) => void
}

/** A Drop Target by Key, so that it survives a new build of `items`. */
interface DropTargetRef {
  key: Key
  position: TreeDropPosition
}

function isSameTarget<I>(ref: DropTargetRef | null | undefined, target: TreeDropTarget<I> | null | undefined) {
  return ref?.key === target?.node.key && ref?.position === target?.position
}

/** A hover on a collapsed Parent Node row for this long expands it. */
const HOVER_EXPAND_MS = 800

/**
 * A Move with the pointer or the keyboard. It keeps the Moved Nodes and the Drop Target as Keys,
 * so that they survive a new build of `items`, and it keeps no Node after a Move ends. It never
 * changes `items`. See ADR-0021.
 */
export function useTreeMove<I>(options: UseTreeMoveOptions<I>) {
  const { tree } = options

  const activeMove = shallowRef<{ keys: Key[], mode: 'pointer' | 'keyboard' } | null>(null)
  const target = shallowRef<DropTargetRef | null>(null)
  /** A primitive, so that a row whose Key it is not re-renders only when the Key changes. */
  const dropTargetKey = computed(() => target.value?.key)
  const announcement = ref('')

  const movedKeys = computed(() => new Set(activeMove.value?.keys))
  /** The Node whose row started a pointer Move. A virtual Tree keeps its row: see CONTEXT.md — Kept Row. */
  const dragSourceKey = shallowRef<Key | null>(null)

  function movedNodes() {
    return (activeMove.value?.keys ?? []).map(key => tree.nodeByKey.value.get(key)).filter(isNotNullish)
  }

  function resolvedTarget(): TreeDropTarget<I> | null {
    const node = target.value && tree.nodeByKey.value.get(target.value.key)
    return node ? { node, position: target.value!.position } : null
  }

  /** `canDrop` of the consumer allows `candidate`. Without `canDrop`, every Drop Target is allowed. */
  function consumerAllows(candidate: TreeDropTarget<I>) {
    return options.canDrop()?.(movedNodes(), candidate) ?? true
  }

  function isAllowed(candidate: TreeDropTarget<I>) {
    return isPossibleTarget(candidate, movedKeys.value) && consumerAllows(candidate)
  }

  /** The row is a drag source, and `Ctrl+X` on it starts a Move. */
  function canDrag(node: TreeNode<I>) {
    return options.enabled() && options.canMove(node)
  }

  /**
   * The Moved Nodes when the user moves `node`: the Selected Nodes that can move when `node` is
   * selected, else `node`. See CONTEXT.md — Moved Nodes.
   */
  function nodesToMove(node: TreeNode<I>) {
    if (!canDrag(node)) return []
    if (!tree.isSelected(node)) return [node]
    return topmostNodes(tree.nodeByKey.value.values(), other => tree.isSelected(other) && options.canMove(other))
  }

  /** Starts a Move of the Moved Nodes of `node`. Returns `false` when `node` cannot move. */
  function begin(node: TreeNode<I>, mode: 'pointer' | 'keyboard') {
    const nodes = nodesToMove(node)
    if (!nodes.length) return false
    activeMove.value = { keys: nodes.map(moved => moved.key), mode }
    return true
  }

  // ------------------------------------------------------------------ move

  let releaseAnchoring: (() => void) | undefined
  /** The element that `useDragAutoScroll` scrolls. A pointer Move sets it. */
  const scroller = shallowRef<HTMLElement | null>(null)
  // The Tree renders no drop placeholder, so no room at the end is reserved for one.
  useDragAutoScroll(scroller, { reserve: () => 0 })

  /**
   * The result of `isAllowed` for the last Drop Target under the pointer. `dragover` repeats
   * while the pointer rests, and `canDrop` is a consumer function.
   */
  let lastVerdict: (DropTargetRef & { allowed: boolean }) | null = null
  /**
   * The Key that a keyboard step starts from when the Drop Target is not in the list of Drop
   * Targets: the Focused Node at the start, then the Node of a Drop Target that left the list.
   */
  let stepAnchor: Key | undefined

  let hoverKey: Key | undefined
  let hoverTimer: ReturnType<typeof setTimeout> | undefined

  function clearHover() {
    clearTimeout(hoverTimer)
    hoverKey = undefined
  }

  function end() {
    activeMove.value = null
    target.value = null
    lastVerdict = null
    stepAnchor = undefined
    clearHover()
    releaseAnchoring?.()
    releaseAnchoring = undefined
    scroller.value = null
  }

  function cancel() {
    if (activeMove.value?.mode === 'keyboard') announcement.value = options.messages().cancel()
    end()
  }

  function setTarget(next: TreeDropTarget<I> | null) {
    if (isSameTarget(target.value, next)) return
    target.value = next && { key: next.node.key, position: next.position }
  }

  /** Emits `move` for the Drop Target, and ends the Move. */
  function commit() {
    const nodes = movedNodes()
    const dropTarget = resolvedTarget()
    const isKeyboard = activeMove.value?.mode === 'keyboard'
    // `canDrop` can read state that changed after the user chose the Drop Target.
    const placement = dropTarget && isAllowed(dropTarget) && placementOf(nodes, dropTarget, tree.roots.value)
    end()
    if (!dropTarget || !placement) {
      if (isKeyboard) announcement.value = options.messages().cancel()
      return
    }
    options.onMove({ nodes, target: dropTarget, ...placement })
    if (dropTarget.position === 'on') tree.setExpanded([dropTarget.node], true)
    if (isKeyboard) announcement.value = options.messages().drop(nodes, dropTarget)
    // The consumer changes `items` in the handler, and the rows render at the next tick.
    const key = nodes[0]!.key
    nextTick(() => {
      const moved = tree.nodeByKey.value.get(key)
      if (moved) options.focusNode(moved)
    })
  }

  // A new build of `items` can remove a Moved Node, and the Move then has no meaning. It can also
  // remove the Node of the Drop Target, and the user then chooses a new one. Only a Move reads
  // `nodeByKey` here, so that a Tree without one does not build the map.
  watch(() => activeMove.value && tree.nodeByKey.value, (nodes, previous) => {
    // The start or the end of a Move is no new build.
    if (!nodes || !previous) return
    lastVerdict = null
    // The answer of `canDrop` can change with the new build, so the next `dragover` asks again.
    clearHover()
    if (activeMove.value!.keys.some(key => !nodes.has(key))) cancel()
    else if (target.value && !nodes.has(target.value.key)) target.value = null
  })

  // During a keyboard Move, a collapse or a new build can take the Drop Target out of the list
  // that the arrow keys step through. Its row would still show it, and Enter would drop there.
  watch(() => activeMove.value?.mode === 'keyboard' && tree.visibleNodes.value, (visible) => {
    if (!visible || !target.value) return
    const list = dropTargetSequence(visible, tree.isExpanded)
    if (list.some(candidate => isSameTarget(target.value, candidate))) return
    stepAnchor = target.value.key
    target.value = null
  })

  // A running Move cannot end after the Tree stops it: a search starts, or `draggable` or
  // `disabled` changes.
  watch(() => !!activeMove.value && !options.enabled(), (stopped) => {
    if (stopped) cancel()
  })

  onScopeDispose(end)

  // ----------------------------------------------------------------- pointer

  /** `true` in a right-to-left Tree. A pointer Move reads it at its start. */
  let isRtl = false

  function nodeOfEventTarget(eventTarget: EventTarget | null) {
    const el = closestElement(eventTarget as Node | null, '[role="treeitem"]')
    const key = el ? options.keyOfRow(el) : undefined
    return key === undefined ? undefined : tree.nodeByKey.value.get(key)
  }

  function onDragstart(event: DragEvent) {
    const node = nodeOfEventTarget(event.target)
    if (!node) return
    if (!begin(node, 'pointer')) {
      event.preventDefault()
      return
    }
    const nodes = movedNodes()
    const root = options.root.value!
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move'
      // Firefox starts no drag without data.
      event.dataTransfer.setData('text/plain', nodes.map(moved => moved.label).join('\n'))
      if (nodes.length > 1) setChipImage(event.dataTransfer, nodes)
    }
    dragSourceKey.value = node.key
    isRtl = getComputedStyle(root).direction === 'rtl'
    releaseAnchoring = suspendScrollAnchoring(root)
    scroller.value = options.layout().scroller()
  }

  /**
   * The browser takes the image one time, at `dragstart`, from an element in the document. The
   * chip is out of view, and it leaves the document at the next frame.
   */
  function setChipImage(dataTransfer: DataTransfer, nodes: TreeNode<I>[]) {
    const chip = document.createElement('div')
    chip.className = 'tree-drag-chip'
    chip.textContent = options.messages().dragImage(nodes)
    document.body.append(chip)
    dataTransfer.setDragImage(chip, -12, -12)
    requestAnimationFrame(() => chip.remove())
  }

  function onDragover(event: DragEvent) {
    if (activeMove.value?.mode !== 'pointer') return
    const layout = options.layout()
    const rootRect = options.root.value!.getBoundingClientRect()
    /** The distance of `x` from the inline start of the Tree. */
    const fromStart = (x: number) => isRtl ? rootRect.right - x : x - rootRect.left
    // Between rows, in the padding of a group, the event target is no row.
    const node = nodeOfEventTarget(event.target) ?? layout.nodeAtY(event.clientY)
    let next: TreeDropTarget<I> | null = null

    if (node) {
      const rect = layout.rowRect(node)!
      const fraction = (event.clientY - rect.top) / rect.height
      next = pointerTarget({
        node,
        fraction,
        isExpanded: tree.isExpanded,
        inline: fromStart(event.clientX),
        rowStart: (other) => {
          const otherRect = layout.rowRect(other)
          return otherRect ? fromStart(isRtl ? otherRect.right : otherRect.left) : 0
        },
      })
      hoverExpand(node, fraction)
    } else {
      // Below the last row: after the last root Node.
      const last = tree.roots.value.at(-1)
      if (last) next = { node: last, position: 'after' }
      clearHover()
    }

    if (next && cachedIsAllowed(next)) {
      // The browser sends `drop` only to a target that cancels `dragover`.
      event.preventDefault()
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
      setTarget(next)
    } else {
      setTarget(null)
    }
  }

  function cachedIsAllowed(next: TreeDropTarget<I>) {
    if (!lastVerdict || !isSameTarget(lastVerdict, next)) {
      lastVerdict = { key: next.node.key, position: next.position, allowed: isAllowed(next) }
    }
    return lastVerdict.allowed
  }

  /**
   * The middle of a collapsed Parent Node row expands it after a hover, when `canDrop` allows
   * the Moved Nodes "on" it. See DESIGN.md, "Moves".
   */
  function hoverExpand(node: TreeNode<I>, fraction: number) {
    const expands = isParent(node) && !tree.isExpanded(node) && fraction >= ON_EDGE && fraction <= 1 - ON_EDGE
      && !isAtOrBelow(node, movedKeys.value)
    if (!expands) {
      clearHover()
      return
    }
    if (hoverKey === node.key) return
    clearHover()
    // Set also for a refused Node, so that `canDrop` runs one time for each hover.
    hoverKey = node.key
    if (!consumerAllows({ node, position: 'on' })) return
    hoverTimer = setTimeout(() => {
      if (activeMove.value) tree.setExpanded([node], true)
    }, HOVER_EXPAND_MS)
  }

  function onDragleave(event: DragEvent) {
    if (activeMove.value?.mode !== 'pointer') return
    if (isNodeInside(options.root.value, dragLeaveTarget(event))) return
    setTarget(null)
    clearHover()
  }

  function onDrop(event: DragEvent) {
    if (activeMove.value?.mode !== 'pointer') return
    event.preventDefault()
    commit()
  }

  /** After a drop outside the Tree, or a cancel with Escape. */
  function onDragend() {
    // Kept until here and not cleared by a drop, because the browser sends `dragend` to the source.
    dragSourceKey.value = null
    if (activeMove.value?.mode === 'pointer') end()
  }

  // ---------------------------------------------------------------- keyboard

  function chooseTarget(next: TreeDropTarget<I>) {
    setTarget(next)
    announcement.value = options.messages().target(next, levelAt(next))
    options.layout().scrollToNode(next.node)
  }

  /**
   * The first Drop Target of `list` from `from`, in `direction`, that is allowed and changes the
   * place of the Moved Nodes. The search stops at the first match, because `isAllowed` calls
   * `canDrop`.
   */
  function nextChangingTarget(list: TreeDropTarget<I>[], from: number, direction: 1 | -1) {
    const nodes = movedNodes()
    for (let i = from; i >= 0 && i < list.length; i += direction) {
      const candidate = list[i]!
      if (isAllowed(candidate) && placementOf(nodes, candidate, tree.roots.value)) return candidate
    }
    return undefined
  }

  /**
   * Starts a keyboard Move from `focused`. There is no Drop Target yet: the Nodes are at their
   * own place, and Enter changes nothing.
   */
  function startKeyboard(focused: TreeNode<I>) {
    if (!begin(focused, 'keyboard')) return
    stepAnchor = focused.key
    announcement.value = options.messages().start(movedNodes())
  }

  /**
   * The Visible Node that a step starts from when there is no Drop Target in the list: the step
   * anchor, else a Moved Node, or the nearest of their ancestors that is a Visible Node.
   */
  function stepStart() {
    for (const key of [stepAnchor, ...activeMove.value!.keys]) {
      const node = key === undefined ? undefined : tree.nodeByKey.value.get(key)
      if (node) return tree.nearestVisible(node)
    }
    return undefined
  }

  /** The next Drop Target from the current one, or from the place of `stepStart`. */
  function step(direction: 1 | -1) {
    const list = dropTargetSequence(tree.visibleNodes.value, tree.isExpanded)
    let index = list.findIndex(candidate => isSameTarget(target.value, candidate))
    if (index === -1) {
      const start = stepStart()
      index = start ? list.findIndex(candidate => candidate.node.key === start.key) : -1
      // Without a start in the list, the step begins at the end that it moves away from.
      if (index === -1) index = direction === 1 ? -1 : list.length
      else if (direction === 1) index -= 1
    }
    const next = nextChangingTarget(list, index + direction, direction)
    if (next) chooseTarget(next)
  }

  /**
   * ArrowRight and ArrowLeft on an "on" target. A collapse never hides a Moved Node. See
   * DESIGN.md, "Moves".
   */
  function toggleOnTarget(expand: boolean) {
    const dropTarget = resolvedTarget()
    if (dropTarget?.position !== 'on') return
    const below = new Set([dropTarget.node.key])
    if (!expand && movedNodes().some(node => isAtOrBelow(node, below))) return
    tree.setExpanded([dropTarget.node], expand)
    announcement.value = options.messages().target(dropTarget, levelAt(dropTarget))
  }

  /**
   * Returns `true` when the key belongs to the Move, so that the Tree does nothing else with it.
   * During a keyboard Move, every key except Tab belongs to it. `logicalKey` is `event.key` with
   * ArrowRight and ArrowLeft swapped in a right-to-left Tree.
   */
  function onKeydown(event: KeyboardEvent, focused: TreeNode<I> | null | undefined, logicalKey: string): boolean {
    const mods = readModifiers(event)
    const key = logicalKey.toLowerCase()
    if (!activeMove.value) {
      if (!focused || !mods?.primary || mods.shift || key !== 'x') return false
      startKeyboard(focused)
      if (!activeMove.value) return false
      event.preventDefault()
      return true
    }
    if (activeMove.value.mode !== 'keyboard') return false

    switch (key) {
      case 'tab':
        cancel()
        return false
      case 'escape':
        cancel()
        break
      case 'enter':
        commit()
        break
      case 'v':
        if (mods?.primary) commit()
        break
      case 'arrowdown':
        step(1)
        break
      case 'arrowup':
        step(-1)
        break
      case 'arrowright':
      case 'arrowleft':
        toggleOnTarget(key === 'arrowright')
        break
    }
    event.preventDefault()
    return true
  }

  function onFocusLeave() {
    if (activeMove.value?.mode === 'keyboard') cancel()
  }

  // ------------------------------------------------------------------- rows

  function isMoving(node: TreeNode<I>) {
    return movedKeys.value.has(node.key)
  }

  /** The Node is a Moved Node or below one. */
  function isInsideMove(node: TreeNode<I>) {
    return movedKeys.value.size > 0 && isAtOrBelow(node, movedKeys.value)
  }

  function dropPositionOf(node: TreeNode<I>): TreeDropPosition | null {
    return dropTargetKey.value === node.key ? target.value!.position : null
  }

  return {
    announcement,
    dropTarget: readonly(target),
    dragSourceKey: readonly(dragSourceKey),
    canDrag,
    isMoving,
    isInsideMove,
    dropPositionOf,
    onDragstart,
    onDragover,
    onDragleave,
    onDrop,
    onDragend,
    onKeydown,
    onFocusLeave,
  }
}
