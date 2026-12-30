import type { MaybeRefOrGetter, ShallowRef } from 'vue'
import type { ListGroup, ListOption } from '~/composables/list/useOptionList'
import type { ScrollAlign } from '~/composables/list/useVirtualListScroll'

/**
 * The Rows that `ListboxView` draws. In a Virtual List these are the Rendered Rows; in any other
 * list they are all Rows. Terms in Title Case are defined in CONTEXT.md. DESIGN.md has the
 * reasons for fixed heights and for an engine of our own.
 */

export interface RowHeights {
  /** Height of each Option, in pixels. */
  optionHeight: number
  /** Height of each Group label, in pixels. */
  groupHeight: number
}

/**
 * The `virtual` prop of a host. `true` uses `DEFAULT_HEIGHTS` and the default overscan.
 * `overscan` is the number of Options rendered outside the view on each side. It counts Option
 * heights, so a range that crosses Group labels holds a few Rows less.
 */
export type VirtualProp = boolean | Partial<RowHeights & { overscan: number }>

/** The heights that `assets/css/components/select.css` gives a one-line Option and a Group label. */
export const DEFAULT_HEIGHTS: RowHeights = { optionHeight: 32, groupHeight: 28 }

/** `max-h-64` of `.select-list`. Used until the element has a height, and where no layout exists. */
const FALLBACK_VIEW_HEIGHT = 256

export function toRowHeights(virtual: VirtualProp | undefined): RowHeights | undefined {
  if (!virtual) return undefined
  if (virtual === true) return DEFAULT_HEIGHTS
  return {
    optionHeight: virtual.optionHeight ?? DEFAULT_HEIGHTS.optionHeight,
    groupHeight: virtual.groupHeight ?? DEFAULT_HEIGHTS.groupHeight,
  }
}

/** A run of consecutive rendered Options of one Group. */
export interface RenderedRun<T> {
  /** Index within Visible Options of the first Option of the run. */
  firstIndex: number
  /** Position within the Group of the first Option of the run, from 0. */
  start: number
  options: ListOption<T>[]
  /** Height of the Options of the Group between the previous run, or the label, and this run, in pixels. */
  before: number
}

/**
 * One Group with the Options of it that are rendered. A Group has two runs when it holds both
 * the Rows near the view and a kept Row far from them.
 */
export interface RenderedGroup<T> {
  group: ListGroup<T>
  /** Height of the Groups between the previous rendered Group and this one, in pixels. */
  gap: number
  runs: RenderedRun<T>[]
  /** Height of the Options of this Group after the last run, in pixels. */
  after: number
}

export interface RenderedRows<T> {
  groups: RenderedGroup<T>[]
  /** Height of the Groups before the rendered ones, in pixels. */
  before: number
  /** Height of the Groups after the rendered ones, in pixels. */
  after: number
}

export interface RowLayout {
  /** Index within Visible Options of each Group's first Option. */
  offsets: number[]
  /** Distance from the start of the list to each Group, in pixels. Empty without heights. */
  tops: number[]
  /** Height of all Rows, in pixels. */
  total: number
}

export function layoutRows(groups: ListGroup<any>[], heights?: RowHeights): RowLayout {
  const offsets: number[] = []
  const tops: number[] = []
  let offset = 0
  let top = 0
  for (const group of groups) {
    offsets.push(offset)
    offset += group.options.length
    if (!heights) continue
    tops.push(top)
    top += (group.label ? heights.groupHeight : 0) + group.options.length * heights.optionHeight
  }
  return { offsets, tops, total: top }
}

/** Index of the last entry of an ascending list that is not more than `value`. At least 0. */
function lastAtMost(sorted: number[], value: number) {
  let low = 0
  let high = sorted.length - 1
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if (sorted[middle]! <= value) low = middle
    else high = middle - 1
  }
  return low
}

/** Distance from the start of the list to the bottom of a Group, in pixels. */
function bottomOf(layout: RowLayout, groupIndex: number) {
  return layout.tops[groupIndex + 1] ?? layout.total
}

/**
 * Where the Option at `index` within Visible Options is, or `undefined` for an index outside
 * Visible Options.
 */
function optionPosition(groups: ListGroup<any>[], layout: RowLayout, heights: RowHeights, index: number) {
  if (index < 0) return
  const groupIndex = lastAtMost(layout.offsets, index)
  const group = groups[groupIndex]
  if (!group || index - layout.offsets[groupIndex]! >= group.options.length) return
  const labelHeight = group.label ? heights.groupHeight : 0
  const top = layout.tops[groupIndex]! + labelHeight + (index - layout.offsets[groupIndex]!) * heights.optionHeight
  return { top, labelHeight }
}

interface Slice {
  groupIndex: number
  /** Position within the Group of the first Option, from 0. */
  start: number
  /** Position within the Group after the last Option. */
  end: number
}

/**
 * The Options of each Group between two distances. A Group that has a Row in that range is
 * included with its label, also when the label is outside the range.
 */
function slicesBetween(groups: ListGroup<any>[], layout: RowLayout, heights: RowHeights, from: number, to: number) {
  const slices: Slice[] = []
  const { optionHeight, groupHeight } = heights
  for (let index = lastAtMost(layout.tops, from); index < groups.length && layout.tops[index]! < to; index++) {
    const group = groups[index]!
    const count = group.options.length
    // distance from the start of the list to the first Option of the Group
    const optionsTop = layout.tops[index]! + (group.label ? groupHeight : 0)
    const start = clamp(Math.floor((from - optionsTop) / optionHeight), 0, count)
    const end = clamp(Math.ceil((to - optionsTop) / optionHeight), start, count)
    slices.push({ groupIndex: index, start, end })
  }
  return slices
}

/**
 * The Rows between two distances from the start of the list, and the Option at `keep` when
 * it is outside them.
 *
 * A Group that has a Rendered Row is rendered with its label, also when the label is outside
 * the range. The label is `position: sticky`, and it names the Group for `aria-labelledby`.
 *
 * `keep` is for the Active Option. `aria-activedescendant` must name an element that is in the
 * document, and a scroll with the wheel can take the Active Option far from the view. `keep`
 * is an index within Visible Options, or `-1`.
 */
export function rowsBetween<T>(
  groups: ListGroup<T>[],
  layout: RowLayout,
  heights: RowHeights,
  from: number,
  to: number,
  keep = -1,
): RenderedRows<T> {
  const rendered: RenderedGroup<T>[] = []
  if (!groups.length) return { groups: rendered, before: 0, after: 0 }

  const { optionHeight } = heights
  const view = slicesBetween(groups, layout, heights, from, to)
  const kept = optionPosition(groups, layout, heights, keep)
  let slices = view
  if (kept && kept.top + optionHeight <= from)
    slices = [...slicesBetween(groups, layout, heights, kept.top, kept.top + optionHeight), ...view]
  else if (kept && kept.top >= to)
    slices = [...view, ...slicesBetween(groups, layout, heights, kept.top, kept.top + optionHeight)]

  if (!slices.length) return { groups: rendered, before: 0, after: layout.total }

  let current: RenderedGroup<T> | undefined
  let currentIndex = -1
  let renderedEnd = 0
  for (const slice of slices) {
    const group = groups[slice.groupIndex]!
    if (slice.groupIndex !== currentIndex) {
      if (current) current.after = (current.group.options.length - renderedEnd) * optionHeight
      const gap = current ? layout.tops[slice.groupIndex]! - bottomOf(layout, currentIndex) : 0
      current = { group, gap, runs: [], after: 0 }
      rendered.push(current)
      currentIndex = slice.groupIndex
      renderedEnd = 0
    }
    if (slice.end === slice.start) continue
    const last = current!.runs.at(-1)
    // the view and the kept Option can touch or share a Row of one Group
    if (last && slice.start <= renderedEnd) {
      if (slice.end > renderedEnd) {
        last.options = group.options.slice(last.start, slice.end)
        renderedEnd = slice.end
      }
      continue
    }
    current!.runs.push({
      firstIndex: layout.offsets[slice.groupIndex]! + slice.start,
      start: slice.start,
      options: group.options.slice(slice.start, slice.end),
      before: (slice.start - renderedEnd) * optionHeight,
    })
    renderedEnd = slice.end
  }
  if (current) current.after = (current.group.options.length - renderedEnd) * optionHeight

  return {
    groups: rendered,
    before: layout.tops[slices[0]!.groupIndex]!,
    after: layout.total - bottomOf(layout, currentIndex),
  }
}

export function useVirtualRows<T>(options: {
  groups: MaybeRefOrGetter<ListGroup<T>[]>
  /** No heights: the list is not a Virtual List, and all Rows are rendered. */
  heights: MaybeRefOrGetter<RowHeights | undefined>
  /** The number of Options rendered outside the view on each side. `undefined` uses the default. */
  overscan?: () => number | undefined
  /** The element that scrolls. */
  scroller: Readonly<ShallowRef<HTMLElement | null>>
  /** Index within Visible Options of an Option that stays rendered, or `-1`. */
  keep?: MaybeRefOrGetter<number>
  /** See `useVirtualListScroll`. */
  stickyBottom?: () => number
}) {
  const layout = computed(() => layoutRows(toValue(options.groups), toValue(options.heights)))
  const { rangeFrom, rangeTo, scrollToRow } = useVirtualListScroll({
    scroller: options.scroller,
    total: () => layout.value.total,
    fallbackHeight: FALLBACK_VIEW_HEIGHT,
    rowHeight: () => toValue(options.heights)?.optionHeight,
    overscan: options.overscan,
    stickyBottom: options.stickyBottom,
  })

  /**
   * The index of `keep` while its Option is outside the Rows near the view, else `-1`. A number,
   * so that a move of the Active Option inside the view does not build `rendered` again.
   */
  const keptIndex = computed(() => {
    const heights = toValue(options.heights)
    const index = toValue(options.keep) ?? -1
    if (!heights || index < 0) return -1
    const position = optionPosition(toValue(options.groups), layout.value, heights, index)
    if (!position) return -1
    const isNear = position.top + heights.optionHeight > rangeFrom.value && position.top < rangeTo.value
    return isNear ? -1 : index
  })

  const rendered = computed<RenderedRows<T>>(() => {
    const groups = toValue(options.groups)
    const heights = toValue(options.heights)
    if (!heights) {
      return {
        groups: groups.map((group, index) => ({
          group,
          gap: 0,
          runs: [{ firstIndex: layout.value.offsets[index]!, start: 0, options: group.options, before: 0 }],
          after: 0,
        })),
        before: 0,
        after: 0,
      }
    }
    return rowsBetween(groups, layout.value, heights, rangeFrom.value, rangeTo.value, keptIndex.value)
  })

  /**
   * Scrolls to show the Option.
   * @param index index within Visible Options
   */
  function scrollToIndex(index: number, align?: ScrollAlign) {
    const heights = toValue(options.heights)
    if (!heights) return
    const position = optionPosition(toValue(options.groups), layout.value, heights, index)
    if (!position) return
    // the sticky label of the Group is above its Options
    scrollToRow(position.top, heights.optionHeight, position.labelHeight, align)
  }

  return { rendered, scrollToIndex, scrollToRow }
}
