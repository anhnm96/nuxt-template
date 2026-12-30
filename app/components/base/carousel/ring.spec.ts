import { nearestPage, pageAfterDrag } from './pages'
import { pagesAround, toRing, turnFor, wayRound } from './ring'

/** Slides of `sizes` in a carousel of 300 with a gap of 10 and a padding, laid out from slide `first`. */
function ringOf(sizes: number[], first = 0, padding = 0) {
  const boxes = Array.from(sizes, () => ({ start: 0, rest: 0, end: 0 }))
  let start = padding
  for (let step = 0; step < sizes.length; step++) {
    const index = (first + step) % sizes.length
    boxes[index] = { start, rest: start - padding, end: start + sizes[index]! }
    start += sizes[index]! + 10
  }
  return toRing(boxes, 'auto', { maxOffset: start - 10 + padding - 300, width: 300, visibleEnd: 300 - padding }, first)
}

describe('toRing', () => {
  const sizes = [140, 140, 140, 140, 140]

  it('has the same pages for each slide at the start', () => {
    // The last page also shows the first slide.
    expect(ringOf(sizes)).toMatchObject({ length: 750, pages: [{ first: 0, offset: 0 }, { first: 2, offset: 300 }, { first: 4, offset: 600 }] })
    expect(ringOf(sizes, 2)).toMatchObject({ length: 750, pages: [{ first: 0, offset: 450 }, { first: 2, offset: 0 }, { first: 4, offset: 300 }] })
  })

  it('needs room for the next page', () => {
    expect(ringOf([300, 300])).toBeDefined()
    expect(ringOf([140, 140, 140])).toBeUndefined()
    expect(ringOf([300])).toBeUndefined()
    // All slides show.
    expect(ringOf([100, 100])).toBeUndefined()
  })

  it('does not take the padding for room', () => {
    // The slide before the page shows in the padding. A ring of 420 is too short: that slide would jump to the other side.
    expect(ringOf([130, 130, 130], 0, 80)).toBeUndefined()
    expect(ringOf([140, 140, 140], 0, 80)).toBeDefined()
    // The padding is not wider than the gap, so nothing can show in it.
    expect(ringOf([280, 280], 0, 10)).toBeDefined()
  })
})

it('finds the nearest page and the end of a drag past the end of the ring', () => {
  const ring = ringOf([300, 300, 300])!
  // The pages are at 0, 310 and 620, and again one time round of 930 before and after. Places 4 to 6 are the pages.
  const row = pagesAround(ring)
  expect([-160, -150, 770, 780].map(offset => nearestPage(row, offset))).toEqual([3, 4, 6, 7])
  expect([[620, 660], [0, -40]].map(([from, to]) => pageAfterDrag(row, from!, to!))).toEqual([7, 3])
  // One time round is another place, so the drag does not go to the page after it.
  expect(pageAfterDrag(row, 0, 930)).toBe(7)
})

describe('turnFor', () => {
  const ring = ringOf([140, 140, 140, 140, 140, 140])!

  it('puts slides on both sides of a carousel at rest', () => {
    expect(turnFor(ring, 0, 0)).toMatchObject({ first: 4, shift: 300 })
    expect(turnFor(ring, 300, 300)).toBeUndefined()
  })

  it('puts the end of a move in the scroll', () => {
    // The scroll ends at 590, so slide 3 at the start would leave 10 pixels.
    expect(turnFor(ring, 600, 900)).toMatchObject({ first: 4, shift: -600 })
    expect(turnFor(ring, 0, -300)).toMatchObject({ first: 4, shift: 300 })
  })

  it('keeps the slides that show in the padding', () => {
    // The end of slide 1 shows in the padding. The move ends past the scroll, but slide 2 at the start would hide slide 1.
    const padded = ringOf([140, 140, 140, 140, 140], 0, 80)!
    expect(turnFor(padded, 160, 620)).toBeUndefined()
  })

  it('moves the offsets one time round when the same slide stays at the start', () => {
    // The place before slide 1 is slide 2, where the scroll ends.
    expect(turnFor(ringOf([300, 300])!, -310, -310)).toMatchObject({ first: 0, shift: 620 })
  })

  it('gives the most room to a move that is too far for the scroll', () => {
    expect(turnFor(ring, 300, 1200)).toMatchObject({ first: 2, shift: -300 })
  })
})

it('finds the way round', () => {
  // The short way, and the direct one when both are the same.
  expect([100, 400, 500, 600, -600].map(distance => wayRound(distance, 1000))).toEqual([100, 400, 500, -400, 400])
  expect([[100, 1], [-100, 1], [100, -1], [-1, 1]].map(([distance, heading]) => wayRound(distance!, 1000, heading as 1))).toEqual([100, 900, -900, -1])
})
