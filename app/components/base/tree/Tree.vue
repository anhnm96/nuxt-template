<script lang="ts">
import type { TreeSlots } from './context'
import type { TreeDropTarget, TreeMoveEvent } from './treeMove'
import type { TreeAccessors, TreeNode } from './useTree'
import type { TreeLoadChildren } from './useTreeLoading'
import type { TreeMoveMessages } from './useTreeMessages'
import type { TreeSelectionBehavior } from './useTreeSelection'
import type { TreeVirtualProp } from './useVirtualTreeRows'
import type { OptionAccessor, OptionValueOf } from '~/composables/useOptionList'
import type { GestureModifiers } from '~/utils/modifiers'
import { camelize } from 'vue'
import { readAccessor } from '~/composables/useOptionList'
import { readModifiers } from '~/utils/modifiers'
import { provideTreeContext } from './context'
import { documentRowLayout } from './rowLayout'
import TreeRow from './TreeRow.vue'
import { isParent, useTree } from './useTree'
import { useTreeLoading } from './useTreeLoading'
import { useTreeMessages } from './useTreeMessages'
import { useTreeMove } from './useTreeMove'
import { useTreeSelection } from './useTreeSelection'
import { toRowHeight, useVirtualTreeRows } from './useVirtualTreeRows'

export type { TreeSlotProps } from './context'
export type { TreeDropPosition, TreeDropTarget, TreeMoveEvent } from './treeMove'
export { moveTreeItems, parentOf } from './treeMove'
export type { TreeLoadChildren, TreeLoadContext } from './useTreeLoading'
export type { TreeMoveMessages } from './useTreeMessages'
export type { TreeSelectionBehavior } from './useTreeSelection'
export type { TreeVirtualProp } from './useVirtualTreeRows'

/** The payload of `row-click` and `expander-click`. Call `event.preventDefault()` to cancel the default. */
export interface TreeClickPayload<I> {
  node: TreeNode<I>
  event: MouseEvent
}

export type TreeModel<I, VK, M extends boolean>
  = M extends true ? OptionValueOf<I, VK>[] : MaybeNull<OptionValueOf<I, VK>>
</script>

<script setup lang="ts" generic="I extends Record<string, any>, VK extends keyof I | ((item: I) => any) | undefined = undefined, M extends boolean = false">
export interface TreeProps<
  I extends Record<string, any>,
  VK extends keyof I | ((item: I) => any) | undefined = undefined,
  M extends boolean = false,
> {
  /** The root Items. */
  items?: I[]
  /**
   * Reads the children of an Item. An array, even an empty one, makes a Parent Node.
   * @defaultValue 'children'
   */
  itemChildren?: OptionAccessor<I, I[] | null | undefined>
  /**
   * Rendered, and matched against by Typeahead.
   * @defaultValue 'label'
   */
  itemLabel?: OptionAccessor<I, string>
  /** What `v-model` holds. Omit it to hold the whole Item; `itemKey` is then required. */
  itemValue?: VK
  /** Identity. Defaults to `itemValue`. Keys must be unique in the whole Tree. */
  itemKey?: OptionAccessor<I, Key>
  /** A disabled Node stays focusable and expandable. It cannot be selected. */
  itemDisabled?: OptionAccessor<I, boolean>
  /**
   * The Item has children that are not loaded yet. Read only when `itemChildren` gives no
   * array. `true` makes an Unloaded Parent Node, which `loadChildren` loads when it expands.
   */
  itemHasChildren?: OptionAccessor<I, boolean>
  /**
   * Loads the children of an Unloaded Parent Node. See ADR-0020.
   *
   * - The function must write the children into the Item in `items`.
   * - When the Node has no children, the function must write `[]`.
   * - The Tree calls the function when the Node becomes Expanded. A click, a key,
   *   `toggleExpanded` and `v-model:expanded` all expand a Node.
   * - The Tree shows that the Node loads until the promise settles.
   * - When the promise rejects, the Tree collapses the Node and sets `loadFailed` on it. The
   *   next expansion calls the function again.
   * - `signal` aborts when the Tree unmounts or the Node leaves `items`. A collapse does not
   *   abort it.
   */
  loadChildren?: TreeLoadChildren<I>
  /**
   * Several Nodes can be selected, and `modelValue` becomes an array.
   *
   * `M & boolean`, never a bare `M`: a bare type parameter compiles to `type: null`, and Vue
   * then does not cast `<Tree multiple>` to `true`. See ADR-0003.
   */
  multiple?: M & boolean
  /**
   * Parent Nodes can be selected. Set it to `false` for a picker of Leaf Nodes only; Enter,
   * Space and a click then only expand or collapse a Parent Node.
   * @defaultValue true
   */
  selectParents?: boolean
  /**
   * How a plain click changes the selection. See CONTEXT.md — Selection Behavior.
   * - `toggle`: a click adds or removes one Node. The arrow keys move focus only.
   * - `replace`: a click selects only that Node, and the selection follows focus.
   * @defaultValue 'toggle'
   */
  selectionBehavior?: TreeSelectionBehavior
  /**
   * A plain click on a Parent Node row also expands or collapses it. A click with Ctrl or
   * Shift, or on the checkbox, never does. A click on a Node that cannot be selected always does.
   * @defaultValue true
   */
  expandOnClick?: boolean
  /**
   * Shows a checkbox on each row that has a selection state. The checkbox is a view of the
   * selection; see ADR-0018. Requires `multiple`, `selectionBehavior: 'toggle'` and `v-model`.
   */
  checkboxes?: boolean
  /**
   * A selection change on a Parent Node also applies to the Nodes below it, and a Parent Node
   * shows the state of the Nodes below it. Rows then use `aria-checked`, with `mixed` on a
   * Partly Selected Node. See CONTEXT.md — Cascade, and ADR-0019. Requires `multiple`,
   * `selectionBehavior: 'toggle'` and `v-model`.
   */
  cascade?: boolean
  /**
   * The user can move Nodes with the pointer and the keyboard. The Tree emits `move` and never
   * changes `items`. See CONTEXT.md — Move, and ADR-0021.
   */
  draggable?: boolean
  /**
   * The Node can be one of the Moved Nodes. The Tree reads it only with `draggable`.
   * `itemDisabled` has no effect on a Move.
   * @defaultValue true
   */
  itemDraggable?: OptionAccessor<I, boolean>
  /**
   * Return `false` to refuse a Drop Target for the Moved Nodes. The Tree already refuses a Drop
   * Target on a Moved Node or below one, and "on" a Leaf Node or an Unloaded Parent Node.
   *
   * - The Tree calls the function many times. It calls it for each Drop Target under the pointer,
   *   for each Drop Target that an arrow key passes, at the drop, and before a hover expansion.
   * - The function must be fast.
   */
  canDrop?: (nodes: TreeNode<I>[], target: TreeDropTarget<I>) => boolean
  /**
   * Replaces the live-region texts of a keyboard Move, and the drag image of several Nodes. The
   * defaults are in the language of the app.
   */
  moveMessages?: Partial<TreeMoveMessages<I>>
  /**
   * Renders only the rows in view, for a Tree with many Visible Nodes. See CONTEXT.md — Virtual
   * List, and README, "Virtual mode".
   *
   * - Every row has the same height: `rowHeight` in pixels, 28 by default.
   * - `overscan` rows render outside the view on each side, 4 by default.
   * - The Tree scrolls. Give it a height, for example with a class.
   * - The rows have no expand animation, and long Labels truncate.
   */
  virtual?: TreeVirtualProp
  /**
   * Shows only the Matching Nodes and their ancestors. Render the search field outside the Tree.
   * See CONTEXT.md — Search Query, and README, "Search".
   *
   * - The Tree searches only the loaded Nodes. For a server search, change `items`.
   * - During a search, no Move starts. The `expanded` model does not change, except that a load
   *   that fails collapses its Node there too.
   */
  searchQuery?: string
  /**
   * Matches an Item against the trimmed Search Query. By default, the Label contains the Search
   * Query, ignoring case, accents and the kana script.
   */
  filterFn?: (item: I, query: string) => boolean
  /** Removes the Tree from the tab order and ignores every interaction. */
  disabled?: boolean
}

defineOptions({ inheritAttrs: false })

const props = withDefaults(defineProps<TreeProps<I, VK, M>>(), {
  items: () => [],
  selectParents: true,
  selectionBehavior: 'toggle',
  expandOnClick: true,
})

const emit = defineEmits<{
  /** Before the default. `event.preventDefault()` cancels the selection and the expansion. */
  rowClick: [payload: TreeClickPayload<I>]
  /** Before the default. `event.preventDefault()` cancels the expansion. */
  expanderClick: [payload: TreeClickPayload<I>]
  /**
   * A drop that changes the place of the Moved Nodes. Change `items` in the handler, for example
   * with `moveTreeItems`. See ADR-0021.
   */
  move: [event: TreeMoveEvent<I>]
}>()

const slots = defineSlots<TreeSlots<I>>()

/** No default: the two modes need different empty values. See `Select.vue`. */
const boundModelValue = defineModel<TreeModel<I, VK, M>>()
/** The Keys of the Expanded Parent Nodes. Unbound, the Tree keeps its own and starts collapsed. */
const boundExpanded = defineModel<Key[]>('expanded', { default: () => [] })

// One handler can call two slot actions, and two loads can fail in one tick.
const modelValue = useSameTickModel(boundModelValue)
const expanded = useSameTickModel(boundExpanded)

/**
 * A Tree with no model has no Selected Node and is only navigable. `defineModel` keeps a
 * local value when nothing is bound, so the binding itself must be checked. The check reads
 * the vnode one time: a template does not add or remove a `v-model` at runtime.
 */
const vnodeProps = getCurrentInstance()?.vnode.props ?? {}
const hasModel = Object.keys(vnodeProps)
  .some(name => camelize(name) === 'modelValue' || name === 'onUpdate:modelValue')

const isMultiple = computed(() => !!props.multiple)

/** Only the read side: `useTreeSelection` writes the model. */
const { selectedValues } = useOptionSelection(modelValue, () => isMultiple.value)

/**
 * The requirements of `checkboxes` and of `cascade`: a click must add or remove one Node. See
 * ADR-0018 and ADR-0019.
 */
const meetsCheckRequirements = computed(() => hasModel && isMultiple.value && props.selectionBehavior === 'toggle')
const isCascade = computed(() => !!props.cascade && meetsCheckRequirements.value)

const tree = useTree<I>({
  items: () => props.items,
  // `props` is reactive, so an accessor that changes at runtime stays reactive. The cast
  // covers `itemValue`, which is a type parameter here.
  accessors: () => props as TreeAccessors<I>,
  expanded,
  selectedValues,
  hasModel,
  selectParents: () => props.selectParents,
  cascade: isCascade,
  searchQuery: () => props.searchQuery,
  filterFn: () => props.filterFn,
})

// ---------------------------------------------------------------------- selection

const selection = useTreeSelection<I>({
  tree,
  multiple: isMultiple,
  behavior: () => props.selectionBehavior,
  selectedValues,
  write: (value) => {
    modelValue.value = value as TreeModel<I, VK, M>
  },
})

function isNodeDisabled(node: TreeNode<I>) {
  return props.disabled || node.disabled
}

const messages = useTreeMessages<I>()
const status = useAnnouncement()

const loading = useTreeLoading<I>({
  tree,
  loadChildren: () => props.loadChildren,
  messages: messages.load,
  status,
})

/** The checkbox shows only where it agrees with a click. See ADR-0018. */
const showCheckboxes = computed(() => !!props.checkboxes && meetsCheckRequirements.value)

if (import.meta.dev) {
  const requirement = '`multiple`, `selectionBehavior: \'toggle\'` and `v-model`'
  watch(() => !!props.checkboxes && !showCheckboxes.value, (ignored) => {
    if (ignored) console.warn(`[Tree] \`checkboxes\` requires ${requirement}. The Tree shows no checkbox.`)
  }, { immediate: true })
  watch(() => !!props.cascade && !isCascade.value, (ignored) => {
    if (ignored) console.warn(`[Tree] \`cascade\` requires ${requirement}. The Tree does not cascade.`)
  }, { immediate: true })
}

// -------------------------------------------------------------------------- focus

const rootRef = useTemplateRef<HTMLElement>('root')
/** `undefined` in a Tree that is not virtual. */
const rowHeight = computed(() => toRowHeight(props.virtual))
const isVirtual = computed(() => rowHeight.value !== undefined)
const rows = new Map<Key, HTMLElement>()
/** A drag event gives an element, and a Move needs its Node. */
const keyByRow = new WeakMap<Element, Key>()

/** The Key of a Node that `focusNode` focuses when its row mounts. Only a virtual Tree sets it. */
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

/**
 * The Node whose row had DOM focus last, while focus is in the Tree; `null` while focus is outside.
 * A control in the row counts as the row.
 * It is the Node object and not its Key, so that its ancestors are still known after the Node
 * leaves the Visible Nodes or its Item leaves `items`. Read `focused` instead: this can be hidden.
 */
const focusedNode = shallowRef<TreeNode<I> | null>(null)
/**
 * The Key of the row that holds DOM focus. It differs from the Focused Node only while focus moves
 * to a row that is not rendered yet; a virtual Tree keeps both rows until the move ends.
 */
const focusHolderKey = shallowRef<Key | null>(null)

/**
 * `focusedNode` resolved to a Visible Node of the current build: itself, or its nearest ancestor
 * that is a Visible Node.
 */
const focused = computed(() => focusedNode.value && tree.nearestVisible(focusedNode.value))

/** The Node of the one row with `tabindex="0"`. See README, "Accessibility". */
const tabStopNode = computed<TreeNode<I> | undefined>(() => {
  if (props.disabled) return undefined
  if (focused.value) return focused.value
  const selected = tree.firstSelected.value
  // A search can hide the Selected Node and all its ancestors.
  return (selected && tree.nearestVisible(selected)) ?? tree.visibleNodes.value[0]
})
const tabStopKey = computed(() => tabStopNode.value?.key)

function focusNode(node: TreeNode<I>) {
  focusedNode.value = node
  // Not the layout of a Move: in a nested Tree `focus()` scrolls the row, and this does nothing.
  virtualRows.layout.scrollToNode(node)
  // A virtual Tree renders the row of the Focused Node later, and the row takes focus when it
  // mounts. See DESIGN.md, "Virtual mode".
  const row = rows.get(node.key)
  pendingFocusKey = !row && isVirtual.value ? node.key : null
  row?.focus()
}

function onFocusout(event: FocusEvent) {
  if (isNodeInside(rootRef.value, event.relatedTarget)) return
  if (event.relatedTarget) leave()
  // Chrome sends `focusout` without `relatedTarget` when it removes the focused row, during a
  // render. The watch below moves focus back into the Tree after that render, before this check.
  // In a virtual Tree the target row can mount later, and `pendingFocusKey` then waits for it.
  else nextTick(() => {
    if (pendingFocusKey === null && !isNodeInside(rootRef.value, document.activeElement)) leave()
  })
}

function leave() {
  move.onFocusLeave()
  // Focus that returns to the Tree enters at the Selected Node again, as APG specifies.
  focusedNode.value = null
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
 * After the render, so that the row of the target exists. Focus inside the row stays where it is,
 * so that a control in a row slot keeps focus when `items` changes.
 */
watch([focused, isEmpty], ([node]) => {
  const stored = focusedNode.value
  if (!stored && document.activeElement !== rootRef.value) return
  // A new build of the same Node. The old one would keep the old Nodes in memory.
  if (stored && node?.key === stored.key && node !== stored) focusedNode.value = node
  const target = node ?? (stored ? tree.visibleNodes.value[0] : tabStopNode.value)
  if (!target) rootRef.value?.focus()
  else if (!rows.get(target.key)?.contains(document.activeElement)) focusNode(target)
}, { flush: 'post' })

// ----------------------------------------------------------------------- keyboard

/** A disabled Node stays focusable, so no entry is disabled here. */
const navEntries = computed(() => tree.visibleNodes.value.map(node => ({ disabled: false, label: node.label })))

const nav = useListNavigation({
  entries: () => navEntries.value,
  index: () => (focused.value && tree.visibleIndex.value.get(focused.value.key)) ?? -1,
  onMove: index => focusNode(tree.visibleNodes.value[index]!),
  // ⌘+arrow is the primary modifier on an Apple platform: it moves the focus without selecting.
  platformKeys: false,
})

/**
 * What the modifiers mean for `key`. `null` when the key with these modifiers is not a Tree
 * key, so that the browser keeps it. Ctrl alone with Home or End is not a Tree key, and
 * Ctrl+Shift+Home and End make a Range. Shift with `*` is allowed, because many layouts type
 * `*` with it. Shift extends a Range only with the arrow keys, Home, End, Enter and Space;
 * with a letter it is Typeahead.
 *
 * The keys of a Move do not come here: `move.onKeydown` takes `Ctrl+X`, and every key during a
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
  if ((key !== 'ArrowRight' && key !== 'ArrowLeft') || !rootRef.value) return key
  if (getComputedStyle(rootRef.value).direction !== 'rtl') return key
  return key === 'ArrowRight' ? 'ArrowLeft' : 'ArrowRight'
}

/** The controls that use the arrow keys, Home and End themselves. */
const KEYBOARD_CONTROL = [
  'input:not([type="checkbox"], [type="button"], [type="submit"], [type="reset"], [type="image"], [type="file"], [type="color"])',
  'textarea',
  'select',
  '[contenteditable]:not([contenteditable="false"])',
].join()

/**
 * The key belongs to a control in a row, such as a button or a rename field, and not to the Tree.
 * A button keeps Enter, Space and the characters. A field keeps every key. See README, "Controls in
 * a row".
 */
function isKeyOfControl(event: KeyboardEvent) {
  const target = event.target as HTMLElement
  if (target === rootRef.value || keyByRow.has(target)) return false
  return target.matches(KEYBOARD_CONTROL) || !/^(?:Arrow|Home$|End$)/.test(event.key)
}

function onKeydown(event: KeyboardEvent) {
  // A control in a row or the consumer already used the key.
  if (event.defaultPrevented || isKeyOfControl(event)) return
  if (props.disabled || event.altKey) return
  const key = logicalKey(event)
  if (move.onKeydown(event, focused.value, key)) return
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
      // A Node that cannot be selected toggles instead. See DESIGN.md, "Enter and Space
      // toggle a Node that cannot be selected". `toggle` does nothing on a Leaf Node.
      if (!selection.activate(node, mods, node)) tree.toggle(node)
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

/** The arrows, the page keys and Typeahead. Returns whether `useListNavigation` took the key. */
function navigate(event: KeyboardEvent, from: TreeNode<I>, mods: GestureModifiers): boolean {
  if (!nav.handleKeydown(event)) return false
  // `onMove` sets the Focused Node synchronously.
  if (focused.value) selection.followFocus(from, focused.value, mods)
  return true
}

// -------------------------------------------------------------------------- pointer

/**
 * The Key of the Focused Node when a pointer goes down, before the click moves focus to the
 * row. A Shift+click without an Anchor Node uses it as the Anchor Node. A Key and not a Node,
 * so that a pointerdown without a click does not keep an old build in memory.
 */
let pointerOriginKey: Key | undefined

function onPointerdown() {
  pointerOriginKey = focused.value?.key
}

function onPointercancel() {
  pointerOriginKey = undefined
}

/**
 * The Node that had focus before the click. A click from the keyboard, such as Enter on a
 * button in a row, has `detail` 0 and no `pointerdown`, and focus did not move for it.
 */
function clickOrigin(event: MouseEvent) {
  // Read one time. Slot content that stops `pointerdown` would otherwise leave an older Key
  // for the next click.
  const key = pointerOriginKey
  pointerOriginKey = undefined
  if (event.detail === 0) return focused.value
  return key === undefined ? undefined : tree.nodeByKey.value.get(key)
}

function isInsideCheckbox(target: EventTarget | null) {
  return showCheckboxes.value && target instanceof Element && !!target.closest('[data-slot="tree-checkbox"]')
}

/**
 * A plain click on a Parent Node row selects it and toggles it, as in a file explorer, unless
 * `expandOnClick` is off. See README, "Clicks".
 */
function onRowClick(node: TreeNode<I>, event: MouseEvent) {
  if (props.disabled) return
  const mods = readModifiers(event)
  // The Tree ignores a click with the other platform modifier, so the consumer does not see it.
  if (!mods) return
  emit('rowClick', { node, event })
  if (event.defaultPrevented) return

  const selected = selection.activate(node, mods, clickOrigin(event))
  // Without the toggle, a click on a Node that cannot be selected does nothing.
  const plain = !mods.shift && !mods.primary && !isInsideCheckbox(event.target)
  if (!selected || (props.expandOnClick && plain)) tree.toggle(node)
}

function onExpanderClick(node: TreeNode<I>, event: MouseEvent) {
  if (props.disabled) return
  emit('expanderClick', { node, event })
  if (!event.defaultPrevented) tree.toggle(node)
}

// --------------------------------------------------------------------------- move

const move = useTreeMove<I>({
  tree,
  // A Drop Position can be next to a Node that a search hides. See DESIGN.md, "Search".
  enabled: () => !!props.draggable && !props.disabled && !tree.isSearching.value,
  canMove: node => !!readAccessor(node.item, props.itemDraggable, true),
  canDrop: () => props.canDrop,
  messages: () => ({ ...messages.move, ...props.moveMessages }),
  announce: status.announce,
  root: rootRef,
  layout: () => isVirtual.value ? virtualRows.layout : documentRows,
  keyOfRow: el => keyByRow.get(el),
  focusNode,
  onMove: event => emit('move', event),
})

// ------------------------------------------------------------------------ virtual

const documentRows = documentRowLayout<I>({ tree, root: rootRef, rows })

/** See CONTEXT.md — Kept Row. */
const virtualRows = useVirtualTreeRows<I>({
  tree,
  rowHeight: () => rowHeight.value,
  overscan: () => overscanOf(props.virtual),
  root: rootRef,
  keptKeys: (): (Key | null | undefined)[] => [tabStopKey.value, focused.value?.key, focusHolderKey.value, move.dragSourceKey.value],
})

const rootStyle = computed(() => isVirtual.value
  ? { '--tree-height': `${virtualRows.total.value}px`, '--tree-row-height': `${rowHeight.value}px` }
  : undefined)

/**
 * The line of a "before" or "after" Drop Target in a virtual Tree. The rows are flat, so the line
 * of "after" an Expanded Parent Node is below the last of its descendants that is a Visible
 * Node, at its level.
 */
const dropLineStyle = computed(() => {
  const target = move.dropTarget.value
  if (!target || !isVirtual.value || target.position === 'on') return undefined
  const node = tree.nodeByKey.value.get(target.key)
  const index = tree.visibleIndex.value.get(target.key)
  if (!node || index === undefined) return undefined
  let row = index
  if (target.position === 'after') {
    const visible = tree.visibleNodes.value
    row += 1
    while (row < visible.length && visible[row]!.level > node.level) row += 1
  }
  return { '--tree-index': row, '--tree-level': node.level }
})

// -------------------------------------------------------------------------- search

// A new Search Query shows its first Matching Nodes. A Tree that is not virtual scrolls only when
// the consumer limits its height, and otherwise this does nothing.
watch(tree.query, () => {
  if (rootRef.value) rootRef.value.scrollTop = 0
})

defineExpose({
  /** The number of Matching Nodes. 0 without a search. */
  matchCount: tree.matchCount,
})

// ------------------------------------------------------------------------- context

provideTreeContext({
  slots,
  tabStopKey,
  focusedKey: computed(() => focused.value?.key),
  isExpanded: tree.isExpanded,
  isSelected: tree.isSelected,
  isPartlySelected: tree.isPartlySelected,
  hasSelectionState: tree.hasSelectionState,
  isMatch: tree.isMatch,
  isContextNode: tree.isContextNode,
  searchedChildren: tree.searchedChildren,
  positionOf: tree.positionOf,
  setSizeOf: tree.setSizeOf,
  isLoading: loading.isLoading,
  isLoadFailed: loading.isLoadFailed,
  isNodeDisabled,
  canDrag: move.canDrag,
  isMoving: move.isMoving,
  isInsideMove: move.isInsideMove,
  dropPositionOf: move.dropPositionOf,
  showCheckboxes,
  isCascade,
  onRowClick,
  onExpanderClick,
  toggleExpanded: (node) => {
    if (!props.disabled) tree.toggle(node)
  },
  toggleSelected: (node) => {
    if (!props.disabled) selection.toggleSelected(node)
  },
  onRowFocus: (node, event) => {
    focusedNode.value = node
    focusHolderKey.value = node.key
    // A control in the row owns its keys, so Escape and Enter no longer reach a keyboard Move.
    if (!keyByRow.has(event.target as Element)) move.onFocusLeave()
  },
  registerRow,
  unregisterRow,
})

const attrs = useAttrs()
if (import.meta.dev) {
  onMounted(() => {
    if (!attrs['aria-label'] && !attrs['aria-labelledby']) {
      console.warn('[Tree] Give the Tree an accessible name with `aria-label` or `aria-labelledby`.')
    }
  })
}
</script>

<template>
  <ul
    ref="root"
    role="tree"
    class="tree"
    :aria-multiselectable="(hasModel && isMultiple) || undefined"
    :aria-disabled="disabled || undefined"
    :data-virtual="isVirtual ? '' : undefined"
    :tabindex="isEmpty && !disabled ? 0 : undefined"
    :style="rootStyle"
    data-slot="tree"
    v-bind="$attrs"
    @keydown="onKeydown"
    @focusout="onFocusout"
    @pointerdown="onPointerdown"
    @pointercancel="onPointercancel"
    @dragstart="move.onDragstart"
    @dragover="move.onDragover"
    @dragleave="move.onDragleave"
    @drop="move.onDrop"
    @dragend="move.onDragend"
  >
    <template v-if="isVirtual">
      <TreeRow
        v-for="{ node, index } in virtualRows.rendered.value"
        :key="node.key"
        :node="node"
        :index="index"
      />
      <!-- drop line -->
      <li
        v-if="dropLineStyle"
        role="none"
        aria-hidden="true"
        class="tree-drop-line"
        :style="dropLineStyle"
      />
    </template>
    <TreeRow v-for="node in tree.searchedChildren(null)" v-else :key="node.key" :node="node" />
    <!-- empty -->
    <li v-if="isEmpty && $slots.empty" role="none" class="tree-empty" data-slot="tree-empty">
      <slot name="empty" :query="tree.query.value" />
    </li>
  </ul>
  <!-- Always in the document: a screen reader may not read a region that arrives with its text. -->
  <div role="status" class="sr-only" data-slot="tree-status">
    {{ status.announcement.value }}
  </div>
</template>
