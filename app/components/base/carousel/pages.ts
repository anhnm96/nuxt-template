/** A drag of this many pixels leaves its page, also when that page is still the nearest one. */
const PAGE_DRAG = 40

export type ItemsPerPage = number | 'auto'

export interface SlideBox {
  /** Where the slide starts in the content. */
  start: number
  /** The scroll offset that puts the slide at the leading edge. It can be past the end of the scroll. */
  rest: number
  /** Where the slide ends in the content. */
  end: number
}

export interface CarouselPage {
  /** The index of its first slide. */
  first: number
  /** The scroll offset where the page rests. */
  offset: number
  /**
   * The same as `offset`, except for a slide that is wider than the carousel. The page can then rest at
   * each offset up to this one, so the user can see all of the slide.
   */
  lastOffset: number
}

export interface CarouselView {
  /** The largest scroll offset. */
  maxOffset: number
  width: number
  /** How far from the leading edge a slide can end and still be whole. */
  visibleEnd: number
}

/**
 * The browser gives the start of a slide, the content and the carousel in whole pixels, each half a
 * pixel out at most. Two sizes that are equal can therefore differ by this much.
 */
export const ROUNDING = 1.5

/** Whether two offsets are the same place. */
export const isSameOffset = (a: number, b: number) => Math.abs(a - b) <= ROUNDING

/**
 * The places where a carousel rests, in order. A page never holds more slides than fit, because a slide
 * that is cut on its page would be whole on no page. The last slides cannot reach the leading edge, so
 * pages that would rest at the same offset are one page.
 */
export function toPages(slides: readonly SlideBox[], itemsPerPage: ItemsPerPage, { maxOffset, visibleEnd }: CarouselView) {
  const pages: CarouselPage[] = []
  let first = 0
  while (first < slides.length) {
    const { rest, end } = slides[first]!
    const offset = clamp(rest, 0, maxOffset)
    const previous = pages.at(-1)
    if (!previous || offset - previous.offset > ROUNDING) pages.push({ first, offset, lastOffset: clamp(end - visibleEnd, offset, maxOffset) })

    const cut = slides.findIndex((slide, index) => index > first && slide.end > rest + visibleEnd + ROUNDING)
    const next = cut < 0 ? slides.length : cut
    first = itemsPerPage === 'auto' ? next : Math.min(next, first + Math.max(1, Math.floor(itemsPerPage)))
  }
  return pages
}

/** The page, from 1, that holds the slide. */
export function pageOfSlide(pages: readonly CarouselPage[], index: number) {
  return pages.findLastIndex(page => page.first <= index) + 1
}

/** The offset nearest to `offset` where the page can rest. */
export function restOn(page: CarouselPage, offset: number) {
  return clamp(offset, page.offset, page.lastOffset)
}

/** The page, from 1, that rests nearest to the offset. */
export function nearestPage(pages: readonly CarouselPage[], offset: number) {
  const distances = pages.map(page => Math.abs(restOn(page, offset) - offset))
  return distances.indexOf(Math.min(...distances)) + 1
}

/** The page, from 1, where a drag from one offset to another ends. */
export function pageAfterDrag(pages: readonly CarouselPage[], from: number, to: number) {
  const nearest = nearestPage(pages, to)
  const { offset, lastOffset } = pages[nearest - 1]!
  // In a slide that is wider than the carousel, a drag shows another part of the slide.
  const inWideSlide = to > offset && to < lastOffset
  const leaves = Math.abs(to - from) >= PAGE_DRAG && nearest === nearestPage(pages, from) && !inWideSlide
  return leaves ? clamp(nearest + Math.sign(to - from), 1, pages.length) : nearest
}

/** Whether the page shows all of the slide. A page also shows slides of the page before it, at the end of the scroll. */
export function showsSlide({ offset }: CarouselPage, { rest, end }: SlideBox, { visibleEnd }: CarouselView) {
  return rest >= offset - ROUNDING && end <= offset + visibleEnd + ROUNDING
}
