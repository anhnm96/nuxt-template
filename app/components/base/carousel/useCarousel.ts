import type { Ref } from 'vue'
import type { CarouselPage, ItemsPerPage } from './pages'
import type { CarouselRing } from './ring'
import { isSameOffset, nearestPage, pageAfterDrag, pageOfSlide, restOn, ROUNDING, showsSlide, toPages } from './pages'
import { pagesAround, toRing, turnFor, wayRound } from './ring'

/** A press becomes a drag when it moves this many pixels to the side. Another one stays a click. */
const DRAG_THRESHOLD = 3
/** A slide that is less than this many pixels too wide has no stop for its rest. That press would seem to do nothing. */
const MIN_OVERHANG = 40
/** Time without a `scroll` event after which a scroll has stopped, in milliseconds. */
const SETTLE_DELAY = 150
/** A press on one of these has a drag of its own, or selects text. */
const OWN_DRAG = 'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [draggable="true"]'

interface CarouselOptions {
  /** From 1. When it refuses a write, the carousel scrolls back. */
  page: Ref<number>
  itemsPerPage: () => ItemsPerPage
  /** The slides go round without an end, when they are enough for that. */
  repeat: () => boolean
  /** The user moved the carousel with a drag, a touch, a wheel or the focus. */
  onUserScroll: () => void
}

/**
 * The pages of a carousel, and its scroll position. The browser owns the scroll. This keeps `page`
 * and the scroll the same, whichever of the two changes first. See DESIGN.md.
 */
export function useCarousel({ page, itemsPerPage, repeat, onUserScroll }: CarouselOptions) {
  /** The element that scrolls. `CarouselViewport` puts its element here. The slides are its children. */
  const viewport = shallowRef<HTMLElement | null>(null)
  const children = shallowRef<HTMLElement[]>([])
  /** The children that are not hidden. */
  const slides = shallowRef<HTMLElement[]>([])
  const pages = shallowRef<CarouselPage[]>([])
  const pageCount = computed(() => pages.value.length)
  /** `undefined` before the first measurement, and while `page` has a value that does not exist. */
  const currentPage = () => pages.value[page.value - 1]

  const reducedMotion = usePreferredReducedMotion()
  /** Whether the last measurement found pages. The browser can lose the scroll of an element that has no size. */
  let measured = false
  /** From the start of a move, or the first `scroll` event, to the `scrollend`. */
  let scrolling = false
  /** Who moves the scroll that `settle` did not read yet. */
  let scroller: 'user' | 'carousel' | undefined
  /** The offset where the carousel last went. In a ring it can be out of the scroll, for a page that is too far for one move. */
  const goal = ref(0)
  /** The last page that this composable set or read. Another value in `page` is a write of the parent. */
  let known = page.value
  /**
   * The first slide of the page that the user or the parent chose. New measurements keep this slide
   * in view, so a resize to other pages and back returns to the same place.
   */
  let anchor: HTMLElement | undefined
  /** The page that holds `anchor`. 0 when no slide is the anchor, or when that slide is gone. */
  const pageOfAnchor = () => anchor ? pageOfSlide(pages.value, slides.value.indexOf(anchor)) : 0

  let ring: CarouselRing | undefined
  /** The pages to search for an offset. In a ring, each page is there three times. */
  const places = () => ring ? pagesAround(ring) : pages.value
  /** The page, from 1, for a number that can be past the two ends. */
  const pageRound = (value: number) => mod(value - 1, pageCount.value) + 1

  const isRtl = () => getComputedStyle(viewport.value!).direction === 'rtl'
  /** The sign of `scrollLeft`. In a right-to-left carousel, it goes from 0 to a negative value. */
  const sign = () => isRtl() ? -1 : 1
  /** The distance from the start. */
  const offsetNow = () => viewport.value!.scrollLeft * sign()
  const scrollTo = (offset: number, behavior: ScrollBehavior) =>
    viewport.value!.scrollTo({ left: offset * sign(), behavior })
  /** The nearest offset where the ring has a slide at each place in view. */
  const reachOf = (offset: number) => ring ? clamp(offset, ring.minOffset, ring.maxOffset) : offset

  /** Snap is off during a drag, because it moves the carousel to a page at once. */
  function setSnap(on: boolean) {
    viewport.value!.style.scrollSnapType = on ? '' : 'none'
  }

  // region drag

  /** The x of the pointer, and the offset, at the press. */
  let startX = 0
  let startOffset = 0

  const drag = usePointerDrag({
    threshold: DRAG_THRESHOLD,
    axis: 'x',
    onStart: onUserScroll,
    onMove(event) {
      const distance = (startX - event.clientX) * sign()
      const offset = startOffset + distance
      startOffset += turn(offset, offset)
      scrollTo(startOffset + distance, 'instant')
    },
    onEnd() {
      if (!pageCount.value) return
      const offset = offsetNow()
      const row = places()
      const nearest = nearestPage(row, offset)
      const target = pageAfterDrag(row, startOffset, offset)
      if (target === nearest) return moveTo(pageRound(target), 'smooth', offset)
      // The way starts here, and not at the goal of a move that the drag stopped.
      goal.value = offset
      moveTo(pageRound(target), 'smooth', undefined, target > nearest ? 1 : -1)
    },
  })
  const touching = ref(false)
  /** The user has the mouse button or a finger down. */
  const held = computed(() => drag.isDragging.value || touching.value)

  /** Only a mouse drags. A touch and a pen scroll the element themselves. */
  function onPointerdown(event: PointerEvent) {
    if (event.pointerType !== 'mouse' || event.button !== 0 || event.defaultPrevented) return
    if (!pageCount.value || (event.target as Element).closest(OWN_DRAG)) return
    setSnap(false)
    // Stops a smooth scroll under the pointer.
    scrollTo(offsetNow(), 'instant')
    startX = event.clientX
    startOffset = offsetNow()
    drag.start(event)
  }

  /** The browser drags a link or an image itself, and that ends the drag of the carousel. */
  function onDragstart(event: DragEvent) {
    if (drag.isDragging.value) event.preventDefault()
  }

  // endregion
  // region measure

  function readLayout(el: HTMLElement) {
    const style = getComputedStyle(el)
    const paddingStart = pixels(style.scrollPaddingInlineStart)
    const boxes = slides.value.map((slide) => {
      // Not a client rect, which changes when a dialog around the carousel scales in.
      const start = style.direction === 'rtl' ? el.clientWidth - slide.offsetLeft - slide.offsetWidth : slide.offsetLeft
      return {
        start,
        rest: start - paddingStart - pixels(getComputedStyle(slide).scrollMarginInlineStart),
        end: start + slide.offsetWidth,
      }
    })
    const view = {
      maxOffset: el.scrollWidth - el.clientWidth,
      width: el.clientWidth,
      visibleEnd: el.clientWidth - pixels(style.scrollPaddingInlineEnd),
    }
    return { boxes, view }
  }

  /** Puts slide `first` at the start of the ring, and gives the pages. The offsets are for that order. */
  function layOut(el: HTMLElement, first: number): CarouselPage[] {
    for (const [index, slide] of slides.value.entries()) slide.style.order = index < first ? '1' : ''
    const { boxes, view } = readLayout(el)
    ring = repeat() ? toRing(boxes, itemsPerPage(), view, first) : undefined
    if (ring) return ring.pages
    return first ? layOut(el, 0) : toPages(boxes, itemsPerPage(), view)
  }

  /**
   * Turns the ring, so that a move between two offsets has slides on both sides. Returns how far the offsets
   * moved. `center` also turns a ring that has enough slides now.
   */
  function turn(from: number, to: number, center = false) {
    if (!ring || (!center && reachOf(from) === from && reachOf(to) === to)) return 0
    const best = turnFor(ring, from, to)
    if (!best) return 0
    // Snap would move the scroll when the slides change places.
    setSnap(false)
    pages.value = layOut(viewport.value!, best.first)
    goal.value += best.shift
    scrollTo(offsetNow() + best.shift, 'instant')
    return best.shift
  }

  /**
   * How far a new layout moved the slides in view. In a ring, a slide that comes at the end of the list can be
   * before them.
   */
  function movedInView(oldSlides: HTMLElement[], { first, boxes }: CarouselRing) {
    const offset = offsetNow()
    // In the order of the scroll, so the first match is the slide at the leading edge.
    for (let count = 0; count < boxes.length; count++) {
      const index = (first + count) % boxes.length
      const old = boxes[index]!
      const box = ring?.boxes[slides.value.indexOf(oldSlides[index]!)]
      if (box && old.end > offset) return box.start - old.start
    }
    return 0
  }

  /**
   * Reads the slides and their pages, and goes to the page that is right for them. Returns whether the
   * offset tells which page the user sees. It does not when the carousel moves, or when it has no pages.
   */
  function measure() {
    const el = viewport.value
    // The parent can change the slides in the same tick as `page` or `itemsPerPage`, before an observer runs.
    const items = Array.from((el?.children ?? []) as HTMLCollectionOf<HTMLElement>)
      .filter(child => child.dataset.slot === 'carousel-item')
    children.value = keepList(children.value, items)
    // A carousel that is not rendered has no size. It keeps its pages until it shows again.
    if (!el?.clientWidth) {
      measured = false
      scroller = undefined
      return false
    }

    const [oldRing, oldSlides] = [ring, slides.value]
    const lead = oldRing && oldSlides[oldRing.first]
    slides.value = keepList(slides.value, items.filter(item => item.offsetWidth > 0))

    const before = pages.value
    const after = layOut(el, lead ? Math.max(0, slides.value.indexOf(lead)) : 0)
    const changed = after.length !== before.length || after.some(({ first, offset, lastOffset }, index) => {
      const old = before[index]!
      return first !== old.first || offset !== old.offset || lastOffset !== old.lastOffset
    })
    if (changed) pages.value = after

    const isNew = !measured
    const moved = oldRing && ring && changed && !isNew ? movedInView(oldSlides, oldRing) : 0
    if (moved) {
      scrollTo(offsetNow() + moved, 'instant')
      startOffset += moved
    }
    measured = after.length > 0
    if (!measured) {
      scroller = undefined
      // Not before the first slides come: `page` is then for slides that load later.
      if (before.length) moveTo(1)
      return false
    }

    const written = page.value !== known
    const target = (!written && pageOfAnchor()) || clamp(page.value, 1, after.length)
    if (!isNew && !written) {
      // The user has the scroll. `settle` reads the page from it when it stops.
      if (held.value || scroller === 'user') return true
      // The pages can be the same with a ring, but the ring needs slides on both sides.
      if (!changed && !oldRing === !ring && target === page.value) return true
    }
    // The user or the parent chose this page. Otherwise only the layout moves the carousel.
    const chosen = written || scroller === 'carousel'
    const old = before[page.value - 1]
    // The new offsets can start at another slide, so only the distance in the page is the same.
    const near = chosen || !old ? undefined : after[target - 1]!.offset + goal.value - old.offset
    moveTo(target, chosen && !isNew ? 'smooth' : 'instant', near)
    return false
  }

  watch(viewport, () => {
    // The user can hold an element that goes.
    drag.stop()
    touching.value = false
    measured = false
    measure()
  }, { flush: 'post' })
  watch([itemsPerPage, repeat], measure, { flush: 'post' })
  watch(page, (value) => {
    if (value !== known) measure()
  }, { flush: 'post' })
  // A keyed list that changes only its order sends no other signal.
  useMutationObserver(viewport, measure, { childList: true })
  useResizeObserver(() => [viewport.value, ...children.value], measure)

  // endregion
  // region move

  /**
   * The carousel rests at the start of the page, or as near to the offset `near` as the page permits. The two
   * differ only in a slide that is wider than the carousel. `heading` is the way to go in a ring. The default
   * is the short way.
   */
  function moveTo(target: number, behavior: ScrollBehavior = 'smooth', near?: number, heading?: 1 | -1) {
    page.value = target
    remember(target)
    // The parent can refuse the write. The carousel then goes to the page that the parent has.
    nextTick(() => {
      // A later move in the same tick decides.
      if (known !== target) return
      remember(page.value)
      // The way to another page is not the way back.
      scrollToPage(behavior, near, page.value === target ? heading : undefined)
    })
  }

  function remember(value: number) {
    known = value
    if (pageOfAnchor() !== value) anchor = slides.value[pages.value[value - 1]?.first ?? -1]
  }

  /** Goes to a page, from 1, limited to the pages that exist. */
  function goTo(target: number) {
    if (pageCount.value) moveTo(clamp(target, 1, pageCount.value))
  }

  /** Goes one page on or back. `goesRound` also permits it at the two ends, as `repeat` does. */
  function step(by: 1 | -1, goesRound = repeat()) {
    const next = page.value + by
    const target = goesRound ? pageRound(next) : next
    if (target >= 1 && target <= pageCount.value) moveTo(target, 'smooth', undefined, by)
  }

  function scrollToPage(behavior: ScrollBehavior, near?: number, heading?: 1 | -1) {
    const target = currentPage()
    if (!viewport.value || !target || held.value) return
    const offset = offsetNow()
    const rest = near === undefined ? target.offset : restOn(target, near)
    if (!ring) return scrollToOffset(rest, behavior)
    // From the last goal: a user who scrolls can be past the page, and the way on from there is the long way round.
    const start = heading ? goal.value : offset
    const distance = start + wayRound(rest - start, ring.length, heading) - offset
    // Less than one time round, also after many fast presses.
    scrollToOffset(offset + distance % ring.length, behavior)
  }

  function scrollToOffset(rest: number, wanted: ScrollBehavior) {
    // The browser does not apply `prefers-reduced-motion` to a scroll that a script asks for.
    const behavior = reducedMotion.value === 'reduce' ? 'instant' : wanted
    goal.value = rest
    const offset = offsetNow()
    // At rest, the ring has the same room on both sides, for a touch or a wheel that comes next.
    const rests = behavior === 'instant' || isSameOffset(offset, rest)
    const shift = turn(rests ? rest : offset, rest, rests)
    const reach = reachOf(goal.value)
    // Snap would pull the scroll to a page before the end of a part of the way.
    if (reach !== goal.value) setSnap(false)
    scrollTo(reach, behavior)
    // When nothing moves, no `scrollend` comes, and `settle` does not run.
    const isThere = isSameOffset(offset + shift, reach)
    scroller = isThere ? undefined : 'carousel'
    scrolling = !isThere
    if (isThere) setSnap(true)
  }

  /** Whether the page has more to show in this direction. Only a slide that is wider than the carousel can have more. */
  function hasMore(by: 1 | -1) {
    const current = currentPage()
    if (!current || current.lastOffset - current.offset < MIN_OVERHANG) return false
    return !isSameOffset(restOn(current, goal.value), by > 0 ? current.lastOffset : current.offset)
  }

  /** Shows the next part of the page, one width of the carousel at a time. Returns whether it moved. */
  function showMore(by: 1 | -1) {
    if (!hasMore(by) || !viewport.value || held.value) return false
    scrollToOffset(restOn(currentPage()!, goal.value + by * viewport.value.clientWidth), 'smooth')
    return true
  }

  /** Goes to the page where the user, or the browser, put the scroll. */
  function follow(target: number) {
    // In a slide that is wider than the carousel, the user can move and stay on the same page.
    const offset = offsetNow()
    const rest = restOn(pages.value[target - 1]!, offset)
    if (target !== page.value || !isSameOffset(rest, goal.value)) onUserScroll()
    moveTo(target, 'smooth', offset)
  }

  /** Whether the carousel is at the end of its move, or of this part when the page is too far for one move. */
  const hasArrived = () => scroller === 'carousel' && isSameOffset(offsetNow(), reachOf(goal.value))

  /** Runs when a scroll has stopped. The user can scroll the element too, so the page comes from the offset. */
  function settle() {
    // The timer of `settleLater` can run after the element goes.
    if (!viewport.value) return
    const arrived = hasArrived()
    if (held.value || !measure()) return
    // The page was too far for one move. The ring can turn more now.
    if (arrived && reachOf(goal.value) !== goal.value) return scrollToOffset(goal.value, 'smooth')
    scroller = undefined
    follow(pageRound(nearestPage(places(), offsetNow())))
  }

  const settleLater = useDebounceFn(() => {
    if (!scrolling) settle()
  }, SETTLE_DELAY)

  useEventListener(viewport, 'scrollend', () => {
    scrolling = false
    if (scroller !== 'carousel' || hasArrived()) return settle()
    // The user stopped the move, or this is the end of a scroll before it, and the move goes on.
    settleLater()
  })
  useEventListener(viewport, 'scroll', () => {
    // The first event of a scroll that the carousel did not start. A resize makes the browser scroll too, and
    // that event can come before the observers. The layout is then new, and `measure` moves the carousel.
    if (!scroller && measure()) scroller = 'user'
    scrolling = true
  }, { passive: true })

  useEventListener(viewport, 'wheel', (event: WheelEvent) => {
    // The browser can continue the move after the wheel. At rest, a wheel at an end of the carousel scrolls nothing.
    // A trackpad that scrolls the page also sends a small `deltaX`.
    if (Math.abs(event.deltaX) > Math.abs(event.deltaY) && scroller === 'carousel') scroller = 'user'
  }, { passive: true })

  useEventListener(viewport, 'touchstart', (event: TouchEvent) => {
    touching.value = true
    scroller = 'user'
    // The end of a touch goes to the element where it started. It does not reach the viewport when that
    // element left the document.
    for (const type of ['touchend', 'touchcancel']) event.target!.addEventListener(type, onTouchend, { passive: true })
  }, { passive: true })

  function onTouchend(event: Event) {
    // `touches` also has a finger that is down in another part of the page. The end of that touch does not come here.
    touching.value = Array.from((event as TouchEvent).touches).some(touch => isNodeInside(viewport.value, touch.target))
    // The scroll can stop before the finger lifts, and `settle` then did nothing.
    if (!touching.value) settleLater()
  }

  useEventListener(viewport, 'focusin', (event: FocusEvent) => {
    const target = event.target as Element
    // A press must not move the slide under the pointer.
    if (viewport.value!.matches(':active')) return
    // The browser scrolls after this event, and before the next frame.
    requestAnimationFrame(() => followFocus(target))
  })

  /** Goes to the page of the slide that has the focus. The browser alone can leave the element cut. See DESIGN.md. */
  function followFocus(target: Element) {
    const el = viewport.value
    const current = currentPage()
    const index = slides.value.findIndex(slide => slide.contains(target))
    if (!el || !current || index < 0 || held.value) return

    const offset = offsetNow()
    const rests = isSameOffset(restOn(current, offset), offset)
    const [outer, inner] = [el.getBoundingClientRect(), target.getBoundingClientRect()]
    if (rests && inner.left >= outer.left - ROUNDING && inner.right <= outer.right + ROUNDING) return
    const { boxes, view } = readLayout(el)
    follow(showsSlide(current, boxes[index]!, view) ? page.value : pageOfSlide(pages.value, index))
  }

  // endregion

  return {
    viewport,
    slides,
    pages,
    pageCount,
    dragging: drag.isDragging,
    held,
    isRtl,
    goTo,
    step,
    hasMore,
    showMore,
    onPointerdown,
    onDragstart,
  }
}
