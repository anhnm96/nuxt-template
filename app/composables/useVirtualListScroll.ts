import type { MaybeRefOrGetter, Ref } from 'vue'

/**
 * The part of a Virtual List that does not know its Rows: the scroll position, the height of the
 * view, the range of the Rows near the view, and the scroll to a Row. `ListboxView` and `Tree` build
 * their Rendered Rows on it. Terms in Title Case are defined in CONTEXT.md.
 */

/**
 * The Rows that a Virtual List renders outside the view on each side, so that a scroll does not
 * show a gap. The default of the `overscan` option of a host's `virtual` prop.
 */
const VIRTUAL_LIST_OVERSCAN = 4

/** The `overscan` of a host's `virtual` prop, or `undefined` for the default. */
export function overscanOf(virtual: boolean | { overscan?: number } | undefined) {
  return typeof virtual === 'object' ? virtual.overscan : undefined
}

/** Where `scrollToRow` puts a Row in the view. */
export type ScrollAlign = 'nearest' | 'center'

/** The first and the last index, inclusive, of fixed-height Rows between two distances. Empty when `last < first`. */
export function indexesBetween(count: number, rowHeight: number, from: number, to: number) {
  if (!count || rowHeight <= 0) return { first: 0, last: -1 }
  const first = clamp(Math.floor(from / rowHeight), 0, count - 1)
  const last = clamp(Math.ceil(to / rowHeight) - 1, first - 1, count - 1)
  return { first, last }
}

/**
 * The distance from the start of the Rows of `scroller` to `row`, in layout pixels, for
 * `scrollToRow`. `scroller` must be the `offsetParent` of `row`, so it must be positioned.
 *
 * Layout pixels and not a client rect: a transform that scales the popup while it opens
 * changes the rect and not `offsetTop`.
 */
export function rowTopIn(scroller: HTMLElement, row: HTMLElement) {
  return row.offsetTop - pixels(getComputedStyle(scroller).paddingTop)
}

export function useVirtualListScroll(options: {
  /** The element that scrolls. `null` reads nothing and observes nothing. */
  scroller: Readonly<Ref<HTMLElement | null>>
  /** The height of all Rows, in pixels. A change reads the scroller again. */
  total: MaybeRefOrGetter<number>
  /** The view height until the element has one, and where no layout exists. */
  fallbackHeight: number
  /** The step of `rangeFrom` and `rangeTo`: the height of an Option or of a row. `undefined` gives an empty range. */
  rowHeight?: () => number | undefined
  /** The number of Rows rendered outside the view on each side. `undefined` uses `VIRTUAL_LIST_OVERSCAN`. */
  overscan?: () => number | undefined
  /**
   * The height of a sticky element at the bottom of the view, such as a pinned Row. It hides the
   * Rows above it, and the padding below it. `scrollToRow` keeps a Row above it.
   */
  stickyBottom?: () => number
}) {
  const { scroller, fallbackHeight } = options

  const scrollTop = ref(0)
  const viewHeight = ref(fallbackHeight)

  function readScroller() {
    const el = scroller.value
    if (!el) return
    scrollTop.value = el.scrollTop
    viewHeight.value = el.clientHeight || fallbackHeight
  }
  useEventListener(scroller, 'scroll', readScroller, { passive: true })
  useResizeObserver(scroller, readScroller)
  // A list of another length, or another element, has another offset, and the browser
  // does not always send a `scroll` event for it.
  watch([() => toValue(options.total), scroller], readScroller, { flush: 'post' })

  /**
   * The distance from the start of the list to the top of the view. A shorter list makes the
   * browser decrease `scrollTop`, and the `scroll` event for that comes after the next render.
   */
  const top = computed(() => Math.min(scrollTop.value, Math.max(0, toValue(options.total) - viewHeight.value)))

  const overscanRows = () => Math.max(0, options.overscan?.() ?? VIRTUAL_LIST_OVERSCAN)

  /**
   * The distances of the Rows near the view, in whole `rowHeight` steps from the step at the top
   * of the view. Primitives, so that a scroll of less than one step does not build the Rendered
   * Rows again. The range counts one step more than the view, so it covers the view at every
   * `top` within that step.
   */
  const rangeFrom = computed(() => {
    const height = options.rowHeight?.()
    if (!height) return 0
    return (Math.floor(top.value / height) - overscanRows()) * height
  })
  const rangeTo = computed(() => {
    const height = options.rowHeight?.()
    if (!height) return 0
    return rangeFrom.value + (Math.ceil(viewHeight.value / height) + 1 + 2 * overscanRows()) * height
  })

  /**
   * Scrolls to show a Row. The Row can be one that is not rendered, so its position comes from
   * the layout.
   * @param rowTop distance from the start of the list to the Row
   * @param rowHeight height of the Row
   * @param stickyTop height of a sticky element at the top of the view, which hides the Rows below it
   * @param align `nearest` scrolls the smallest distance, as `scrollIntoView({ block: 'nearest' })`
   * does. `center` puts the Row in the middle of the part of the view between the sticky elements.
   */
  function scrollToRow(rowTop: number, rowHeight: number, stickyTop = 0, align: ScrollAlign = 'nearest') {
    const el = scroller.value
    if (!el) return
    // the Rows start after the padding of the element
    const style = getComputedStyle(el)
    const paddingTop = pixels(style.paddingTop)
    // a sticky element sticks at the padding and not at the edge, so it hides the padding too
    const hiddenTop = stickyTop ? stickyTop + paddingTop : 0
    // the element at the bottom covers the padding, as `stickyBottom` says
    const hiddenBottom = options.stickyBottom?.() || pixels(style.paddingBottom)
    // the element can have no height yet, for example in a popup that just opened
    const height = el.clientHeight || fallbackHeight
    // the browser clamps the value to the start and the end of the list
    if (align === 'center') el.scrollTop = rowTop + paddingTop + rowHeight / 2 - (height + hiddenTop - hiddenBottom) / 2
    else if (rowTop + paddingTop - hiddenTop < el.scrollTop) el.scrollTop = rowTop - stickyTop
    else if (rowTop + paddingTop + rowHeight > el.scrollTop + height - hiddenBottom)
      el.scrollTop = rowTop + paddingTop + rowHeight + hiddenBottom - height
    // the `scroll` event is later than the render that follows this call
    readScroller()
  }

  return { top, rangeFrom, rangeTo, scrollToRow }
}
