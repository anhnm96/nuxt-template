<script lang="ts" setup generic="T">
import type { DragRow } from './composables/useDragRows'
import type { DragItemEvent } from './context'
import type { DraggingPayload, DragListPayload } from '~/stores/dnd'
import { throttle } from 'lodash-es'
import { useDragRows } from './composables/useDragRows'
import { MOVE_CLASS, useRowMoves } from './composables/useRowMoves'
import {
  closestDragList,
  closestElement,
  createDnDId,
  dragLeaveTarget,
  DragListKey,
  isSafari,
  suspendScrollAnchoring,
} from './context'
import DragItem from './DragItem.vue'

const props = withDefaults(
  defineProps<{
    list: T[]
    /** unique id of this list, generated when omitted */
    id?: string
    /** func to get the v-for key of an item */
    itemKey?: (item: T) => PropertyKey
    /** HTML tag for draglist */
    tag?: string
    /** HTML tag for each item */
    itemTag?: string
    /** DragItem prop */
    handle?: string
    /** DragItem prop */
    enterZone?: string
    /**
     * only lists and items sharing a group interact with each other. Also
     * lands on the list root as `data-group` for styling and e2e selectors,
     * the logic itself looks groups up in the store.
     */
    group?: string
    /**
     * validates the payload of the dragging item. `true` allows the drop,
     * `false` refuses it, `undefined` stays neutral: allowed, but without the
     * allow/forbid classes on the items.
     *
     * The payload may come from any other list or a standalone item, so read it
     * defensively: `data?.value` may be undefined, and `index` only exists when
     * a `DragList` started the drag.
     */
    acceptData?: (payload?: DraggingPayload) => boolean | undefined
    /** what happens to the original item when another list takes it over */
    transfer?: 'copy' | 'cut'
    /**
     * how items of this list reorder while being dragged over it.
     * `immediate` shifts them under the cursor, `placeholder` keeps them in
     * place and previews the landing spot through the `placeholder` slot until
     * the drop. Items coming from another list always use the placeholder,
     * they are not part of this list yet.
     */
    reorder?: 'immediate' | 'placeholder'
    /**
     * which way the rows run, which is the axis the landing spot is read on: the
     * cursor past the middle of a row lands after it, before the middle lands
     * before it.
     *
     * Taken from the list's own layout when omitted, which covers a stack and a
     * flex row. Give it to a grid of several tracks, or to a wrapping flex row,
     * where no single axis follows from the layout alone.
     */
    axis?: 'vertical' | 'horizontal'
    /**
     * which slice of `list` is rendered, for a virtualizer owning the scrolling
     * (`useVirtualList` and friends): `offset` is the position of the first
     * rendered item in `list`, `count` how many follow it.
     *
     * `list` stays the whole list and every index stays a position in it, so
     * items reorder and land across the parts that are not rendered. The list
     * keeps the dragged item mounted while it is scrolled out of the window, and
     * gives up its transitions: rows enter and leave on every scroll step, and
     * animating those is both wrong and what fights the virtualizer, see
     * `rootIs`. Switching this on or off remounts the rows, so do not do it
     * mid-drag.
     */
    visible?: { offset: number, count: number }
    /**
     * Index of one more item of `list` that stays mounted while it is outside
     * `visible`, or -1. The row is out of the flow, not visible and not a target.
     * Use it for an element that must stay in the document, such as the one that
     * `aria-activedescendant` names.
     *
     * Ignored during a drag of an item of this list: the list keeps the dragged
     * item then.
     */
    keep?: number
  }>(),
  {
    itemKey: (item: any) => item,
    tag: 'div',
    itemTag: 'div',
    acceptData: () => undefined,
    transfer: 'copy',
    reorder: 'immediate',
    keep: -1,
  },
)
const emit = defineEmits<{
  'update:list': [list: T[]]
  /**
   * An item of this list landed at another index of this list. Sent once, on
   * `dragend`, after `list` has the new order.
   */
  'move': [from: number, to: number]
}>()

const slots = defineSlots<{
  /**
   * one entry of the list
   * @binding item the entry itself
   * @binding index its position in `list`
   * @binding dragging whether this entry is the one being dragged
   */
  'default': (props: { item: T, index: number, dragging: boolean }) => any
  /**
   * previews where the dragging item will land. Required by
   * `reorder="placeholder"`, and to accept items of other lists
   * @binding origin 'self' when the item comes from this list, 'other' when it
   *   comes from another list or a standalone DragItem. Not something `data` can
   *   tell you: an item of another list carries a position too
   * @binding data payload of the dragging item, `data.value` being the dragged
   *   thing. Only assumed to be a T of this list
   */
  'placeholder': (props: {
    origin: 'self' | 'other'
    data: DraggingPayload<T>
  }) => any
  /**
   * follows the cursor instead of the browser's own drag ghost
   * @binding data payload of the entry being dragged
   * @binding width width of the entry when it was mounted
   * @binding height height of the entry when it was mounted
   */
  'drag-image': (props: {
    item: T
    index: number
    data: DragListPayload<T>
    width: number
    height: number
  }) => any
}>()

const store = useDnDStore()
/** every list keeps its own id, so several lists can share one store */
const listId = props.id || createDnDId('list')
const listEl = useTemplateRef('listEl')
/** true while a drag this list can take is over it */
const listBeingDraggedOver = ref(false)
/**
 * Index the dragged item had in this list when the drag started, -1 while the
 * dragged item is not ours. The store owns everything else about the drag.
 */
const ownDragFromIndex = ref(-1)
/** index our dragged item currently sits at, it moves while being shifted around */
const ownDragAtIndex = ref(-1)
const isOwnItem = computed(() => ownDragFromIndex.value > -1)
/** where in `list` the placeholder holds a slot while it is rendered */
const placeholderIndex = ref(props.list.length)
const hasPlaceholderSlot = !!slots.placeholder

/**
 * Slots handed down to the items. `placeholder` belongs to the list itself, the
 * items would only carry it around unrendered. Called on every render on
 * purpose, `slots` is not reactive. Keyed, not `string[]`, so the template can
 * index the declared slots with it.
 */
function itemSlotNames() {
  const names = Object.keys(slots).filter(name => name !== 'placeholder')
  // the placeholder row renders through its default slot, which has to be
  // handed down even when the consumer declared no default slot of its own
  if (!names.includes('default')) names.unshift('default')
  return names as (keyof typeof slots)[]
}

/**
 * What a row that holds an item gives its `DragItem`. The placeholder row gets
 * none of it: it carries no payload, and it is not a drag source.
 */
function itemProps(row: DragRow<T>) {
  return {
    'payload': { index: row.index, value: row.item },
    'data-index': row.index,
    'group': props.group,
    'acceptData': props.acceptData,
    'enterZone': props.enterZone,
    'handle': props.handle,
  }
}

/** where the dragging item comes from, bound to the placeholder slot */
const placeholderOrigin = computed<'self' | 'other'>(() =>
  isOwnItem.value ? 'self' : 'other',
)
/**
 * Payload of the item hovering this list, and what the placeholder slot renders.
 * Copied instead of read from the store: the dragged item's `dragend` clears the
 * session, and a scheduler flush can land between that and this list's own
 * `dragend`, so the placeholder would render one last time with nothing to show.
 * The dragged value is only assumed to be a T of this list.
 */
// shallow: the payload is replaced as a whole, and `ref` would unwrap T
const hoveringPayload = shallowRef<DraggingPayload<T> | null>(null)
/**
 * Whether this list follows a landing spot for the running drag at all: it needs
 * a slot to preview one in, something insertable to preview, and a drag it
 * previews rather than reorders under the cursor. Where the spot *is* keeps being
 * read while this holds, even when nothing is rendered for it.
 */
const previewsLanding = computed(() => {
  if (!hasPlaceholderSlot || !listBeingDraggedOver.value) return false
  // nothing to preview, and nothing this list could insert either: `drop` skips
  // an undefined value the same way. The types cannot rule this out, a `DragItem`
  // payload is any object
  if (hoveringPayload.value?.value === undefined) return false
  // an item of another list is not here yet, it can only be previewed
  return placeholderOrigin.value === 'other' || props.reorder === 'placeholder'
})
/**
 * True while the spot is the one the dragged item already holds. The slot above
 * it and the slot below it are both where it sits, so a drop there moves nothing
 * and a gap would only promise otherwise. Also how a drag starts: the spot is the
 * item's own until the cursor names another.
 */
const landsInPlace = computed(
  () =>
    previewsLanding.value
    && placeholderOrigin.value === 'self'
    && (placeholderIndex.value === ownDragAtIndex.value
      || placeholderIndex.value === ownDragAtIndex.value + 1),
)
/** whether a gap is rendered for the spot right now */
const showPlaceholder = computed(
  () => previewsLanding.value && !landsInPlace.value,
)
/**
 * What to render, and where the placeholder sits among it. `placeholderRendered`
 * is the placeholder actually on screen: in a windowed list its insertion index
 * may have scrolled out of view.
 */
const { rows, placeholderRendered, isWindowed, windowKey } = useDragRows<T>({
  list: () => props.list,
  // read through props, a changed itemKey has to re-key the rows
  itemKey: item => props.itemKey(item),
  visible: () => props.visible,
  placeholderIndex: () => placeholderIndex.value,
  showPlaceholder: () => showPlaceholder.value,
  draggingAtIndex: () => ownDragAtIndex.value,
  keep: () => props.keep,
})

/**
 * Who animates a row into its new place, and the root element that follows from
 * it: a `transition-group` for a plain list, this list itself for a windowed one.
 */
const { rootIs, transitionProps } = useRowMoves({
  root: rootEl,
  tag: () => props.tag,
  isWindowed: () => isWindowed.value,
  windowKey: () => windowKey.value,
})

/**
 * The list's root element, whichever of the two it renders: a template ref holds
 * the instance of a component and the element itself of a plain tag.
 *
 * Read per call rather than cached: `$el` is a plain property of the instance, so
 * nothing would invalidate a cache when a `transition-group` swaps its root for a
 * new `tag` while keeping the instance, and every row would then be measured
 * against a detached element.
 */
function rootEl() {
  const root = listEl.value as { $el?: HTMLElement } | HTMLElement | null
  const el = root && '$el' in root ? root.$el : root
  return (el ?? undefined) as HTMLElement | undefined
}

/** the missing slot warning sits in a drag handler, warn once per list */
let warnedMissingSlot = false

if (props.reorder === 'placeholder' && !hasPlaceholderSlot) {
  console.warn(
    'DragList: reorder="placeholder" needs a #placeholder slot to preview where the item lands',
  )
}

/**
 * Puts the container's scroll anchoring back, null while no drag is running. The
 * gap comes and goes for the length of one, which is exactly what anchoring
 * answers by scrolling, see `suspendScrollAnchoring`.
 */
let restoreScrollAnchoring: (() => void) | null = null

function holdScrollStill() {
  if (restoreScrollAnchoring) return
  const root = rootEl()
  if (root) restoreScrollAnchoring = suspendScrollAnchoring(root)
}

// keep the store in sync so any list can be looked up by its id
watch(() => props.group, group => store.registerList({ id: listId, group }), {
  immediate: true,
})
onBeforeUnmount(() => {
  store.unregisterList(listId)
  // a list can go while a drag is still running, and the scroller it borrowed
  // outlives it: nothing else would be left to hand the property back
  restoreScrollAnchoring?.()
  restoreScrollAnchoring = null
})

/**
 * Which way the rows run and which end of a row comes first, from the layout of
 * the list itself. Read once per drag and dropped by `resetDragState`: a list
 * does not change direction mid-drag, and every dragover would otherwise pay for
 * a style resolve.
 */
let rowFlow: { horizontal: boolean, reversed: boolean } | null = null

function rowFlowOf(listRoot: HTMLElement | undefined) {
  if (rowFlow) return rowFlow
  // nothing to read it from yet, and nothing to cache either
  if (!listRoot) return { horizontal: false, reversed: false }
  if (props.axis) {
    rowFlow = { horizontal: props.axis === 'horizontal', reversed: false }
    return rowFlow
  }
  const { display, flexDirection } = getComputedStyle(listRoot)
  // a flex row is the only layout that lays its children out along x on its own.
  // Anything else stacks them, and a grid of several tracks needs `axis`
  const flex = display.endsWith('flex')
  rowFlow = {
    horizontal: flex && flexDirection.startsWith('row'),
    reversed: flex && flexDirection.endsWith('reverse'),
  }
  return rowFlow
}

function resetDragState() {
  ownDragFromIndex.value = -1
  ownDragAtIndex.value = -1
  listBeingDraggedOver.value = false
  hoveringPayload.value = null
  restoreScrollAnchoring?.()
  restoreScrollAnchoring = null
  // the layout is read again on the next drag, it may have changed since
  rowFlow = null
  // back to where a fresh list starts, -1 is not an insertion index
  placeholderIndex.value = props.list.length
}

// dragend bubbles from the dragged item up to the source list only, so lists
// the item merely passed through clean up from the document instead. document
// is the last node of the propagation path, the local handler already ran.
useEventListener(document, 'dragend', resetDragState)

// item events, called by the closest DragItem through the provided context
function onItemDragStart({ el, payload }: DragItemEvent) {
  // a row of ours, or this is somebody else's drag: the placeholder item carries
  // no payload, and a nested DragItem carries its own
  if (!isOwnRow(el) || !isDragListPayload<T>(payload)) return
  ownDragFromIndex.value = payload.index
  ownDragAtIndex.value = payload.index
  placeholderIndex.value = payload.index
  hoveringPayload.value = payload
  holdScrollStill()
}

/** the row of this list under `target`, if any. Rows are its direct children */
function ownRowAt(target: EventTarget | null) {
  const row = closestElement(target as Node | null, '.drag-container')
  return isOwnRow(row) ? row : null
}

/**
 * True for a row of this list, which is a direct child of its root. Not the row
 * of a nested list, not the row this whole list sits in, and not a `DragItem` a
 * consumer nested inside a row: those report to this list too, and the shape of
 * a payload is nothing to recognise an item by.
 */
function isOwnRow(el: HTMLElement | null | undefined) {
  return !!el && el.parentElement === rootEl()
}

/**
 * Where the dragging item would land, from where the cursor sits on the row it
 * hovers: that row's own index while it is on the leading half, the next one once
 * it is past the middle.
 *
 * The two name the same gap from either side, which is what keeps the preview
 * still: moving the gap shifts the rows under a resting cursor, and the reading
 * that shift leads to is the one already made.
 */
function insertionIndexAt(row: HTMLElement, index: number, e: DragEvent) {
  const flow = rowFlowOf(rootEl())
  const rect = row.getBoundingClientRect()
  const past = flow.horizontal
    ? e.clientX > rect.left + rect.width / 2
    : e.clientY > rect.top + rect.height / 2
  // reversed rows run against the axis, so the far half is the leading one
  return past === flow.reversed ? index : index + 1
}

const readLandingSpot = throttle((e: DragEvent) => {
  // the spot is the only thing this reads, and it is read whether or not a gap
  // is rendered for it: a hidden gap has to be able to come back
  if (!previewsLanding.value || !store.isGroupActive(props.group)) return
  const row = ownRowAt(e.target)
  // the gap carries no position of its own to read one from. The dragged row
  // does, and both halves of it name the spot the item already holds
  if (!row || isOwnPlaceholder(row)) return
  placeholderIndex.value = insertionIndexAt(row, Number(row.dataset.index), e)
}, 10)

const dataAllowed = computed(() =>
  props.acceptData(store.draggingPayload ?? undefined),
)

/**
 * The list's own background takes the drop too: the margin between two rows, the
 * padding, and the area below the last row. The browser sends `drop` only to a
 * target that cancels `dragover`, and over the background no row is there to do
 * it, so a release there ended the drag with nothing moved.
 *
 * Only for a drag the list can land: an item of another list needs the
 * placeholder slot.
 */
function dragover(e: DragEvent) {
  const canLand = isOwnItem.value || hasPlaceholderSlot
  if (canLand && store.isGroupActive(props.group) && dataAllowed.value !== false) e.preventDefault()
  readLandingSpot(e)
}

function dragenter(e: DragEvent) {
  // the list's own background, so no row of ours is under the cursor and the
  // drag is past the last one. Rows are the only children, which makes this the
  // whole area below them, and an empty list nothing but this
  if (
    e.target === rootEl()
    && !listBeingDraggedOver.value
    && !isNodeInside(store.draggingEl, e.target)
    && store.isGroupActive(props.group)
  ) {
    placeholderIndex.value = props.list.length
    listBeingDraggedOver.value = true
    hoveringPayload.value = store.draggingPayload as DraggingPayload<T> | null
    holdScrollStill()
    e.stopPropagation()
  }
}

const inTransition = ref(false)
function setTransitionState(val: boolean, e: TransitionEvent | AnimationEvent) {
  // transitions of the consumer's own content bubble up here too. Only the move
  // transition of a direct child counts, and Vue drops the move class before
  // transitionend reaches us, so match on the property instead of the class.
  const target = e.target as HTMLElement | null
  if (!target || target.parentElement !== rootEl()) {
    return
  }
  if ('propertyName' in e && !e.propertyName.endsWith('transform')) return
  inTransition.value = val
}

/**
 * True for this list's own placeholder. The class alone is not enough, a nested
 * list's placeholder carries it too.
 */
function isOwnPlaceholder(el: HTMLElement) {
  return el.classList.contains('drag-placeholder') && isOwnRow(el)
}

// this fire before list's dragover
function onItemDragEnter(item: DragItemEvent & { event: DragEvent }) {
  // as in onItemDragStart: only a row of ours names a position in our list. A
  // nested DragItem falls through to the row it sits in, which reports next
  if (!isOwnRow(item.el) || !isDragListPayload(item.payload)) return
  const { index } = item.payload
  // prevent drag into its nested list
  const closestList = item.el.closest('.drag-list')
  if (isNodeInside(store.draggingEl, closestList)) return
  listBeingDraggedOver.value = true
  // the store's payload, not this item's: `item` is the one being entered
  hoveringPayload.value = store.draggingPayload as DraggingPayload<T> | null
  holdScrollStill()
  // move with placeholder
  if (previewsLanding.value) {
    // the same reading dragover keeps making, so the spot is right from the first
    // event of a row instead of a throttle window later
    placeholderIndex.value = insertionIndexAt(item.el, index, item.event)
    item.event.stopPropagation()
    return
  }
  // move item immediately, in list indexes: no placeholder is rendered here
  if (
    props.reorder === 'immediate'
    && isOwnItem.value
    && ownDragAtIndex.value !== index
    // stop if target element is moving: swapping with a row that has not landed
    // yet reads its old position. inTransition can't stop if directly dragenter
    // children of target; cause bug in safari
    && !item.el.classList.contains(MOVE_CLASS)
  ) {
    moveItem(props.list, ownDragAtIndex.value, index)
    // update index of dragging element
    ownDragAtIndex.value = index
    // this list already took the item over, it must not be cut on dragend
    store.addDropTarget(listId)
  }
  // an item of another list can only land through the placeholder
  if (!hasPlaceholderSlot && !isOwnItem.value && !warnedMissingSlot) {
    warnedMissingSlot = true
    console.warn(
      'DragList: a #placeholder slot is required to accept items of other lists',
    )
  }
  item.event.stopPropagation()
}

function dragend(e: DragEvent) {
  const from = ownDragFromIndex.value
  const to = ownDragAtIndex.value
  // `none` is a drop that no target took, or `Escape`. An `immediate` reorder
  // still holds the item at its last slot then
  const isMoveInList = isOwnItem.value
    && from !== to
    && e.dataTransfer?.dropEffect !== 'none'
    && store.hasDropTarget(listId)
  // the item landed in another list, drop the original one
  if (
    isOwnItem.value
    && props.transfer === 'cut'
    && store.droppedOutside(listId)
  ) {
    const items = props.list
    // where the item sits now, not where it started: the list may still hold it
    // at a slot it was shifted to, see `dragleave`
    items.splice(ownDragAtIndex.value, 1)
    emit('update:list', items)
  }
  resetDragState()
  if (isMoveInList) emit('move', from, to)
}

function drop(e: DragEvent) {
  // remember that we may drop on placeholder
  if (!store.isGroupActive(props.group) || dataAllowed.value === false) return
  // no gap to land in because the item is already where the cursor asks for it.
  // The drop is still this list's, it simply has nothing to move
  if (landsInPlace.value) {
    store.markDropped(listId)
    e.stopPropagation()
    return
  }
  // the rendered placeholder, not merely the state: a windowed list may have
  // scrolled its landing spot out of view, and dropping on a spot nothing
  // previews would move the item somewhere the user cannot see
  if (!placeholderRendered.value) {
    // though DragItem's drop set success as true, users may drop on
    // positions belong to list only
    store.markDropFailed()
    return
  }
  // taking the item over is what keeps dragend from cutting it out of this list
  store.markDropped(listId)
  if (placeholderOrigin.value === 'self') {
    // the dragging item still sits in the list, so an insertion index below it
    // shifts up by one as soon as it is pulled out
    const to
      = placeholderIndex.value > ownDragAtIndex.value
        ? placeholderIndex.value - 1
        : placeholderIndex.value
    moveItem(props.list, ownDragAtIndex.value, to)
    // the gap goes in this same update, not on the `dragend` that follows.
    // Retiring it separately is a second layout change, and a gap above the
    // landing spot shifts every row again when it goes: `transition-group`
    // force-finishes the moves this update started before measuring the next
    // ones, so the rows snap instead of travelling
    ownDragAtIndex.value = to
  } else {
    // take the payload from the store, JSON in dataTransfer loses everything
    // that is not serializable. Any source will do, a standalone DragItem knows
    // no index. T is only assumed to match, that is what acceptData is for
    const incoming = store.draggingPayload?.value as T | undefined
    if (incoming !== undefined) {
      const items = props.list
      items.splice(placeholderIndex.value, 0, incoming)
      emit('update:list', items)
    }
  }
  listBeingDraggedOver.value = false
  e.stopPropagation()
}

function dragleave(e: DragEvent) {
  // move back to original if drag out of list or cancel
  const safari = isSafari()
  const relatedTarget = dragLeaveTarget(e)
  if (!safari && !relatedTarget) return
  const root = rootEl()
  if (!listBeingDraggedOver.value || !root) return

  const closestList = closestDragList(relatedTarget)
  const closestListMeta = store.getList(closestList?.id)
  const leftToOutside = !isNodeInside(root, relatedTarget)
  // leave to other el's nested list
  const leftToOtherList
    = !!closestListMeta
      && closestListMeta.id !== listId
      // prevent leave to inside dragging el
      && !isNodeInside(store.draggingEl, relatedTarget)
      // there are chances dragleave el from nested one to parent
      // relatedTarget was original list itself
      && closestListMeta.id !== store.session?.sourceListId
      && closestListMeta.group === props.group
  if (!leftToOutside && !leftToOtherList) return

  // a shift made this list a drop target, see `onItemDragEnter`. The item left,
  // so a list that takes it now takes it from this one, and `cut` must apply
  if (isOwnItem.value) store.removeDropTarget(listId)

  // firefox will fire dragenter and dragleave forever
  // if dragging at border of list when list is in transition
  if (!inTransition.value && isOwnItem.value) {
    moveItem(props.list, ownDragAtIndex.value, ownDragFromIndex.value)
    ownDragAtIndex.value = ownDragFromIndex.value
  }
  listBeingDraggedOver.value = false
  if (!safari) e.stopPropagation()
}

provide(DragListKey, {
  id: listId,
  onItemDragStart,
  onItemDragEnter,
})
</script>

<template>
  <component
    :is="rootIs"
    v-bind="transitionProps"
    :id="listId"
    ref="listEl"
    class="drag-list"
    :class="{ 'drag-list--windowed': isWindowed }"
    :data-group="group"
    @dragleave="dragleave"
    @dragend="dragend"
    @drop="drop"
    @dragover="dragover"
    @dragstart.stop
    @dragenter="dragenter"
    @animationstart="setTransitionState(true, $event)"
    @animationend="setTransitionState(false, $event)"
    @transitionstart="setTransitionState(true, $event)"
    @transitionend="setTransitionState(false, $event)"
  >
    <!-- one keyed sequence for items, placeholder and the pinned row: a row that
      changes kind keeps its element instead of being remounted -->
    <DragItem
      v-for="row of rows"
      :key="row.key"
      :as="itemTag"
      :class="
        row.kind === 'placeholder'
          ? ['drag-placeholder', `drag-placeholder--${placeholderOrigin}`]
          : { 'drag-list__pinned': row.pinned }
      "
      v-bind="row.kind === 'item' ? itemProps(row) : { draggable: false }"
    >
      <template v-for="name of itemSlotNames()" #[name]="scope">
        <!-- @vue-ignore the slot name is only known at runtime, so its props
          cannot be matched against a single declared slot. Consumers still get
          the types from defineSlots above -->
        <slot
          v-if="row.kind === 'item'"
          :name="name"
          v-bind="scope"
          :item="row.item"
          :index="row.index"
        />
        <slot
          v-else-if="name === 'default'"
          name="placeholder"
          :origin="placeholderOrigin"
          :data="hoveringPayload!"
        />
      </template>
    </DragItem>
  </component>
</template>

<style scoped>
.drag-list {
  /* containing block of the rows on their way out, see below */
  position: relative;
}

/*
 * The transition `transition-group` plays a moving row with. A windowed list has
 * no transition group and animates its rows itself, see `useRowMoves`, but they
 * carry this class while they do: it is what the drag handlers read a row as
 * moving by, and the transition below is then simply not the one moving them.
 */
.drag-list--move {
  transition: transform 0.2s ease-out;
}

/*
 * A windowed list keeps no row long enough to be scrolled by: the browser picks
 * one near the top of the viewport as its scroll anchor, and every scroll step
 * takes that row out and shifts the rest, so it scrolls the container to hold the
 * anchor still. That scroll asks the virtualizer for another window, which moves
 * the anchor again. Chrome anchors by default, so this is where it shows.
 */
.drag-list--windowed {
  overflow-anchor: none;
}

/*
 * A row on its way out must not hold its slot. transition-group measures the new
 * layout right after the update, while a leaving row is still in the DOM, so one
 * in flow puts every row below it a slot too low, sends them animating to that
 * wrong place, and snaps the whole list up once the row finally goes.
 *
 * Where it sits and how big it is comes from `useRowMoves`, which puts it back
 * where it stood, border-box so the numbers it measured mean the same box here.
 */
.drag-list--leave-active {
  position: absolute;
  box-sizing: border-box;
  transition: opacity 0.2s ease-out;
}

/*
 * `v-leave-to` is Vue's own class
 * `v-` because the group has no `name` of its own.
 */
.drag-list--leave-active.v-leave-to {
  opacity: 0;
}

/*
 * The dragged item, or the item at `keep`, while it is scrolled out of a windowed
 * list: out of flow so it takes no room, and out of hit testing so it cannot be
 * entered, but still rendered. That keeps the native drag alive, and keeps the
 * element in the document.
 */
.drag-list__pinned {
  position: fixed;
  top: 0;
  left: -9999px;
  width: 1px;
  height: 1px;
  overflow: hidden;
  opacity: 0;
  pointer-events: none;
}
</style>
