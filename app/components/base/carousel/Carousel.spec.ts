import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { mountGlobal } from '../../../../tests/utils/mountGlobal'
import Carousel from './Carousel.vue'
import CarouselIndicators from './CarouselIndicators.vue'
import CarouselItem from './CarouselItem.vue'
import CarouselNext from './CarouselNext.vue'
import CarouselPlayToggle from './CarouselPlayToggle.vue'
import CarouselPrev from './CarouselPrev.vue'
import CarouselViewport from './CarouselViewport.vue'

let slideWidth = 100
let viewWidth = 300
let isRtl = false
let reducedMotion = false
/** With `false`, a smooth scroll starts and does not arrive. */
let smoothArrives = true
let scrolls: ScrollToOptions[] = []
let resizeObservers: (() => void)[] = []

const isShown = (el: Element) => (el as HTMLElement).style.display !== 'none'
/** The slides that show, in the order of CSS `order`. */
const laidOut = (viewport: Element) => (Array.from(viewport.children) as HTMLElement[]).filter(isShown).sort((a, b) => Number(a.style.order) - Number(b.style.order))

const rowWidth = (slides: HTMLElement[]) => slides.reduce((sum, slide) => sum + slide.offsetWidth, 0)

/**
 * The test DOM has no layout. These give one: slides in a row, in a viewport of `viewWidth`. A slide has the
 * width in its style, or `slideWidth`.
 */
const layout: Record<string, (this: HTMLElement) => number> = {
  clientWidth: () => viewWidth,
  offsetWidth() {
    return isShown(this) ? pixels(this.style.width) || slideWidth : 0
  },
  offsetLeft() {
    const slides = laidOut(this.parentElement!)
    const start = rowWidth(slides.slice(0, slides.indexOf(this)))
    return isRtl ? viewWidth - start - this.offsetWidth : start
  },
  scrollWidth() {
    return Math.max(viewWidth, rowWidth(laidOut(this)))
  },
}

enableAutoUnmount(afterEach)

beforeEach(() => {
  slideWidth = 100
  viewWidth = 300
  isRtl = false
  reducedMotion = false
  smoothArrives = true
  scrolls = []
  resizeObservers = []
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) {
      resizeObservers.push(callback)
    }

    observe() {}
    unobserve() {}
    disconnect() {}
  })
  for (const [name, get] of Object.entries(layout)) vi.spyOn(HTMLElement.prototype, name as 'clientWidth', 'get').mockImplementation(get)
  vi.spyOn(HTMLElement.prototype, 'scrollTo').mockImplementation(function (this: HTMLElement, options?: ScrollToOptions | number) {
    const { left, behavior } = options as ScrollToOptions
    scrolls.push(options as ScrollToOptions)
    if (smoothArrives || behavior === 'instant') this.scrollLeft = left!
  })
  const realMatchMedia = window.matchMedia.bind(window)
  vi.spyOn(window, 'matchMedia').mockImplementation((query) => {
    const list = realMatchMedia(query)
    if (query.includes('prefers-reduced-motion')) Object.defineProperty(list, 'matches', { value: reducedMotion })
    return list
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** Changes the width of the viewport and runs the observers. With 0, the carousel is not rendered. */
async function resize(width: number) {
  viewWidth = width
  resizeObservers.forEach(callback => callback())
  await flushPromises()
}

async function mountCarousel(props: Record<string, unknown> = {}, count = 7) {
  const wrapper = mount({
    components: { Carousel, CarouselIndicators, CarouselItem, CarouselNext, CarouselPlayToggle, CarouselPrev, CarouselViewport },
    data: () => ({ ids: Array.from({ length: count }, (_, index) => index + 1), hidden: -1, shown: true, props: { 'aria-label': 'Photos', ...props } }),
    template: `
      <Carousel v-slot="{ page, pageCount, canPrev, canNext, goTo }" v-bind="props">
        <CarouselPlayToggle />
        <CarouselPrev /><CarouselNext />
        <CarouselViewport v-if="shown">
          <CarouselItem v-for="id in ids" :key="id" v-show="id !== hidden">
            <a href="#" class="link">{{ id }}</a><input class="field"><b draggable="true" class="source" />
          </CarouselItem>
        </CarouselViewport>
        <CarouselIndicators />
        <output>{{ page }}/{{ pageCount }} {{ canPrev }} {{ canNext }}</output>
        <button class="far" @click="goTo(99)" />
      </Carousel>`,
  }, { attachTo: document.body, global: { ...mountGlobal(), stubs: { Icon: true } } })
  await flushPromises()
  const slot = (name: string) => wrapper.find<HTMLElement>(`[data-slot="carousel-${name}"]`)
  const viewport = slot('viewport')
  return {
    wrapper,
    viewport,
    slot,
    state: () => wrapper.get('output').text(),
    /** The parent changes its data in one tick. */
    set: async (data: Record<string, unknown>) => {
      await wrapper.setData(data)
      await flushPromises()
    },
    press: async (name: string, index = 0) => {
      await wrapper.findAll(`[data-slot="carousel-${name}"]`)[index]!.trigger('click')
      await flushPromises()
    },
    /** The user scrolls the element to an offset, and the scroll stops there. */
    scroll: async (offset: number) => {
      viewport.element.scrollLeft = offset
      viewport.element.dispatchEvent(new Event('scroll'))
      await flushPromises()
      viewport.element.dispatchEvent(new Event('scrollend'))
      await flushPromises()
    },
    /** A finger goes down or up on `target`. `others` are the elements under the fingers that stay down. */
    touch: (type: 'touchstart' | 'touchend', target: Element = viewport.element, others: Element[] = []) => {
      const touches = [...type === 'touchstart' ? [target] : [], ...others].map(element => ({ target: element }))
      target.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), { touches }))
    },
    drag: async (from: number, to: number, target: Element = viewport.element) => {
      target.dispatchEvent(pointer('pointerdown', from))
      window.dispatchEvent(pointer('pointermove', to))
      window.dispatchEvent(pointer('pointerup', to))
      await flushPromises()
    },
  }
}

function pointer(type: string, clientX: number, pointerType = 'mouse', clientY = 0) {
  return new PointerEvent(type, { clientX, clientY, pointerId: 1, pointerType, button: 0, buttons: type === 'pointerup' ? 0 : 1, bubbles: true, cancelable: true })
}

describe('pages', () => {
  it('moves by the slides that fit, and stops at the two ends', async () => {
    const { state, press, slot, viewport } = await mountCarousel()
    expect(state()).toBe('1/3 false true')
    expect(slot('prev').attributes('aria-disabled')).toBe('true')

    await press('next')
    expect(state()).toBe('2/3 true true')
    expect(viewport.element.scrollLeft).toBe(300)
    await press('next')
    await press('next')
    expect(state()).toBe('3/3 true false')
    expect(viewport.element.scrollLeft).toBe(400)
    // Still focusable, so a press that reaches the end keeps the focus.
    expect(slot('next').attributes('aria-disabled')).toBe('true')
    expect(slot('next').attributes('disabled')).toBeUndefined()
    await press('prev')
    expect(state()).toBe('2/3 true true')
  })

  it('goes round with `repeat`', async () => {
    const { state, press } = await mountCarousel({ repeat: true })
    expect(state()).toBe('1/3 true true')
    await press('prev')
    expect(state()).toBe('3/3 true true')
    await press('next')
    expect(state()).toBe('1/3 true true')
  })

  it('scrolls back past the slides with `repeat` when they are too few to go round', async () => {
    // 350 of 400 show, so slide 2 cannot reach the start with slide 1 after slide 4.
    viewWidth = 350
    const { state, press, viewport } = await mountCarousel({ repeat: true }, 4)
    expect(state()).toBe('1/2 true true')
    await press('next')
    expect(viewport.element.scrollLeft).toBe(50)
    await press('next')
    expect(state()).toBe('1/2 true true')
    expect(viewport.element.scrollLeft).toBe(0)
  })

  it('has no move when all slides show', async () => {
    const { state, slot } = await mountCarousel({ repeat: true }, 3)
    expect(state()).toBe('1/1 false false')
    expect(slot('indicators').exists()).toBe(false)
  })

  it('takes `itemsPerPage`, and measures again when it changes', async () => {
    const { set, state } = await mountCarousel({ itemsPerPage: 1 })
    expect(state()).toBe('1/5 false true')
    await set({ props: { itemsPerPage: 2 } })
    expect(state()).toBe('1/3 false true')
  })

  it('snaps only at the first slide of each page', async () => {
    const { wrapper } = await mountCarousel()
    const snaps = wrapper.findAll('[data-slot="carousel-item"]').map(item => item.attributes('data-snap') !== undefined)
    expect(snaps).toEqual([true, false, false, true, false, false, true])
  })

  it('has an indicator for each page', async () => {
    const { wrapper, state } = await mountCarousel()
    const indicators = wrapper.findAll('[data-slot="carousel-indicator"]')
    expect(indicators.map(el => el.attributes('aria-label'))).toEqual(['Page 1 of 3', 'Page 2 of 3', 'Page 3 of 3'])
    await indicators[2]!.trigger('click')
    expect(state()).toBe('3/3 true false')
    expect(indicators.map(el => el.attributes('aria-current'))).toEqual([undefined, undefined, 'true'])
  })
})

describe('`v-model:page`', () => {
  it('starts at the page, with no animation', async () => {
    const { viewport } = await mountCarousel({ page: 2 })
    expect(viewport.element.scrollLeft).toBe(300)
    expect(scrolls.map(scroll => scroll.behavior)).toEqual(['instant'])
  })

  it('reports a move, and follows the parent', async () => {
    const onPage = vi.fn()
    const { set, press, viewport } = await mountCarousel({ 'page': 1, 'onUpdate:page': onPage })
    await press('next')
    expect(onPage.mock.calls).toEqual([[2]])
    // This parent did not take the page.
    expect(viewport.element.scrollLeft).toBe(0)

    await set({ props: { page: 3 } })
    expect(viewport.element.scrollLeft).toBe(400)
  })

  it('scrolls back when the parent refuses the page that the user scrolled to', async () => {
    const { scroll, state, viewport } = await mountCarousel({ 'page': 1, 'onUpdate:page': () => {} })
    await scroll(300)
    expect(state()).toBe('1/3 false true')
    expect(viewport.element.scrollLeft).toBe(0)
  })

  it('limits the page to the pages that exist', async () => {
    const { wrapper, set, state } = await mountCarousel({ page: 9 })
    expect(state()).toBe('3/3 true false')
    await set({ props: { page: -1 } })
    expect(state()).toBe('1/3 false true')
    await wrapper.get('.far').trigger('click')
    expect(state()).toBe('3/3 true false')
  })

  it('takes a page together with another `itemsPerPage`', async () => {
    const onPage = vi.fn()
    const { set, state } = await mountCarousel({ 'page': 1, 'itemsPerPage': 3, 'onUpdate:page': onPage })
    await set({ props: { page: 3, itemsPerPage: 1 } })
    expect(state()).toBe('3/5 true true')
    expect(onPage).not.toHaveBeenCalled()
  })

  it('takes a page together with its new slides and another `itemsPerPage`', async () => {
    const onPage = vi.fn()
    const { set, state } = await mountCarousel({ 'itemsPerPage': 3, 'page': 1, 'onUpdate:page': onPage })
    await set({ ids: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], props: { itemsPerPage: 1, page: 9 } })
    expect(state()).toBe('9/10 true true')
    expect(onPage).not.toHaveBeenCalled()
  })

  it('takes a page together with its new slide', async () => {
    const onPage = vi.fn()
    const { set, state } = await mountCarousel({ 'page': 1, 'itemsPerPage': 1, 'onUpdate:page': onPage })
    await set({ ids: [1, 2, 3, 4, 5, 6, 7, 8], props: { page: 6 } })
    expect(state()).toBe('6/6 true false')
    expect(onPage).not.toHaveBeenCalled()
  })

  it('keeps the page for slides that load later', async () => {
    const { set, state } = await mountCarousel({ page: 2 }, 0)
    expect(state()).toBe('2/0 false false')
    await set({ ids: [1, 2, 3, 4, 5, 6, 7] })
    expect(state()).toBe('2/3 true true')
  })
})

describe('changes of the slides and the size', () => {
  it('keeps its slide in view when slides come before it', async () => {
    const { set, state, press, viewport } = await mountCarousel({ itemsPerPage: 1 })
    await press('next')
    await set({ ids: [0, 1, 2, 3, 4, 5, 6, 7] })
    expect(state()).toBe('3/6 true true')
    expect(viewport.element.scrollLeft).toBe(200)
  })

  it('follows a new order of the same slides', async () => {
    const { wrapper, set, state, press } = await mountCarousel({ itemsPerPage: 1 })
    await press('next')
    await set({ ids: [2, 1, 3, 4, 5, 6, 7] })
    expect(state()).toBe('1/5 false true')
    expect(wrapper.findAll('[data-slot="carousel-item"]')[0]!.attributes('aria-label')).toBe('1 of 7')
  })

  it('goes to a page that exists when its slide is gone, and to the first one when all are gone', async () => {
    const { set, state } = await mountCarousel({ page: 3 })
    await set({ ids: [1, 2, 3, 4] })
    expect(state()).toBe('2/2 true false')
    await set({ ids: [] })
    expect(state()).toBe('1/0 false false')
  })

  it('returns to the same slide after a resize and back', async () => {
    const { state, press, scroll, viewport } = await mountCarousel()
    await press('next')
    await scroll(300)
    // A resize scrolls the element before its observer runs. `settle` then measures first.
    viewWidth = 200
    await scroll(390)
    expect(state()).toBe('2/4 true true')
    expect(viewport.element.scrollLeft).toBe(200)
    // The scroll to that page ends too. Its first slide is not the one that the user chose.
    await scroll(200)
    viewWidth = 300
    await scroll(200)
    expect(state()).toBe('2/3 true true')
    expect(viewport.element.scrollLeft).toBe(300)
  })

  it('shows its page again after it was not rendered', async () => {
    const { wrapper, set, state, press, slot, viewport } = await mountCarousel()
    await press('next')
    await resize(0)
    // The browser can lose the scroll of an element that has no size.
    viewport.element.scrollLeft = 0
    await resize(300)
    expect(viewport.element.scrollLeft).toBe(300)

    await wrapper.setData({ shown: false })
    await set({ shown: true })
    expect(state()).toBe('2/3 true true')
    expect(slot('viewport').element.scrollLeft).toBe(300)
  })

  it('takes a page that the parent writes while it is not rendered', async () => {
    const { wrapper, state, viewport } = await mountCarousel({ page: 1 })
    await resize(0)
    await wrapper.setData({ props: { page: 9 } })
    await resize(300)
    expect(state()).toBe('3/3 true false')
    expect(viewport.element.scrollLeft).toBe(400)
  })

  it('does not go back when the slides change during a scroll of the user', async () => {
    const { set, state, scroll, viewport } = await mountCarousel()
    viewport.element.scrollLeft = 290
    viewport.element.dispatchEvent(new Event('scroll'))
    await set({ ids: [0, 1, 2, 3, 4, 5, 6, 7, 8] })
    expect(viewport.element.scrollLeft).toBe(290)
    await scroll(310)
    expect(state()).toBe('2/3 true true')
    expect(viewport.element.scrollLeft).toBe(300)
  })

  it('leaves out a hidden slide', async () => {
    const { wrapper, state, scroll } = await mountCarousel({ itemsPerPage: 1 })
    await wrapper.setData({ hidden: 1 })
    await scroll(0)
    expect(state()).toBe('1/4 false true')
    expect(wrapper.findAll('[data-slot="carousel-item"]')[1]!.attributes('aria-label')).toBe('1 of 6')
  })

  it('keeps its pages while it is not rendered', async () => {
    const { state, scroll, press } = await mountCarousel()
    await press('next')
    viewWidth = 0
    await scroll(300)
    expect(state()).toBe('2/3 true true')
  })
})

describe('scroll', () => {
  it('reads the page from the offset where a scroll stops', async () => {
    const { state, scroll, viewport } = await mountCarousel()
    await scroll(290)
    expect(state()).toBe('2/3 true true')
    // The browser can stop beside a page, for example when the focus moves.
    expect(viewport.element.scrollLeft).toBe(300)
  })

  it('does not take the `scrollend` of the last move for the end of the next one', async () => {
    vi.useFakeTimers()
    const { state, press, viewport, scroll } = await mountCarousel()
    await press('next')
    smoothArrives = false
    // The first scroll is at its end, but its `scrollend` comes after this press.
    await press('next')
    viewport.element.dispatchEvent(new Event('scrollend'))
    await vi.advanceTimersByTimeAsync(100)
    viewport.element.scrollLeft = 350
    viewport.element.dispatchEvent(new Event('scroll'))
    await vi.advanceTimersByTimeAsync(200)
    expect(state()).toBe('3/3 true false')
    await scroll(400)
    expect(state()).toBe('3/3 true false')
  })

  it('follows a wheel that stops a move at once', async () => {
    const { state, press, viewport, scroll } = await mountCarousel()
    smoothArrives = false
    await press('next')
    viewport.element.dispatchEvent(new WheelEvent('wheel', { deltaX: -100 }))
    await scroll(0)
    expect(state()).toBe('1/3 false true')
  })

  it('waits for the finger to lift', async () => {
    vi.useFakeTimers()
    const { state, scroll, touch } = await mountCarousel()
    touch('touchstart')
    await scroll(290)
    expect(state()).toBe('1/3 false true')
    touch('touchend')
    await vi.advanceTimersByTimeAsync(200)
    expect(state()).toBe('2/3 true true')
  })

  it('does not wait for a finger outside the carousel', async () => {
    vi.useFakeTimers()
    const { state, scroll, touch, viewport, press } = await mountCarousel()
    touch('touchstart', viewport.element, [document.body])
    await scroll(290)
    touch('touchend', viewport.element, [document.body])
    await vi.advanceTimersByTimeAsync(200)
    expect(state()).toBe('2/3 true true')
    await press('next')
    expect(viewport.element.scrollLeft).toBe(400)
  })

  it('sees the finger lift from a slide that is gone', async () => {
    const { wrapper, set, touch, viewport, press } = await mountCarousel()
    const link = wrapper.get('.link').element
    touch('touchstart', link)
    await set({ ids: [2, 3, 4, 5, 6, 7, 8] })
    touch('touchend', link)
    await press('next')
    expect(viewport.element.scrollLeft).toBe(300)
  })

  it('stays inside a slide that is wider than the carousel', async () => {
    viewWidth = 60
    const { state, scroll, viewport } = await mountCarousel({}, 3)
    for (const [offset, page] of [[30, 1], [40, 1], [120, 2], [240, 3]] as const) {
      await scroll(offset)
      expect(state()).toMatch(new RegExp(`^${page}/3`))
      expect(viewport.element.scrollLeft).toBe(offset)
    }
    // Between two slides it goes to the nearest one.
    await scroll(150)
    expect(viewport.element.scrollLeft).toBe(140)
  })

  it('shows the rest of a slide that is wider than the carousel before a control leaves it', async () => {
    viewWidth = 60
    const { state, press, viewport } = await mountCarousel({}, 2)
    const seen = []
    for (let count = 0; count < 4; count++) {
      await viewport.trigger('keydown', { key: 'ArrowRight' })
      seen.push(`${viewport.element.scrollLeft}: ${state()}`)
    }
    expect(seen).toEqual(['40: 1/2 true true', '100: 2/2 true true', '140: 2/2 true false', '140: 2/2 true false'])
    await press('prev')
    expect(viewport.element.scrollLeft).toBe(100)
    await press('prev')
    expect(viewport.element.scrollLeft).toBe(0)
  })

  it('leaves a slide that is only a little wider than the carousel at once', async () => {
    viewWidth = 93
    const { state, press, viewport } = await mountCarousel({}, 3)
    const seen = []
    for (let count = 0; count < 2; count++) {
      await press('next')
      seen.push(`${viewport.element.scrollLeft}: ${state()}`)
    }
    expect(seen).toEqual(['100: 2/3 true true', '200: 3/3 true false'])
  })

  it('goes from the end of the only slide back to its start with `repeat`', async () => {
    viewWidth = 60
    const { state, press, viewport } = await mountCarousel({ repeat: true }, 1)
    expect(state()).toBe('1/1 false true')
    const seen = []
    for (let count = 0; count < 2; count++) {
      await press('next')
      seen.push(`${viewport.element.scrollLeft}: ${state()}`)
    }
    expect(seen).toEqual(['40: 1/1 true true', '0: 1/1 false true'])
  })

  it('animates a move', async () => {
    const { press } = await mountCarousel()
    await press('next')
    expect(scrolls.at(-1)!.behavior).toBe('smooth')
  })

  it('does not animate with reduced motion', async () => {
    reducedMotion = true
    const { press } = await mountCarousel()
    await press('next')
    expect(scrolls.at(-1)).toEqual({ left: 300, behavior: 'instant' })
  })

  it('scrolls to the left in a right-to-left carousel', async () => {
    isRtl = true
    const { state, press, viewport } = await mountCarousel({ style: 'direction: rtl' })
    await press('next')
    expect(state()).toBe('2/3 true true')
    expect(viewport.element.scrollLeft).toBe(-300)
    await viewport.trigger('keydown', { key: 'ArrowRight' })
    expect(state()).toBe('1/3 false true')
  })
})

describe('`repeat`: slides that go round', () => {
  async function mountRing(props: Record<string, unknown> = {}, count = 7) {
    const mounted = await mountCarousel({ repeat: true, itemsPerPage: 1, ...props }, count)
    /** The numbers of the slides in view, from the leading edge. */
    const shown = () => {
      const { element } = mounted.viewport
      const from = element.scrollLeft
      const inView = laidOut(element).filter(({ offsetLeft, offsetWidth }) => offsetLeft + offsetWidth > from && offsetLeft < from + viewWidth)
      return inView.map(slide => slide.textContent!.trim()).join(' ')
    }
    /** The scroll of the last move stops. */
    const end = () => mounted.scroll(scrolls.at(-1)!.left!)
    return { ...mounted, shown, end }
  }

  it('has a page for each slide, and always a next slide to scroll to', async () => {
    const { state, shown, press, end, viewport } = await mountRing()
    const seen = [`${shown()} ${state()}`]
    for (let count = 0; count < 8; count++) {
      await press('next')
      // The move itself never goes back.
      expect(scrolls.at(-1)).toMatchObject({ behavior: 'smooth' })
      await end()
      expect(viewport.element.scrollLeft).toBeGreaterThan(0)
      expect(viewport.element.scrollLeft).toBeLessThan(400)
      seen.push(`${shown()} ${state()}`)
    }
    expect(seen).toEqual([
      '1 2 3 1/7 true true',
      '2 3 4 2/7 true true',
      '3 4 5 3/7 true true',
      '4 5 6 4/7 true true',
      '5 6 7 5/7 true true',
      '6 7 1 6/7 true true',
      '7 1 2 7/7 true true',
      '1 2 3 1/7 true true',
      '2 3 4 2/7 true true',
    ])
  })

  it('goes back from the first slide to the last one, with the last one before it', async () => {
    const { state, shown, press, end } = await mountRing()
    const { left } = scrolls.at(-1)!
    await press('prev')
    expect(scrolls.at(-1)!.left).toBe(left! - 100)
    await end()
    expect(shown()).toBe('7 1 2')
    expect(state()).toBe('7/7 true true')
  })

  it('goes round in a right-to-left carousel', async () => {
    isRtl = true
    const { shown, press, end } = await mountRing({ style: 'direction: rtl' })
    await press('prev')
    await end()
    expect(shown()).toBe('7 1 2')
    await press('next')
    await end()
    expect(shown()).toBe('1 2 3')
  })

  it('goes the same way at each press with two slides', async () => {
    slideWidth = 300
    const { shown, press, end } = await mountRing({}, 2)
    const ways = []
    for (const name of ['next', 'next', 'next', 'prev', 'prev'] as const) {
      const before = scrolls.length
      await press(name)
      // A turn of the slides comes first when the next one is on the other side.
      const moves = scrolls.slice(before).map(({ left, behavior }) => `${behavior} ${left}`)
      await end()
      ways.push(`${moves.join(', ')}: ${shown()}`)
    }
    expect(ways).toEqual([
      'smooth 300: 2',
      'instant 0, smooth 300: 1',
      'instant 0, smooth 300: 2',
      'smooth 0: 1',
      'instant 300, smooth 0: 2',
    ])
  })

  it('goes round without animation, with two slides', async () => {
    slideWidth = 300
    reducedMotion = true
    const { shown, state, press } = await mountRing({}, 2)
    const seen = []
    for (const name of ['prev', 'prev', 'next', 'next', 'next'] as const) {
      await press(name)
      seen.push(`${shown()}: ${state()}`)
    }
    expect(seen).toEqual(['2: 2/2 true true', '1: 1/2 true true', '2: 2/2 true true', '1: 1/2 true true', '2: 2/2 true true'])
  })

  it('takes the short way to a page', async () => {
    const { press, shown, end } = await mountRing()
    const { left } = scrolls.at(-1)!
    await press('indicator', 5)
    // Two slides back, and not five forward.
    expect(scrolls.at(-1)!.left).toBe(left! - 200)
    await end()
    expect(shown()).toBe('6 7 1')
  })

  it('goes the way of two presses in one tick', async () => {
    slideWidth = 300
    const { slot, press, shown } = await mountRing({}, 3)
    const { left } = scrolls.at(-1)!
    slot('next').trigger('click')
    await press('next')
    expect(shown()).toBe('3')
    // Slide 3 is after slide 1, and not before it.
    expect(scrolls.slice(-2)).toEqual([{ left: left! - 300, behavior: 'instant' }, { left: left! + 300, behavior: 'smooth' }])
  })

  it('goes back a little, and not round, when the user scrolls past the next page before a press', async () => {
    const { press, viewport } = await mountRing()
    const { left } = scrolls.at(-1)!
    viewport.element.scrollLeft = left! + 150
    viewport.element.dispatchEvent(new Event('scroll'))
    await press('next')
    expect(scrolls.at(-1)).toEqual({ left: left! + 100, behavior: 'smooth' })
  })

  it('does not take the `scrollend` of a turn for the end of the move', async () => {
    slideWidth = 300
    const { state, press, viewport } = await mountRing({}, 2)
    await press('next')
    smoothArrives = false
    // The `scrollend` of the press before.
    viewport.element.dispatchEvent(new Event('scrollend'))
    await press('next')
    expect(viewport.element.scrollLeft).toBe(0)
    const before = scrolls.length
    viewport.element.dispatchEvent(new Event('scrollend'))
    await flushPromises()
    expect(state()).toBe('1/2 true true')
    expect(scrolls).toHaveLength(before)
  })

  it('does not take the `scrollend` of a turn at rest for the end of the next move', async () => {
    const { state, press, viewport } = await mountRing()
    smoothArrives = false
    await press('next')
    const before = viewport.element.scrollLeft
    viewport.element.scrollLeft += 100
    // The carousel rests, and the slides turn. The next press comes before the `scrollend` of that turn.
    viewport.element.dispatchEvent(new Event('scrollend'))
    await flushPromises()
    expect(viewport.element.scrollLeft).toBe(before)
    await press('next')
    viewport.element.dispatchEvent(new Event('scrollend'))
    await flushPromises()
    expect(state()).toBe('3/7 true true')
  })

  it('continues to a page that is too far for one move', async () => {
    // 4 slides in a ring of 400, and a scroll of 100: each move is one slide at most.
    const { press, state, shown, end } = await mountRing({}, 4)
    await press('indicator', 2)
    expect(state()).toBe('3/4 true true')
    await end()
    await end()
    expect(shown()).toBe('3 4 1')
    expect(state()).toBe('3/4 true true')
  })

  it('continues a far move when the user scrolls the page with a trackpad', async () => {
    const { press, state, shown, viewport, end } = await mountRing({}, 4)
    await press('indicator', 2)
    // The fingers never go exactly up or down.
    viewport.element.dispatchEvent(new WheelEvent('wheel', { deltaX: 1, deltaY: 40 }))
    await end()
    await end()
    expect(shown()).toBe('3 4 1')
    expect(state()).toBe('3/4 true true')
  })

  it('follows a user who scrolls during a move that is too far for one', async () => {
    vi.useFakeTimers()
    const { press, state, shown, scroll } = await mountRing({}, 4)
    await press('indicator', 2)
    await scroll(10)
    // No `scroll` event follows, so the user stopped the move.
    await vi.advanceTimersByTimeAsync(200)
    expect(shown()).toBe('1 2 3')
    expect(state()).toBe('1/4 true true')
  })

  it('goes round in one drag', async () => {
    const { state, shown, viewport } = await mountRing()
    viewport.element.dispatchEvent(pointer('pointerdown', 0))
    const seen = []
    for (let x = 100; x <= 900; x += 100) {
      window.dispatchEvent(pointer('pointermove', x))
      seen.push(shown())
    }
    window.dispatchEvent(pointer('pointerup', 900))
    await flushPromises()
    expect(seen).toEqual(['7 1 2', '6 7 1', '5 6 7', '4 5 6', '3 4 5', '2 3 4', '1 2 3', '7 1 2', '6 7 1'])
    expect(state()).toBe('6/7 true true')
  })

  it('leaves its page after a short drag past the last slide', async () => {
    const { state, drag } = await mountRing({ page: 7 })
    await drag(200, 160)
    expect(state()).toBe('1/7 true true')
    await drag(160, 200)
    expect(state()).toBe('7/7 true true')
  })

  it('goes the way of a short drag that turns the slides, also when the other way is shorter', async () => {
    slideWidth = 300
    const { state, drag, viewport } = await mountRing({}, 2)
    ;(viewport.element.lastElementChild as HTMLElement).style.width = '600px'
    await resize(300)
    smoothArrives = false
    await drag(100, 160)
    expect(state()).toBe('2/2 true true')
    // Slide 2 starts 540 back, or 360 on.
    expect(scrolls.at(-1)).toEqual({ left: viewport.element.scrollLeft - 540, behavior: 'smooth' })
  })

  it('goes the way of a short drag that stops a move the other way round', async () => {
    slideWidth = 300
    const { state, press, drag, viewport } = await mountRing({}, 3)
    ;(viewport.element.lastElementChild as HTMLElement).style.width = '600px'
    await resize(300)
    smoothArrives = false
    await press('next')
    await press('next')
    viewport.element.scrollLeft += 100
    await drag(100, 160)
    expect(state()).toBe('3/3 true true')
    // Slide 3 starts 640 back, or 560 on, where the two presses go.
    expect(scrolls.at(-1)).toEqual({ left: viewport.element.scrollLeft - 640, behavior: 'smooth' })
  })

  it('keeps its slide in view when the slides change', async () => {
    const { set, shown, state } = await mountRing({ page: 6 })
    await set({ ids: [0, 1, 2, 3, 4, 5, 6, 7, 8] })
    expect(shown()).toBe('6 7 8')
    expect(state()).toBe('7/9 true true')
    await set({ hidden: 7 })
    await resize(300)
    expect(shown()).toBe('6 8 0')
    await set({ ids: [6, 1] })
    expect(shown()).toBe('6 1')
    expect(state()).toBe('1/1 false false')
  })

  it('keeps the slides in view when one comes during a drag or a scroll of the user', async () => {
    const { set, shown, viewport, end } = await mountRing()
    // Slide 7 is before slide 1 now, so slide 8 comes between them.
    viewport.element.dispatchEvent(pointer('pointerdown', 100))
    window.dispatchEvent(pointer('pointermove', 90))
    expect(shown()).toBe('1 2 3 4')
    await set({ ids: [1, 2, 3, 4, 5, 6, 7, 8] })
    expect(shown()).toBe('1 2 3 4')
    window.dispatchEvent(pointer('pointermove', 80))
    expect(shown()).toBe('1 2 3 4')
    window.dispatchEvent(pointer('pointerup', 80))
    await flushPromises()
    await end()
    expect(shown()).toBe('1 2 3')
    viewport.element.scrollLeft += 10
    viewport.element.dispatchEvent(new Event('scroll'))
    await set({ ids: [1, 2, 3, 4, 5, 6, 7, 8, 9] })
    expect(shown()).toBe('1 2 3 4')
  })

  it('has slides on both sides when `repeat` comes later', async () => {
    slideWidth = 300
    const { set, shown, viewport } = await mountRing({ repeat: false }, 4)
    expect(viewport.element.scrollLeft).toBe(0)
    await set({ props: { repeat: true, itemsPerPage: 1 } })
    expect(viewport.element.scrollLeft).toBeGreaterThan(0)
    expect(viewport.element.scrollLeft).toBeLessThan(900)
    expect(shown()).toBe('1')
  })

  it('puts the slides back in their order without `repeat`', async () => {
    const { set, shown, viewport } = await mountRing({ page: 6 })
    expect(laidOut(viewport.element)[0]!.textContent!.trim()).not.toBe('1')
    await set({ props: { repeat: false } })
    expect(laidOut(viewport.element).every(slide => !slide.style.order)).toBe(true)
    expect(shown()).toBe('5 6 7')
  })

  it('stays at the same part of a slide that is wider than the carousel when the size changes', async () => {
    viewWidth = 60
    const { press, viewport, end } = await mountRing()
    const start = viewport.element.scrollLeft
    expect(start % 100).toBe(0)
    slideWidth = 120
    await resize(60)
    expect(viewport.element.scrollLeft % 120).toBe(0)
    await press('next')
    await end()
    expect(viewport.element.scrollLeft % 120).toBe(60)
    slideWidth = 200
    await resize(60)
    expect(viewport.element.scrollLeft % 200).toBe(60)
  })
})

describe('mouse drag', () => {
  it('goes to the next page after a short drag, and back after a shorter one', async () => {
    const { state, drag, viewport } = await mountCarousel()
    await drag(200, 170)
    expect(state()).toBe('1/3 false true')
    expect(viewport.element.scrollLeft).toBe(0)
    await drag(200, 150)
    expect(state()).toBe('2/3 true true')
    await drag(150, 200)
    expect(state()).toBe('1/3 false true')
  })

  it('does not take the `scrollend` of the drag for the end of the move after it', async () => {
    const { state, drag, viewport } = await mountCarousel()
    smoothArrives = false
    await drag(200, 150)
    viewport.element.dispatchEvent(new Event('scrollend'))
    await flushPromises()
    expect(state()).toBe('2/3 true true')
  })

  it('goes to the nearest page after a long drag', async () => {
    const { state, drag } = await mountCarousel({ itemsPerPage: 1 })
    await drag(300, 40)
    expect(state()).toBe('4/5 true true')
  })

  it('shows the rest of a slide that is wider than the carousel, and then leaves it', async () => {
    viewWidth = 60
    slideWidth = 200
    const { state, drag, viewport } = await mountCarousel({}, 2)
    await drag(200, 120)
    expect(state()).toBe('1/2 true true')
    expect(viewport.element.scrollLeft).toBe(80)
    await drag(200, 100)
    expect(state()).toBe('2/2 true true')
    expect(viewport.element.scrollLeft).toBe(200)
    // No page comes after the last one, so the drag stays at the end of the slide.
    await drag(200, 60)
    expect(viewport.element.scrollLeft).toBe(340)
  })

  it('ends when its viewport goes', async () => {
    const { wrapper, set, viewport, slot, state, press } = await mountCarousel()
    const failed = vi.fn((event: Event) => event.preventDefault())
    window.addEventListener('error', failed)
    viewport.element.dispatchEvent(pointer('pointerdown', 200))
    await wrapper.setData({ shown: false })
    window.dispatchEvent(pointer('pointermove', 100))
    window.dispatchEvent(pointer('pointerup', 100))
    window.removeEventListener('error', failed)
    expect(failed).not.toHaveBeenCalled()
    await set({ shown: true })
    await press('next')
    expect(state()).toBe('2/3 true true')
    expect(slot('viewport').element.scrollLeft).toBe(300)
  })

  it('turns snap off until the scroll after the drag has stopped', async () => {
    const { drag, scroll, viewport } = await mountCarousel()
    // The real scroll takes time, so the element is not there yet.
    smoothArrives = false
    await drag(200, 150)
    expect(viewport.element.style.scrollSnapType).toBe('none')
    await scroll(300)
    expect(viewport.element.style.scrollSnapType).toBe('')
  })

  it('has `data-dragging` only while the button is down', async () => {
    const { viewport } = await mountCarousel()
    viewport.element.dispatchEvent(pointer('pointerdown', 200))
    await nextTick()
    expect(viewport.attributes('data-dragging')).toBeDefined()
    window.dispatchEvent(pointer('pointerup', 200))
    await nextTick()
    expect(viewport.attributes('data-dragging')).toBeUndefined()
  })

  it('ignores the click that ends a drag, and keeps the click of a press that does not move', async () => {
    const { wrapper, drag } = await mountCarousel()
    const link = wrapper.get('.link')
    const clicked = vi.fn((event: Event) => event.preventDefault())
    link.element.addEventListener('click', clicked)

    link.element.dispatchEvent(pointer('pointerdown', 200))
    window.dispatchEvent(pointer('pointermove', 150))
    window.dispatchEvent(pointer('pointerup', 150))
    link.element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    expect(clicked).not.toHaveBeenCalled()

    await sleep()
    await drag(200, 200, link.element)
    link.element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    expect(clicked).toHaveBeenCalledTimes(1)
  })

  it('keeps the click of a press that moves only up or down', async () => {
    const { wrapper } = await mountCarousel()
    const link = wrapper.get('.link').element
    const clicked = vi.fn((event: Event) => event.preventDefault())
    link.addEventListener('click', clicked)
    link.dispatchEvent(pointer('pointerdown', 200))
    for (const type of ['pointermove', 'pointerup']) window.dispatchEvent(pointer(type, 200, 'mouse', 40))
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    expect(clicked).toHaveBeenCalledOnce()
  })

  it('leaves a field, a drag source and a touch alone', async () => {
    const { wrapper, viewport } = await mountCarousel()
    for (const [target, type] of [['.field', 'mouse'], ['.source', 'mouse'], ['.link', 'touch'], ['.link', 'pen']] as const) {
      wrapper.get(target).element.dispatchEvent(pointer('pointerdown', 200, type))
      window.dispatchEvent(pointer('pointermove', 100, type))
      expect(viewport.element.scrollLeft, `${target} ${type}`).toBe(0)
      window.dispatchEvent(pointer('pointerup', 100, type))
    }
  })

  it('stops the native drag of a link only during its own drag', async () => {
    const { wrapper } = await mountCarousel()
    const link = wrapper.get('.link').element
    const dragstart = () => link.dispatchEvent(new Event('dragstart', { bubbles: true, cancelable: true }))
    expect(dragstart()).toBe(true)
    link.dispatchEvent(pointer('pointerdown', 200))
    expect(dragstart()).toBe(false)
    window.dispatchEvent(pointer('pointerup', 200))
  })
})

describe('keyboard and screen reader', () => {
  it('moves with the arrow keys, Home and End', async () => {
    const { state, viewport } = await mountCarousel()
    for (const [key, page] of [['ArrowRight', 2], ['End', 3], ['ArrowLeft', 2], ['Home', 1]] as const) {
      await viewport.trigger('keydown', { key })
      expect(state(), key).toMatch(new RegExp(`^${page}/`))
    }
  })

  it('leaves the keys of a slide and the shortcuts of the browser alone', async () => {
    const { wrapper, state, viewport } = await mountCarousel()
    await wrapper.get('.field').trigger('keydown', { key: 'ArrowRight' })
    await viewport.trigger('keydown', { key: 'ArrowRight', altKey: true })
    expect(state()).toBe('1/3 false true')
  })

  it('names the carousel, its slides and its controls', async () => {
    const { wrapper, slot } = await mountCarousel()
    const root = wrapper.get('[data-slot="carousel"]')
    expect(root.attributes()).toMatchObject({ 'role': 'region', 'aria-roledescription': 'carousel', 'aria-label': 'Photos' })
    expect(slot('item').attributes()).toMatchObject({ 'role': 'group', 'aria-roledescription': 'slide', 'aria-label': '1 of 7' })
    expect(slot('viewport').attributes()).toMatchObject({ 'role': 'group', 'aria-label': 'Slides', 'tabindex': '0' })
    expect(slot('next').attributes('aria-label')).toBe('Next slide')
  })

  it('announces a move of a control, and not a scroll', async () => {
    const { press, scroll, slot, viewport } = await mountCarousel()
    // Already there.
    await viewport.trigger('keydown', { key: 'Home' })
    await scroll(300)
    expect(slot('status').text()).toBe('')
    await press('next')
    expect(slot('status').text()).toBe('Page 3 of 3')
  })

  it('warns about a carousel with no name', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await mountCarousel()
    expect(warn).not.toHaveBeenCalled()
    await mountCarousel({ 'aria-label': undefined })
    expect(warn.mock.calls[0]![0]).toContain('[Carousel] has no accessible name')
  })
})

describe('autoplay', () => {
  async function mountAutoplay(props: Record<string, unknown> = {}) {
    vi.useFakeTimers()
    const mounted = await mountCarousel({ autoplay: 1000, ...props })
    const wait = async (ms: number) => {
      await vi.advanceTimersByTimeAsync(ms)
      await nextTick()
    }
    return { ...mounted, wait, page: () => Number(mounted.state()[0]), label: () => mounted.slot('play-toggle').attributes('aria-label') }
  }

  it('goes to the next page, and round at the end without `repeat`', async () => {
    const { wait, page } = await mountAutoplay()
    const seen = []
    for (let step = 0; step < 4; step++) {
      await wait(1000)
      seen.push(page())
    }
    expect(seen).toEqual([2, 3, 1, 2])
  })

  it('has no control and no timer without `autoplay`', async () => {
    const { wait, page, slot } = await mountAutoplay({ autoplay: undefined })
    await wait(5000)
    expect(page()).toBe(1)
    expect(slot('play-toggle').exists()).toBe(false)
  })

  it('stops and starts with the control', async () => {
    const { wait, page, press, label } = await mountAutoplay()
    expect(label()).toBe('Stop autoplay')
    await press('play-toggle')
    expect(label()).toBe('Start autoplay')
    await wait(3000)
    expect(page()).toBe(1)
    await press('play-toggle')
    await wait(1000)
    expect(page()).toBe(2)
  })

  it.each(['next', 'scroll', 'drag'] as const)('stops when the user moves the carousel: %s', async (move) => {
    const { wait, page, press, scroll, drag, label } = await mountAutoplay()
    if (move === 'next') await press('next')
    else if (move === 'scroll') await scroll(300)
    else await drag(200, 150)
    expect(label()).toBe('Start autoplay')
    await wait(5000)
    expect(page()).toBe(2)
  })

  it('stops when the user scrolls inside a slide that is wider than the carousel, and not for its own move', async () => {
    viewWidth = 60
    const { wait, page, scroll, label } = await mountAutoplay()
    await wait(1000)
    // The move to page 2 ends.
    await scroll(100)
    expect(label()).toBe('Stop autoplay')
    await scroll(130)
    expect(label()).toBe('Start autoplay')
    await wait(3000)
    expect(page()).toBe(2)
  })

  it('does not stop when the parent changes the page, and gives that page its full time', async () => {
    const { wrapper, wait, page, label } = await mountAutoplay({ page: 1 })
    await wait(900)
    await wrapper.setData({ props: { page: 2 } })
    await wait(900)
    expect(page()).toBe(2)
    expect(label()).toBe('Stop autoplay')
    await wait(100)
    expect(page()).toBe(3)
  })

  it('waits under a mouse, and not after a tap', async () => {
    const { wrapper, wait, page, label } = await mountAutoplay()
    const root = wrapper.get('[data-slot="carousel"]').element
    root.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }))
    await wait(3000)
    expect(page()).toBe(1)
    expect(label()).toBe('Stop autoplay')
    root.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }))
    await wait(1000)
    expect(page()).toBe(2)
    root.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'touch' }))
    await wait(1000)
    expect(page()).toBe(3)
  })

  it('waits while a finger is down', async () => {
    const { wait, page, touch } = await mountAutoplay()
    touch('touchstart')
    await wait(3000)
    expect(page()).toBe(1)
    touch('touchend')
    await wait(1000)
    expect(page()).toBe(2)
  })

  it('stops for the focus of the keyboard, and not of the mouse', async () => {
    const { slot, label } = await mountAutoplay()
    const matches = vi.spyOn(HTMLElement.prototype, 'matches').mockReturnValue(false)
    slot('next').element.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    await nextTick()
    expect(label()).toBe('Stop autoplay')
    matches.mockReturnValue(true)
    slot('next').element.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
    await nextTick()
    matches.mockRestore()
    expect(label()).toBe('Start autoplay')
  })

  it('does not start by itself with reduced motion', async () => {
    reducedMotion = true
    const { wait, page, press } = await mountAutoplay()
    await wait(3000)
    expect(page()).toBe(1)
    await press('play-toggle')
    await wait(1000)
    expect(page()).toBe(2)
  })

  it('follows a change of `autoplay`', async () => {
    const { wrapper, wait, page } = await mountAutoplay({ autoplay: 0 })
    await wrapper.setData({ props: { autoplay: 500 } })
    await wait(500)
    expect(page()).toBe(2)
    await wrapper.setData({ props: { autoplay: 0 } })
    await wait(3000)
    expect(page()).toBe(2)
  })
})
