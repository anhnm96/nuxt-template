import type { CarouselPage, CarouselView, ItemsPerPage, SlideBox } from './pages'
import { ROUNDING, toPages } from './pages'

/** The length of a ring is a sum of measured sizes, and each one can be half a pixel out. */
const SLACK = 4

/** Slides that go round. See "An endless loop" in DESIGN.md. */
export interface CarouselRing {
  /** The index of the slide at the start of the scroll. The slides before it come after the last one. */
  first: number
  boxes: readonly SlideBox[]
  /** The pages for this `first`. An offset can be past the end of the scroll. */
  pages: CarouselPage[]
  /** The distance from a slide to the same slide, one time round. */
  length: number
  /**
   * The first and the last offset where the carousel looks like a part of an endless row. Past them, padding
   * shows where a slide would be.
   */
  minOffset: number
  maxOffset: number
}

const movePage = (page: CarouselPage, by: number) => ({ ...page, offset: page.offset + by, lastOffset: page.lastOffset + by })

/**
 * The ring of slides that were measured with slide `first` at the start. `undefined` when the slides are too
 * few: the next page must fit in the scroll together with the current one.
 */
export function toRing(boxes: readonly SlideBox[], itemsPerPage: ItemsPerPage, view: CarouselView, first: number): CarouselRing | undefined {
  if (boxes.length < 2) return
  const { start, end } = boxes[first]!
  const gap = boxes[(first + 1) % boxes.length]!.start - end
  const endOfRow = boxes.at(first - 1)!.end + gap
  const length = endOfRow - start

  // In the order of the document, so the pages hold the same slides for each `first`.
  const row = boxes.map((box, index) => {
    const by = index < first ? 0 : length
    return { start: box.start + by, rest: box.rest + by, end: box.end + by }
  })
  const pages = toPages(row, itemsPerPage, { ...view, maxOffset: Infinity })
  if (pages.length < 2) return
  const minOffset = Math.max(0, start - gap)
  const maxOffset = Math.min(view.maxOffset, endOfRow - view.width)
  const fits = pages.every(({ offset }, index) => {
    const next = pages[index + 1]?.offset ?? pages[0]!.offset + length
    return next - offset <= maxOffset - minOffset + SLACK
  })
  if (!fits) return

  return {
    first,
    boxes,
    pages: pages.map(page => page.first < first ? page : movePage(page, -length)),
    length,
    minOffset: Math.max(0, minOffset - SLACK),
    maxOffset: Math.min(view.maxOffset, maxOffset + SLACK),
  }
}

/** The pages, also one time round before and after, for a function that searches a row. */
export function pagesAround({ pages, length }: CarouselRing) {
  return [-length, 0, length].flatMap(by => pages.map(page => movePage(page, by)))
}

/**
 * The slide to put at the start, so that a move between two offsets has the most room at the two ends, and
 * how far the offsets then move. It starts a page, because the end of the ring must not cut a page.
 * `undefined` when the slide that is there now is as good.
 */
export function turnFor({ first, boxes, pages, length, minOffset, maxOffset }: CarouselRing, from: number, to: number) {
  const lowest = minOffset - SLACK
  function roomFrom(start: number) {
    // The slides that show now must stay in view. The end of the move can be out of the scroll.
    if (start < lowest || start > maxOffset + SLACK) return -Infinity
    const end = start + to - from
    return Math.min(start - minOffset, end - minOffset, maxOffset - start, maxOffset - end)
  }

  const turns = pages.map((page) => {
    const start = mod(from - boxes[page.first]!.start + boxes[first]!.start - lowest, length) + lowest
    return { first: page.first, shift: start - from, room: roomFrom(start) }
  })
  const best = turns.reduce((a, b) => b.room > a.room ? b : a)
  // Not from `turns`: `from` can be one time round away, and the same slide then needs a shift.
  const now = pages.some(page => page.first === first) ? roomFrom(from) : -Infinity
  // A small gain can come from rounding, and the ring would then turn back and forth.
  return best.room > now + SLACK ? best : undefined
}

/** The distance to go for `distance` in a ring: the short way, or the way that `heading` gives. */
export function wayRound(distance: number, length: number, heading?: 1 | -1) {
  if (heading) return distance * heading < -ROUNDING ? distance + heading * length : distance
  return Math.abs(distance) > length / 2 + SLACK ? distance - Math.sign(distance) * length : distance
}
