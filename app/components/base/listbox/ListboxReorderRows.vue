<script setup lang="ts">
import type { RenderedRun } from './useVirtualRows'
import type { ListGroup, ListOption } from '~/composables/useOptionList'
import DragList from '../dnd/DragList.vue'
import { REORDER_HANDLE } from './context'
import ListboxOption from './ListboxOption.vue'

/**
 * The Rows of a Group that the user can drag. `ListboxView` loads this component for the first list with
 * `reorderable`, so a list that never reorders does not load `DragList`. See DESIGN.md, "Reorder by
 * drag".
 *
 * A drag starts at the element with `data-reorder-handle` in a Row, which is `ListboxReorderHandle`.
 */
const props = defineProps<{
  /** The id of the list. It keeps the drag inside this list. */
  listId: string
  group: ListGroup<any>
  /** The Rows of `group` that a Virtual List renders. Without it, all Rows show. */
  run?: RenderedRun<any>
  /** The index in the Visible Options of the first Option of `group`. */
  offset: number
  /** The index in the Visible Options of the Active Option. A getter, so a move does not render the Rows. */
  activeIndex: () => number
  /** The element that scrolls. */
  scroller: () => HTMLElement | null
  /** The props that each Row has in any list. */
  optionProps: (index: number, position: number, setSize: number) => { index: number } & Record<string, any>
}>()

const emit = defineEmits<{
  /** A drop in the list. `to` is the new index of the Row in `group`. */
  reorder: [key: Key, to: number]
}>()

if (isDev) {
  watch(() => props.group.label, (label) => {
    if (label) console.warn('[ListboxReorderRows] A Group with a label cannot reorder.')
  }, { immediate: true })
}

/**
 * The Options in the order that DragList shows them. DragList moves the dragged Option inside
 * this array during the drag, and `group` keeps the old order until the drop.
 * Shallow, so each Option stays the object of `group` and not a proxy of it. A new array for
 * each change of `group`, so no call spreads every Option as an argument.
 */
const dragOptions = shallowRef(shallowReactive<ListOption<any>[]>([]))
const optionKey = (option: ListOption<any>) => option.key

/**
 * Runs on each `dragend`, also after `move`. The Rows go back to the order of `group`: a host
 * that takes the move writes new Items in the same tick.
 */
function resetDragOptions() {
  dragOptions.value = shallowReactive([...props.group.options])
}

/** The Options in the order that they had when the drag started. `undefined` with no drag. */
let dragStartOptions: ListOption<any>[] | undefined

function onDragStart() {
  dragStartOptions = [...dragOptions.value]
}

function onDragEnd() {
  dragStartOptions = undefined
  resetDragOptions()
}

// DragList holds indexes in its list during a drag, so a change of the Items waits for the end.
watch(() => props.group, () => {
  if (!dragStartOptions) resetDragOptions()
}, { immediate: true })

/** A native drag does not scroll its container. */
useDragAutoScroll(() => props.scroller())

/**
 * The Items can change during the drag, and `to` is an index in `dragOptions`, which do not. So the
 * Row goes beside the Option that is next to it on the screen.
 */
function onDragMove(from: number, to: number) {
  const key = dragStartOptions?.[from]?.key
  const options = props.group.options
  if (key === undefined || !options.some(option => option.key === key)) return
  const others = options.filter(option => option.key !== key)
  const indexOf = (neighbor?: ListOption<any>) => others.findIndex(option => option.key === neighbor?.key)
  const above = indexOf(dragOptions.value[to - 1])
  const below = indexOf(dragOptions.value[to + 1])
  if (above !== -1) emit('reorder', key, above + 1)
  else if (below !== -1) emit('reorder', key, below)
}

/**
 * The window of `dragOptions` that a Virtual List renders. Without it, DragList renders all Rows.
 * An equal window keeps the object, so a scroll inside one Row does not render DragList again.
 */
const dragWindow = computed<{ offset: number, count: number } | undefined>((previous) => {
  if (!props.run) return undefined
  const { start, options } = props.run
  const isEqual = previous && previous.offset === start && previous.count === options.length
  return isEqual ? previous : { offset: start, count: options.length }
})

/**
 * The index in `dragOptions` of the Active Option for DragList to keep, or `-1` while it is in the
 * window or is not a Row of DragList. A number, so a move of the Active Option inside the window
 * does not render DragList again.
 */
const dragKeep = computed(() => {
  const window = dragWindow.value
  if (!window) return -1
  const index = props.activeIndex() - props.offset
  if (index < 0) return -1
  const isInWindow = index >= window.offset && index < window.offset + window.count
  return isInWindow ? -1 : index
})
</script>

<template>
  <div v-if="run?.before" aria-hidden="true" :style="{ height: `${run.before}px` }" />

  <!--
    The plain `div` elements of DragList have no role, so the Options stay owned by the
    listbox.
  -->
  <DragList
    :list="dragOptions"
    :visible="dragWindow"
    :keep="dragKeep"
    :item-key="optionKey"
    :group="listId"
    :handle="REORDER_HANDLE"
    data-slot="listbox-drag-list"
    @move="onDragMove"
    @dragstart="onDragStart"
    @dragend="onDragEnd"
  >
    <template #default="{ item: option, index }">
      <ListboxOption :option="option" reorderable v-bind="optionProps(offset + index, index, dragOptions.length)">
        <template #default="optionSlot">
          <slot name="option" v-bind="optionSlot" />
        </template>
      </ListboxOption>
    </template>
  </DragList>
</template>
