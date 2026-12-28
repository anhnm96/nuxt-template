import type { Ref } from 'vue'
import type { TreeNode, useTree } from './useTree'
import type { useTreeFocus } from './useTreeFocus'
import type { useTreeSelection } from './useTreeSelection'
import type { GestureModifiers } from '~/utils/modifiers'
import { readModifiers } from '~/utils/modifiers'
import { isParent } from './useTree'

export interface UseTreeKeyboardOptions<I> {
  tree: ReturnType<typeof useTree<I>>
  focus: Pick<ReturnType<typeof useTreeFocus<I>>, 'focused' | 'focusNode' | 'keyOfRow'>
  selection: ReturnType<typeof useTreeSelection<I>>
  root: Readonly<Ref<HTMLElement | null>>
  disabled: () => boolean
  /** Returns `true` when the key belongs to a Move. See `onKeydown` of `useTreeMove`. */
  onMoveKeydown: (event: KeyboardEvent, focused: TreeNode<I> | null | undefined, logicalKey: string) => boolean
  /** `Enter` on `node`. Returns `false` when the consumer canceled the default. */
  onEnter: (node: TreeNode<I>, mods: GestureModifiers, event: KeyboardEvent) => boolean
}

/** The controls that use the arrow keys, Home and End themselves. */
const KEYBOARD_CONTROL = [
  'input:not([type="checkbox"], [type="button"], [type="submit"], [type="reset"], [type="image"], [type="file"], [type="color"])',
  'textarea',
  'select',
  '[contenteditable]:not([contenteditable="false"])',
].join()

/**
 * What the modifiers mean for `key`. `null` when the key with these modifiers is not a Tree
 * key, so that the browser keeps it. Ctrl alone with Home or End is not a Tree key, and
 * Ctrl+Shift+Home and End make a Range. Shift with `*` is allowed, because many layouts type
 * `*` with it. Shift extends a Range only with the arrow keys, Home, End, Enter and Space;
 * with a letter it is Typeahead.
 *
 * The keys of a Move do not come here: `onMoveKeydown` takes `Ctrl+X`, and every key during a
 * keyboard Move, first. See README, "Keyboard".
 */
function keyModifiers(key: string, mods: GestureModifiers): GestureModifiers | null {
  switch (key) {
    case 'ArrowLeft':
    case 'ArrowRight':
      return mods.primary || mods.shift ? null : mods
    case 'Home':
    case 'End':
      return mods.primary && !mods.shift ? null : mods
    case '*':
      return mods.primary ? null : mods
    case 'ArrowDown':
    case 'ArrowUp':
    case 'Enter':
    case ' ':
      return mods
    default:
      return { ...mods, shift: false }
  }
}

/**
 * The keys of a Tree: which of them belong to a control in a row, and what each of the others does.
 * Terms in Title Case are defined in CONTEXT.md, section Tree. See DESIGN.md, "Who owns a key".
 */
export function useTreeKeyboard<I>(options: UseTreeKeyboardOptions<I>) {
  const { tree, selection, root } = options
  const { focused, focusNode, keyOfRow } = options.focus

  /** A disabled Node stays focusable, so no entry is disabled here. */
  const navEntries = computed(() => tree.visibleNodes.value.map(node => ({ disabled: false, label: node.label })))

  const nav = useListNavigation({
    entries: () => navEntries.value,
    index: () => (focused.value && tree.visibleIndex.value.get(focused.value.key)) ?? -1,
    onMove: index => focusNode(tree.visibleNodes.value[index]!),
    // ⌘+arrow is the primary modifier on an Apple platform: it moves the focus without selecting.
    platformKeys: false,
  })

  /** A keyboard focus move. The selection follows it as `selectionBehavior` and the modifiers say. */
  function moveFocus(from: TreeNode<I>, to: TreeNode<I>, mods: GestureModifiers) {
    focusNode(to)
    selection.followFocus(from, to, mods)
  }

  /**
   * `event.key`, with ArrowRight and ArrowLeft swapped in a right-to-left Tree. ArrowRight then
   * names the key that points to the end of the line, which is where the indentation goes.
   */
  function logicalKey(event: KeyboardEvent) {
    const key = event.key
    if ((key !== 'ArrowRight' && key !== 'ArrowLeft') || !root.value) return key
    if (getComputedStyle(root.value).direction !== 'rtl') return key
    return key === 'ArrowRight' ? 'ArrowLeft' : 'ArrowRight'
  }

  /**
   * The key belongs to a control in a row, such as a button or a rename field, and not to the Tree.
   * A button keeps Enter, Space and the characters. A field keeps every key. See README, "Controls in
   * a row".
   */
  function isKeyOfControl(event: KeyboardEvent) {
    const target = event.target as HTMLElement
    if (target === root.value || keyOfRow(target) !== undefined) return false
    return target.matches(KEYBOARD_CONTROL) || !/^(?:Arrow|Home$|End$)/.test(event.key)
  }

  /**
   * An ArrowRight on an Expanded Node whose children still load. When they arrive, focus steps to
   * the first child, as a second ArrowRight would. Any other focus move, a collapse or a load with
   * no children cancels it, so that the step never takes focus from where the user went.
   */
  const pendingStep = shallowRef<{ key: Key, mods: GestureModifiers } | null>(null)

  // The getter returns `undefined` while the step waits, `null` to cancel it, or the move. After
  // the render, so that the row of the child exists.
  watch((): { from: TreeNode<I>, to: TreeNode<I> | undefined, mods: GestureModifiers } | null | undefined => {
    const step = pendingStep.value
    if (!step) return undefined
    const node = focused.value
    if (node?.key !== step.key || !tree.isExpanded(node)) return null
    // A consumer that replaces `items` in a parent can settle the promise before the new
    // children reach the Tree. The Node is then still unloaded, so the step waits.
    if (node.unloaded) return undefined
    return { from: node, to: tree.searchedChildren(node)[0], mods: step.mods }
  }, (move) => {
    if (move === undefined) return
    pendingStep.value = null
    if (move?.to) moveFocus(move.from, move.to, move.mods)
  }, { flush: 'post' })

  function onKeydown(event: KeyboardEvent) {
    // A control in a row or the consumer already used the key.
    if (event.defaultPrevented || isKeyOfControl(event)) return
    if (options.disabled() || event.altKey) return
    const key = logicalKey(event)
    if (options.onMoveKeydown(event, focused.value, key)) return
    const eventMods = readModifiers(event)
    const mods = eventMods && keyModifiers(key, eventMods)
    const node = focused.value
    if (!mods || !node) return

    // Inside a Typeahead buffer, Space is part of the typed text and does not select. Shift is
    // cleared as `keyModifiers` clears it for a letter: a Typeahead move never extends a Range.
    if (key === ' ' && nav.isTyping() && navigate(event, node, { ...mods, shift: false })) return

    switch (key) {
      case 'ArrowRight': {
        if (!isParent(node)) break
        // During a search, the first child can be hidden.
        const first = tree.searchedChildren(node)[0]
        if (!tree.isExpanded(node)) tree.setExpanded([node], true)
        else if (first) moveFocus(node, first, mods)
        else if (node.unloaded) pendingStep.value = { key: node.key, mods }
        break
      }
      case 'ArrowLeft':
        if (tree.isExpanded(node)) tree.setExpanded([node], false)
        else if (node.parent) moveFocus(node, node.parent, mods)
        break
      case 'Enter':
      case ' ':
        // A held key is one press, or each repeat would toggle the Node again.
        if (event.repeat) break
        if (key === 'Enter' && !options.onEnter(node, mods, event)) return
        // A Node that cannot be selected toggles instead. See DESIGN.md, "Enter and Space
        // toggle a Node that cannot be selected". `toggle` does nothing on a Leaf Node.
        if (!selection.press(node, mods, node)) tree.toggle(node)
        break
      case '*':
        tree.expandSiblings(node)
        break
      case 'PageUp':
      case 'PageDown':
        // APG defines no page keys for a tree, so the browser keeps them to scroll the page.
        return
      default:
        navigate(event, node, mods)
        return
    }
    event.preventDefault()
  }

  /** The arrows, the page keys and Typeahead. Returns whether `useListNavigation` took the key. */
  function navigate(event: KeyboardEvent, from: TreeNode<I>, mods: GestureModifiers): boolean {
    if (!nav.handleKeydown(event)) return false
    // `onMove` sets the Focused Node synchronously.
    if (focused.value) selection.followFocus(from, focused.value, mods)
    return true
  }

  return { onKeydown }
}
