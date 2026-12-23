<script setup lang="ts">
import type { RowHeights } from './useVirtualRows'
import type { ListGroup, ListOption } from '~/composables/useOptionList'
import type { ScrollAlign } from '~/composables/useVirtualListScroll'
import DragList from '../dnd/DragList.vue'
import { injectListboxContext, REORDER_HANDLE } from './context'
import ListboxOption from './ListboxOption.vue'
import { toRowHeights, useVirtualRows } from './useVirtualRows'

/**
 * The view of a listbox: Groups, Options, the empty state and the first-load state. `Listbox` and
 * each list of a `TransferList` show it in the page, and `Select` and `Autocomplete` in a Popover.
 *
 * Internal to those four hosts. A consumer uses `Listbox`.
 *
 * What it draws arrives as props and not through `ListboxContext`. `AutocompletePopup` must
 * be able to pass a frozen snapshot while it closes, and a view that read the list itself
 * could not be frozen from outside. See DESIGN.md.
 */
export type ListboxState = 'loading' | 'options' | 'empty'

/**
 * How a Row shows `aria-selected`. `tick` draws a check mark. `checkbox` draws a checkbox that
 * is only a picture of the state, as `Tree` does. A screen reader hears the same in both.
 * `none` is for a list whose Rows are actions: a Row has no `aria-selected` and no indicator.
 */
export type ListboxIndicator = 'tick' | 'checkbox' | 'none'

const props = defineProps<{
  /** The listbox id. The host's control names it in `aria-controls`. */
  id: string
  /**
   * The three states are ordered, not combined. A first load has nothing to report yet, so
   * the host must give it priority over `empty`.
   *
   * While `loading`, no element carries `id`. The host must then remove its `aria-controls`.
   */
  state: ListboxState
  /** Drawn while `state` is `options`. Rendering only — navigation stays flat. */
  groups: ListGroup<any>[]
  /** Names the listbox. Give this or `labelledBy`. */
  label?: string
  /**
   * The id of the element that names the listbox. The id of the control is a last resort, for a control
   * with no name: a browser then reads its content, which is its value. See `popupNameAttrs`.
   */
  labelledBy?: string
  multiselectable?: boolean
  /** Shown while `state` is `empty`. */
  emptyText?: string
  /** Passed to the `#empty` slot. */
  query?: string
  /** The host loads the next page. A row with a spinner shows at the end of the list. */
  loadingMore?: boolean
  /**
   * A Row after `groups` that stays pinned at the bottom of the list, also in the `empty`
   * state. It must be the last of the host's Visible Options. Its content is the `#trailing`
   * slot.
   */
  trailing?: ListOption<any> | null
  /** @defaultValue 'tick' */
  indicator?: ListboxIndicator
  /**
   * Only the check area of a Row checks it, and the host gives the rest of the Row another
   * action. `onOptionSelect` then gets the part of the Row that the user clicked. Use it with
   * `indicator="checkbox"`.
   */
  checkArea?: boolean
  /**
   * A drag from the element with `data-reorder-handle` in a Row moves the Row. On the drop, the
   * list emits `reorder` with the Key of the Row and its new index in its Group. Only the last Group
   * reorders. A Group before it is for a Row that stays at the top, such as the select-all Row. No
   * Group can have a label. See DESIGN.md, "Reorder by drag".
   */
  reorderable?: boolean
}>()

const emit = defineEmits<{ reorder: [key: Key, to: number] }>()

const { activeKey, virtual, setScrollToIndex, onEndReached, canLoadMore } = injectListboxContext()

if (isDev) {
  watch(() => props.reorderable && props.groups.some(group => group.label), (hasGroups) => {
    if (hasGroups) console.warn('[ListboxView] `reorderable` needs Groups with no label. The list cannot reorder labelled Groups.')
  }, { immediate: true })
}

const list = useTemplateRef('list')
/**
 * Set in a Virtual List only. An object in a template is a new object on each render of
 * the host, so equal heights keep the object, and the layout is not computed again.
 */
const heights = computed<RowHeights | undefined>((previous) => {
  const next = toRowHeights(virtual())
  const isEqual = previous && next
    && previous.optionHeight === next.optionHeight && previous.groupHeight === next.groupHeight
  return isEqual ? previous : next
})
/**
 * Built only in a Virtual List, one time for each list. `groups` can be a frozen snapshot, so
 * the index comes from it and not from the host's live list.
 */
const indexByKey = computed(() => {
  const map = new Map<Key, number>()
  if (!heights.value) return map
  let index = 0
  for (const group of props.groups) {
    for (const option of group.options) map.set(option.key, index++)
  }
  return map
})
const activeIndex = computed(() => activeKey.value === null ? -1 : indexByKey.value.get(activeKey.value) ?? -1)

/** The index of the trailing Row in the Visible Options: after every Option of `groups`. */
const trailingIndex = computed(() => props.groups.reduce((count, group) => count + group.options.length, 0))

const trailingEl = useTemplateRef('trailingEl')

const dragGroup = computed(() => props.reorderable ? props.groups.at(-1) : undefined)
/** The index in the Visible Options of the first Option that can reorder. */
const dragOffset = computed(() => trailingIndex.value - (dragGroup.value?.options.length ?? 0))

/**
 * The Options in the order that DragList shows them. DragList moves the dragged Option inside
 * this array during the drag, and the host's `groups` keep the old order until the drop.
 * Shallow, so each Option stays the object of `groups` and not a proxy of it. A new array for
 * each change of `groups`, so no call spreads every Option as an argument.
 */
const dragOptions = shallowRef(shallowReactive<ListOption<any>[]>([]))
const optionKey = (option: ListOption<any>) => option.key

/**
 * Runs on each `dragend`, also after `move`. The Rows go back to the order of `groups`: a host
 * that takes the move writes new `groups` in the same tick.
 */
function resetDragOptions() {
  dragOptions.value = shallowReactive([...dragGroup.value?.options ?? []])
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
watch(dragGroup, (group) => {
  // Without a group, DragList unmounts and no `dragend` arrives.
  if (!group) dragStartOptions = undefined
  if (!dragStartOptions) resetDragOptions()
}, { immediate: true })

/** A native drag does not scroll its container. */
useDragAutoScroll(() => props.reorderable ? list.value : null)

/**
 * The Items can change during the drag, and `to` is an index in `dragOptions`, which do not. So the
 * Row goes beside the Option that is next to it on the screen.
 */
function onDragMove(from: number, to: number) {
  const key = dragStartOptions?.[from]?.key
  const options = dragGroup.value?.options
  if (key === undefined || !options?.some(option => option.key === key)) return
  const others = options.filter(option => option.key !== key)
  const indexOf = (neighbor?: ListOption<any>) => others.findIndex(option => option.key === neighbor?.key)
  const above = indexOf(dragOptions.value[to - 1])
  const below = indexOf(dragOptions.value[to + 1])
  if (above !== -1) emit('reorder', key, above + 1)
  else if (below !== -1) emit('reorder', key, below)
}

const { rendered, scrollToIndex: scrollToVirtualIndex, scrollToRow } = useVirtualRows({
  groups: () => props.groups,
  heights,
  overscan: () => overscanOf(virtual()),
  scroller: list,
  // DragList keeps the Active Option of its own Rows, so those Rows stay one run.
  keep: () => dragGroup.value && activeIndex.value >= dragOffset.value ? -1 : activeIndex.value,
  // The trailing Row is pinned at the bottom, so it hides the Options behind it.
  stickyBottom: () => trailingEl.value?.offsetHeight ?? 0,
})

/**
 * The window of `dragOptions` that a Virtual List renders. Without it, DragList renders all Rows.
 * An equal window keeps the object, so a scroll inside one Row does not render DragList again.
 */
const dragWindow = computed<{ offset: number, count: number } | undefined>((previous) => {
  if (!dragGroup.value || !heights.value) return undefined
  const run = rendered.value.groups.find(({ group }) => group === dragGroup.value)?.runs[0]
  if (!run) return undefined
  const isEqual = previous && previous.offset === run.start && previous.count === run.options.length
  return isEqual ? previous : { offset: run.start, count: run.options.length }
})

/**
 * The index in `dragOptions` of the Active Option for DragList to keep, or `-1` while it is in the
 * window or is not a Row of DragList. A number, so a move of the Active Option inside the window
 * does not render DragList again.
 */
const dragKeep = computed(() => {
  const window = dragWindow.value
  const index = activeIndex.value - dragOffset.value
  if (!window || index < 0) return -1
  const isInWindow = index >= window.offset && index < window.offset + window.count
  return isInWindow ? -1 : index
})

function heightStyle(height: number) {
  return { height: `${height}px` }
}
/** In a Virtual List the height is inline, so the Row has the height that the layout counts with. */
const optionStyle = computed(() => heights.value && heightStyle(heights.value.optionHeight))
const labelStyle = computed(() => heights.value && heightStyle(heights.value.groupHeight))

/** The props that a Row has both inside and outside DragList. `index` is in the Visible Options. */
function optionProps(index: number, position: number, setSize: number) {
  return {
    'index': index,
    'indicator': props.indicator,
    'checkArea': props.checkArea,
    'style': optionStyle.value,
    'aria-posinset': heights.value ? position + 1 : undefined,
    'aria-setsize': heights.value ? setSize : undefined,
  }
}

/**
 * Nothing is focused in the list, so the browser does not show the Active Option by itself.
 *
 * Not `scrollIntoView`: it also scrolls the page and every other scrolling ancestor of the
 * popup. Both modes scroll only the list, through `scrollToRow`.
 * @param index index within Visible Options
 */
function showOption(index: number, align?: ScrollAlign) {
  if (heights.value) return scrollToVirtualIndex(index, align)
  // every Option is in the document, in the order of Visible Options
  const option = list.value?.querySelectorAll<HTMLElement>('[role="option"]')[index]
  if (!option) return
  // The label of the Group is sticky, so it can cover an Option that is in view.
  const label = option.parentElement!.querySelector<HTMLElement>(':scope > [data-slot="group-label"]')
  scrollToRow(rowTopIn(list.value!, option), option.offsetHeight, label?.offsetHeight ?? 0, align)
}

/** The last scroll to an Option, and the size and the place of the list after it. */
let lastScroll: { index: number, align?: ScrollAlign, top: number, height: number } | undefined

function scrollToIndex(index: number, align?: ScrollAlign) {
  const el = list.value
  // The trailing Row is pinned, so it is always in view.
  if (!el || (props.trailing && index >= trailingIndex.value)) return
  showOption(index, align)
  lastScroll = { index, align, top: el.scrollTop, height: el.clientHeight }
}
setScrollToIndex(scrollToIndex)

// The height can change after the scroll: a Popover limits its list only when it places it, and a phone
// keyboard or a rotation does so later. A user who scrolled since then stays where they are.
useResizeObserver(list, () => {
  const el = list.value
  if (!el || !lastScroll || el.clientHeight === lastScroll.height || el.scrollTop !== lastScroll.top) return
  scrollToIndex(lastScroll.index, lastScroll.align)
})

/** How near the end a scroll must come, in pixels, to load the next page: about 5 Rows. */
const END_DISTANCE = 160

/**
 * A scroll reaches the end, or a list is too short to scroll. Only the host knows whether there
 * is a next page and whether it loads it now, so this only reports. See `useListEnd`.
 */
function checkEnd(byUser: boolean) {
  const el = list.value
  if (!onEndReached || !canLoadMore?.() || !el || props.state !== 'options') return
  if (el.scrollTop + el.clientHeight >= el.scrollHeight - END_DISTANCE) onEndReached(byUser)
}
useEventListener(list, 'scroll', () => checkEnd(true), { passive: true })

/** The time of the last `wheel` event. A gesture sends many events and checks the end one time. */
let lastWheel = -Infinity
const WHEEL_GESTURE_GAP = 400
// A list at its end, or too short to scroll, sends no `scroll` for the wheel. Only the wheel can
// then ask again for a failed page.
useEventListener(list, 'wheel', (event: WheelEvent) => {
  const isNewGesture = event.timeStamp - lastWheel > WHEEL_GESTURE_GAP
  lastWheel = event.timeStamp
  if (isNewGesture && event.deltaY > 0) checkEnd(true)
}, { passive: true })
// A new page, a new Query or the first render can leave the end in view without a scroll. Not
// `rendered`: a Virtual List builds it again as the list scrolls, which the listener covers.
watch([() => props.groups, list], () => checkEnd(false), { flush: 'post' })
// A page or a Query that arrives while the host loads finds it busy. The end is checked again
// when the host can load: when the load settles, or when its `loading` prop becomes false.
watch(() => canLoadMore?.(), ready => ready && checkEnd(false), { flush: 'post' })
</script>

<template>
  <div v-if="state === 'loading'" class="relative grid min-h-24 place-items-center">
    <slot name="loading">
      <InnerLoading />
    </slot>
  </div>

  <div
    v-else
    :id="id"
    ref="list"
    role="listbox"
    class="select-list"
    :aria-label="label"
    :aria-labelledby="labelledBy"
    :aria-multiselectable="multiselectable || undefined"
    :aria-busy="loadingMore || undefined"
    :data-virtual="heights ? '' : undefined"
    data-slot="listbox"
  >
    <template v-if="state === 'options'">
      <!-- The spacers have the height of the Rows that a Virtual List does not render. -->
      <div v-if="rendered.before" aria-hidden="true" class="shrink-0" :style="heightStyle(rendered.before)" />

      <template v-for="{ group, gap, runs, after } in rendered.groups" :key="group.id">
        <div v-if="gap" aria-hidden="true" class="shrink-0" :style="heightStyle(gap)" />

        <div
          :role="group.label ? 'group' : undefined"
          :aria-labelledby="group.label ? group.id : undefined"
          :data-slot="group.label ? 'option-group' : undefined"
        >
          <!-- group label -->
          <div
            v-if="group.label"
            :id="group.id"
            aria-hidden="true"
            class="select-group-label"
            :style="labelStyle"
            data-slot="group-label"
          >
            <slot name="group" :group="group">
              {{ group.label }}
            </slot>
          </div>

          <!-- The Group has one run: DragList keeps the Active Option. -->
          <template v-if="group === dragGroup && runs[0]">
            <div v-if="runs[0].before" aria-hidden="true" :style="heightStyle(runs[0].before)" />

            <!--
              The plain `div` elements of DragList have no role, so the Options stay owned by the
              listbox.
            -->
            <DragList
              :list="dragOptions"
              :visible="dragWindow"
              :keep="dragKeep"
              :item-key="optionKey"
              :group="id"
              :handle="REORDER_HANDLE"
              data-slot="listbox-drag-list"
              @move="onDragMove"
              @dragstart="onDragStart"
              @dragend="onDragEnd"
            >
              <template #default="{ item: option, index }">
                <ListboxOption :option="option" reorderable v-bind="optionProps(dragOffset + index, index, dragOptions.length)">
                  <template #default="optionSlot">
                    <slot name="option" v-bind="optionSlot" />
                  </template>
                </ListboxOption>
              </template>
            </DragList>
          </template>

          <!-- A key by position: a key by `start` would mount the Rows again on each scroll. -->
          <template v-for="(run, runIndex) in runs" v-else :key="runIndex">
            <div v-if="run.before" aria-hidden="true" :style="heightStyle(run.before)" />

            <!--
              options. `aria-posinset` and `aria-setsize`: a screen reader counts the Options in
              the document, and a Virtual List has only some of them there.
            -->
            <ListboxOption
              v-for="(option, optionIndex) in run.options"
              :key="option.key"
              :option="option"
              v-bind="optionProps(run.firstIndex + optionIndex, run.start + optionIndex, group.options.length)"
            >
              <template #default="optionSlot">
                <slot name="option" v-bind="optionSlot" />
              </template>
            </ListboxOption>
          </template>

          <div v-if="after" aria-hidden="true" :style="heightStyle(after)" />
        </div>
      </template>

      <div v-if="rendered.after" aria-hidden="true" class="shrink-0" :style="heightStyle(rendered.after)" />

      <!-- loading more -->
      <div
        v-if="loadingMore"
        role="presentation"
        class="grid shrink-0 place-items-center py-2 text-muted initial:text-sm"
        data-slot="listbox-loading-more"
      >
        <Spinner />
      </div>
    </template>

    <div v-else class="px-2 py-3 text-center text-muted initial:text-sm" role="presentation">
      <slot name="empty" :query="query ?? ''">
        {{ emptyText }}
      </slot>
    </div>

    <!-- trailing -->
    <div v-if="trailing" ref="trailingEl" class="select-trailing" data-slot="listbox-trailing">
      <ListboxOption :option="trailing" :index="trailingIndex">
        <template #default="optionSlot">
          <slot name="trailing" v-bind="optionSlot" />
        </template>
      </ListboxOption>
    </div>
  </div>
</template>
