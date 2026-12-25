<script lang="ts">
import type { TreeSlots } from './context'
import type { TreeRowLayout } from './rowLayout'
import type { TreeDropTarget, TreeDropTargetByKey, TreeMoveEvent } from './treeMove'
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
import { useTree } from './useTree'
import { useTreeFocus } from './useTreeFocus'
import { useTreeKeyboard } from './useTreeKeyboard'
import { useTreeLoading } from './useTreeLoading'
import { useTreeMessages } from './useTreeMessages'
import { useTreeMove } from './useTreeMove'
import { useTreeSelection } from './useTreeSelection'
import { toRowHeight, useVirtualTreeRows } from './useVirtualTreeRows'

export type { TreeSlotProps } from './context'
export type { TreeDropPosition, TreeDropTarget, TreeDropTargetByKey, TreeMoveEvent } from './treeMove'
export { moveTreeItems, parentOf } from './treeMove'
export type { TreeLoadChildren, TreeLoadContext } from './useTreeLoading'
export type { TreeMoveMessages } from './useTreeMessages'
export type { TreeSelectionBehavior } from './useTreeSelection'
export type { TreeVirtualProp } from './useVirtualTreeRows'

/** The payload of `activate`. Call `event.preventDefault()` to cancel the default. */
export interface TreeActivatePayload<I> {
  node: TreeNode<I>
  event: MouseEvent | KeyboardEvent
}

/** The payload of `expander-click`. Call `event.preventDefault()` to cancel the default. */
export interface TreeClickPayload<I> {
  node: TreeNode<I>
  event: MouseEvent
}

/**
 * What a template ref of a Tree gives. A generic component has no useful instance type, so write
 * `useTemplateRef<TreeExposed>('tree')`.
 */
export interface TreeExposed {
  /** The number of Matching Nodes. 0 without a search. */
  matchCount: number
  /**
   * Focuses the row of the Node, or of its nearest ancestor that is a Visible Node. Without a Key,
   * focuses the row that Tab enters. Does nothing in a disabled Tree.
   */
  focus: (key?: Key) => void
  /**
   * Expands the ancestors of the Node, scrolls to it and focuses it. With `focus: false`, focus
   * stays where it is.
   *
   * Resolves to `false` when the Tree cannot reveal the Node: it is not loaded, a search hides it, or
   * the parent does not accept the change of `expanded` by the next render.
   */
  reveal: (key: Key, options?: { focus?: boolean }) => Promise<boolean>
  /** Expands every Parent Node, except the Unloaded Parent Nodes. */
  expandAll: () => void
  collapseAll: () => void
  /**
   * Moves the Nodes as a drop does: with the same rules, the same `move` event, and focus on the
   * first Moved Node. A Node below another one of `keys` goes with it. Requires `draggable`.
   *
   * Returns `false` and moves nothing in each of these cases:
   *
   * - `keys` is empty, or a Key has no Node.
   * - `itemDraggable` refuses one of the Nodes. A Node that goes with another one is not asked.
   * - The Tree or `canDrop` refuses the target.
   * - Every Node is already at that place.
   * - The Tree is disabled, a search runs, or the user runs a Move.
   * - The Tree does not have the `items` of the last Move yet. Wait for `nextTick()` between two calls.
   */
  moveNodes: (keys: Key[], target: TreeDropTargetByKey) => boolean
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
  /** A disabled Node stays focusable and expandable. It cannot be selected, and it emits no `activate`. */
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
   *   `toggleExpanded` and `v-model:expanded` all expand a Node. The `*` key and `expandAll` skip
   *   an Unloaded Parent Node.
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
   * Replaces the texts of a Move: the hint, the live region, and the drag image of several Nodes.
   * The defaults are in the language of the app.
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
  /**
   * A plain click on a row, or `Enter` on the Focused Node. It fires before the default, and
   * `event.preventDefault()` cancels the selection and the expansion. It does not fire for a disabled
   * Node, `Space`, a click on the checkbox, or a gesture with Ctrl or Shift: these only change the
   * selection or the expansion.
   */
  activate: [payload: TreeActivatePayload<I>]
  /** Before the default. `event.preventDefault()` cancels the expansion. */
  expanderClick: [payload: TreeClickPayload<I>]
  /**
   * A drop or `moveNodes` changes the place of the Moved Nodes. Change `items` in the handler, for
   * example with `moveTreeItems`. See ADR-0021.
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

const focus = useTreeFocus<I>({
  tree,
  root: rootRef,
  disabled: () => !!props.disabled,
  isVirtual: () => isVirtual.value,
  layout: rowLayout,
  onRowLeave: () => move.onRowLeave(),
})
const { focused, isEmpty, tabStopKey } = focus

// --------------------------------------------------------------------- activation

/** A gesture with Ctrl or Shift changes the selection and is not an Activation. */
function isPlain(mods: GestureModifiers) {
  return !mods.shift && !mods.primary
}

/** Emits `activate`. Returns `false` when the consumer canceled the default. */
function activate(node: TreeNode<I>, event: MouseEvent | KeyboardEvent) {
  if (node.disabled) return true
  emit('activate', { node, event })
  return !event.defaultPrevented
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
 * `expandOnClick` is off. See README, "Clicks and Enter".
 */
function onRowClick(node: TreeNode<I>, event: MouseEvent) {
  // A control in the row already used the click, as a link does.
  if (props.disabled || event.defaultPrevented) return
  const mods = readModifiers(event)
  // The Tree ignores a click with the other platform modifier, so the consumer does not see it.
  if (!mods) return
  const isPlainClick = isPlain(mods) && !isInsideCheckbox(event.target)
  if (isPlainClick && !activate(node, event)) return

  const selected = selection.press(node, mods, clickOrigin(event))
  // Without the toggle, a click on a Node that cannot be selected does nothing.
  if (!selected || (props.expandOnClick && isPlainClick)) tree.toggle(node)
}

function onExpanderClick(node: TreeNode<I>, event: MouseEvent) {
  if (props.disabled) return
  emit('expanderClick', { node, event })
  if (!event.defaultPrevented) tree.toggle(node)
}

// --------------------------------------------------------------------------- move

/** A Drop Position can be next to a Node that a search hides. See DESIGN.md, "Search". */
const isMoveEnabled = computed(() => !!props.draggable && !props.disabled && !tree.isSearching.value)
const moveMessages = computed(() => ({ ...messages.move, ...props.moveMessages }))

const move = useTreeMove<I>({
  tree,
  enabled: () => isMoveEnabled.value,
  canMove: node => !!readAccessor(node.item, props.itemDraggable, true),
  canDrop: () => props.canDrop,
  messages: () => moveMessages.value,
  announce: status.announce,
  root: rootRef,
  layout: rowLayout,
  keyOfRow: focus.keyOfRow,
  focusMoved: focus.focusMoved,
  onMove: event => emit('move', event),
})

const moveHintId = useId()

/** The hint and the description of the consumer. Not a computed, because `$attrs` is not reactive. */
function describedBy(own: unknown) {
  return [own, isMoveEnabled.value && moveHintId].filter(Boolean).join(' ') || undefined
}

// ----------------------------------------------------------------------- keyboard

const keyboard = useTreeKeyboard<I>({
  tree,
  focus,
  selection,
  root: rootRef,
  disabled: () => !!props.disabled,
  onMoveKeydown: move.onKeydown,
  onEnter: (node, mods, event) => !isPlain(mods) || activate(node, event),
})

// ------------------------------------------------------------------------ virtual

const documentRows = documentRowLayout<I>({ tree, root: rootRef, rows: focus.rows })

/** See CONTEXT.md — Kept Row. */
const virtualRows = useVirtualTreeRows<I>({
  tree,
  rowHeight: () => rowHeight.value,
  overscan: () => overscanOf(props.virtual),
  root: rootRef,
  keptKeys: (): (Key | null | undefined)[] => [tabStopKey.value, focused.value?.key, focus.focusHolderKey.value, move.dragSourceKey.value],
})

function rowLayout(): TreeRowLayout<I> {
  return isVirtual.value ? virtualRows.layout : documentRows
}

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
  matchCount: tree.matchCount,
  focus: focus.focusKey,
  reveal: focus.reveal,
  expandAll: tree.expandAll,
  collapseAll: tree.collapseAll,
  moveNodes: move.moveNodes,
} satisfies { [K in keyof TreeExposed]: MaybeRef<TreeExposed[K]> })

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
  onRowFocus: focus.onRowFocus,
  isRevealing: focus.isRevealing,
  registerRow: focus.registerRow,
  unregisterRow: focus.unregisterRow,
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
    :aria-describedby="describedBy($attrs['aria-describedby'])"
    @keydown="keyboard.onKeydown"
    @focusout="focus.onFocusout"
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
  <span v-if="isMoveEnabled" :id="moveHintId" class="sr-only" data-slot="tree-move-hint">{{ moveMessages.hint() }}</span>
  <!-- Always in the document: a screen reader may not read a region that arrives with its text. -->
  <div role="status" class="sr-only" data-slot="tree-status">
    {{ status.announcement.value }}
  </div>
</template>
