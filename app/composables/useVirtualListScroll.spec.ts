import { effectScope, nextTick, ref, shallowRef } from 'vue'
import { indexesBetween, rowTopIn, useVirtualListScroll } from './useVirtualListScroll'

describe('indexesBetween', () => {
  it('gives the rows that a range of distances touches', () => {
    expect(indexesBetween(100, 10, 25, 55)).toEqual({ first: 2, last: 5 })
  })

  it('stops at the first and the last row', () => {
    expect(indexesBetween(5, 10, -40, 400)).toEqual({ first: 0, last: 4 })
  })

  it('counts a row that ends at the range start as outside', () => {
    expect(indexesBetween(100, 10, 30, 40)).toEqual({ first: 3, last: 3 })
  })

  it('is empty without rows', () => {
    expect(indexesBetween(0, 10, 0, 100)).toEqual({ first: 0, last: -1 })
  })
})

describe('rowTopIn', () => {
  afterEach(() => document.body.replaceChildren())

  it('gives the distance from the start of the Rows, after the padding', () => {
    const scroller = document.createElement('div')
    const row = document.createElement('div')
    scroller.append(row)
    document.body.append(scroller)
    scroller.style.paddingTop = '4px'
    Object.defineProperty(row, 'offsetTop', { value: 604 })
    expect(rowTopIn(scroller, row)).toBe(600)
  })
})

describe('useVirtualListScroll', () => {
  const VIEW = 100
  const scopes: ReturnType<typeof effectScope>[] = []

  afterEach(() => {
    scopes.splice(0).forEach(scope => scope.stop())
    document.body.replaceChildren()
  })

  /** A scroller with a view of 100px, because the test DOM has no layout. */
  function setup(options: { total: number, padding?: string, stickyBottom?: number }) {
    const el = document.createElement('div')
    Object.defineProperty(el, 'clientHeight', { value: VIEW })
    if (options.padding) el.style.padding = options.padding
    document.body.append(el)
    const total = ref(options.total)
    const scope = effectScope()
    scopes.push(scope)
    const api = scope.run(() => useVirtualListScroll({
      scroller: shallowRef(el),
      total,
      fallbackHeight: 50,
      stickyBottom: options.stickyBottom === undefined ? undefined : () => options.stickyBottom!,
    }))!
    return { el, total, ...api }
  }

  it('keeps `top` within a list that becomes shorter before the `scroll` event', async () => {
    const { el, total, top } = setup({ total: 1000 })
    el.scrollTop = 900
    el.dispatchEvent(new Event('scroll'))
    expect(top.value).toBe(900)
    total.value = 500
    expect(top.value).toBe(500 - VIEW)
    await nextTick()
  })

  it('scrolls down to show a row, with the padding below it', () => {
    const { el, scrollToRow } = setup({ total: 1000, padding: '8px 0' })
    scrollToRow(200, 20)
    // the bottom of the row, its padding offset, and the bottom padding are in view
    expect(el.scrollTop).toBe(200 + 8 + 20 + 8 - VIEW)
  })

  it('scrolls up to show a row below a sticky element', () => {
    const { el, scrollToRow } = setup({ total: 1000, padding: '8px 0' })
    el.scrollTop = 500
    scrollToRow(300, 20, 30)
    expect(el.scrollTop).toBe(300 - 30)
  })

  it('scrolls down to show a row above a sticky element at the bottom', () => {
    const { el, scrollToRow } = setup({ total: 1000, padding: '8px 0', stickyBottom: 30 })
    scrollToRow(200, 20)
    // the element covers the bottom padding, so the padding does not count again
    expect(el.scrollTop).toBe(200 + 8 + 20 + 30 - VIEW)
  })

  it('scrolls to a row that a sticky element at the bottom hides', () => {
    const { el, scrollToRow } = setup({ total: 1000, stickyBottom: 30 })
    el.scrollTop = 100
    scrollToRow(160, 20)
    expect(el.scrollTop).toBe(160 + 20 + 30 - VIEW)
  })

  it('does not scroll to a row that is in view', () => {
    const { el, scrollToRow } = setup({ total: 1000 })
    el.scrollTop = 100
    scrollToRow(150, 20)
    expect(el.scrollTop).toBe(100)
  })
})
