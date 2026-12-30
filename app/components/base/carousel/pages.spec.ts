import type { ItemsPerPage } from './pages'
import { nearestPage, pageAfterDrag, pageOfSlide, showsSlide, toPages } from './pages'

/** Slides in a row from offset 0. */
function row(sizes: number[], gap = 0) {
  let start = 0
  return sizes.map((size) => {
    const box = { start, rest: start, end: start + size }
    start += size + gap
    return box
  })
}

function pagesOf(sizes: number[], view: number, itemsPerPage: ItemsPerPage, gap = 0) {
  const slides = row(sizes, gap)
  return toPages(slides, itemsPerPage, { maxOffset: Math.max(0, slides.at(-1)!.end - view), width: view, visibleEnd: view })
}

const seven = Array.from<number>({ length: 7 }).fill(100)

describe('toPages', () => {
  it('puts the whole slides that fit on a page with `auto`', () => {
    expect(pagesOf(seven, 300, 'auto')).toEqual([
      { first: 0, offset: 0, lastOffset: 0 },
      { first: 3, offset: 300, lastOffset: 300 },
      { first: 6, offset: 400, lastOffset: 400 },
    ])
    // Two and a half fit.
    expect(pagesOf(seven, 250, 'auto').map(page => page.first)).toEqual([0, 2, 4, 6])
  })

  it('counts the gap between the slides', () => {
    expect(pagesOf(seven, 319, 'auto', 10).map(page => page.first)).toEqual([0, 3, 6])
    expect(pagesOf(seven, 315, 'auto', 10).map(page => page.first)).toEqual([0, 2, 4, 6])
  })

  it('has a page for a slide that is wider than the carousel, and shows all of it', () => {
    expect(pagesOf([500, 500], 300, 'auto')).toEqual([{ first: 0, offset: 0, lastOffset: 200 }, { first: 1, offset: 500, lastOffset: 700 }])
  })

  it('reads slides of different widths', () => {
    expect(pagesOf([100, 200, 300, 50, 50], 300, 'auto').map(page => page.first)).toEqual([0, 2, 3])
  })

  it('joins the pages that rest at the end of the scroll', () => {
    expect(pagesOf(seven, 300, 1)).toHaveLength(5)
    expect(pagesOf(seven, 300, 1).at(-1)).toMatchObject({ first: 4, offset: 400 })
    // All slides show.
    expect(pagesOf(seven, 700, 1)).toHaveLength(1)
    // The browser rounds the start of a slide and the end of the scroll, so the same place can differ by 1px.
    expect(toPages(row([166, 167, 166, 167]), 1, { maxOffset: 167, width: 499, visibleEnd: 499 })).toHaveLength(2)
  })

  it('takes a fixed number, at least 1 and at most the slides that fit', () => {
    expect(pagesOf(seven, 300, 2).map(page => page.first)).toEqual([0, 2, 4])
    expect(pagesOf(seven, 300, 0)).toHaveLength(5)
    expect(pagesOf(seven, 100, 3)).toHaveLength(7)
  })

  it('has no page without slides', () => {
    expect(toPages([], 'auto', { maxOffset: 0, width: 300, visibleEnd: 300 })).toEqual([])
  })
})

it('finds the page of a slide, also of one that a joined page holds', () => {
  const pages = pagesOf(seven, 300, 1)
  expect([0, 3, 4, 6].map(index => pageOfSlide(pages, index))).toEqual([1, 4, 5, 5])
})

it('finds the nearest page', () => {
  const pages = pagesOf(seven, 300, 'auto')
  expect([-20, 149, 151, 349, 351, 900].map(offset => nearestPage(pages, offset))).toEqual([1, 1, 2, 2, 3, 3])
  // The first slide shows at each offset from 0 to 200.
  expect([200, 340, 360].map(offset => nearestPage(pagesOf([500, 500], 300, 'auto'), offset))).toEqual([1, 1, 2])
})

it('finds the page where a drag ends', () => {
  const pages = pagesOf(seven, 300, 'auto')
  // A short drag, one that leaves its page, one to the middle of the next page, and one past the end.
  expect([[0, 39], [0, 40], [300, 260], [0, 160], [400, 440]].map(([from, to]) => pageAfterDrag(pages, from!, to!))).toEqual([1, 2, 1, 2, 3])
  // The two slides rest from 0 to 200 and from 500 to 700.
  expect([[0, 100], [0, 200], [100, 240], [500, 700]].map(([from, to]) => pageAfterDrag(pagesOf([500, 500], 300, 'auto'), from!, to!))).toEqual([1, 2, 2, 2])
})

it('knows the slides that a page shows whole', () => {
  const view = { maxOffset: 400, width: 300, visibleEnd: 300 }
  const last = pagesOf(seven, 300, 'auto').at(-1)!
  // The last page starts with slide 6, and also shows 4 and 5.
  expect(row(seven).map(slide => showsSlide(last, slide, view))).toEqual([false, false, false, false, true, true, true])
})
