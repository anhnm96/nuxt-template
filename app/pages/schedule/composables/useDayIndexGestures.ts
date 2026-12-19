import type { Dayjs } from 'dayjs/esm'
import dayjs from 'dayjs/esm'
import { MINUTES_PER_DAY } from '../utils/week'

/** Which part of a block the pointer grabbed. */
export type DragEdge = 'start' | 'end' | 'move'

/**
 * An in-flight move or resize, mirrored live so the view can preview it.
 *
 * `start`/`end` are in the surface's own unit. `surface` names which surface
 * owns the gesture, so a view drawing more than one can tell them apart.
 */
export interface DragPreview<TEvent, TSurface extends string = string> {
  event: TEvent
  surface: TSurface
  edge: DragEdge
  start: number
  end: number
}

/** An in-flight drag-to-create selection, in its surface's unit. */
export interface CreateDrag<TSurface extends string = string> {
  surface: TSurface
  /**
   * Day the selection belongs to; a grid locks a create to one day.
   *
   * Load-bearing only where the unit is minutes, so a position says nothing
   * about which day it is in. On a surface measured in day indices it is the
   * day the press started on, which is `start`, and nothing reads it.
   */
  dayIndex: number
  start: number
  end: number
}

/** Keyboard step, in whichever unit the caller is working in. */
export interface Delta {
  /** Minutes to shift by. */
  minutes?: number
  /** Whole days to shift by. */
  days?: number
  /**
   * The event is measured in whole days, so a resize may shrink it to one day
   * but no further — the moved edge stops at its own day's boundary.
   *
   * True only for genuine all-day events. A promoted event is a timed one that
   * happens to be drawn as a bar; it keeps clock times, its floor is a snap
   * unit, and shrinking it under 24h is how it returns to the grid.
   */
  wholeDays?: boolean
}

export interface EventLike {
  id: string
  start: number
  end: number
}

interface UseDayIndexGesturesOptions<TEvent, TSurface extends string> {
  /** Number of displayed days. */
  dayCount: MaybeRefOrGetter<number>
  /** Midnight of the first displayed day — the origin every minute is measured from. */
  origin: MaybeRefOrGetter<Dayjs>
  /** Element whose box spans the displayed days — the coordinate reference. */
  surfaceEl: MaybeRefOrGetter<HTMLElement | null | undefined>
  /**
   * Name recorded on the drag state for this surface. A view drawing two
   * surfaces passes a union here, so the comparisons its renderers make
   * against the drag state are checked rather than stringly typed.
   */
  surface: TSurface
  /**
   * Day index under the pointer. A single row of columns reads `clientX` alone;
   * a month grid also reads `clientY` to pick the row.
   */
  indexFromPoint: (clientX: number, clientY: number, el: HTMLElement) => number
  /** Snap granularity in minutes, also the minimum event length. Defaults to `15`. */
  snapMinutes?: number
  /**
   * Pointer travel before a press counts as a drag rather than a click — for
   * moving a block and for creating alike, since it describes the hand and the
   * pointing device, not the thing being pointed at. Defaults to `4`.
   */
  dragThresholdPx?: number
  /** Called when a move or resize settles on a changed range. */
  onCommit: (payload: { event: TEvent, start: number, end: number }) => void
  /** Called when a drag (or double-click) on empty space defines a new range. */
  onCreate: (payload: { start: number, end: number, allDay: boolean }) => void
  /** Called when a block is clicked without being dragged. */
  onEdit: (event: TEvent) => void
  /** Called whenever any gesture ends or is cancelled; stops edge auto-scrolling. */
  onDragEnd?: () => void
}

/**
 * Pointer and keyboard editing over whole days.
 *
 * Shared by the week's all-day row and the month view, which differ only in how
 * a pointer position becomes a day index: one row of columns, or six rows of
 * seven. Everything after that is index arithmetic, so it lives here once.
 *
 * The drag state is returned as writable refs rather than being hidden, because
 * a view may own a second surface in another unit — the week's time grid works
 * in minutes — and both surfaces must preview through one state, since only one
 * gesture is meant to be in flight across them.
 *
 * That "only one" is a convention here, not an invariant this composable
 * enforces: each surface owns its own `usePointerDrag`, whose re-entry guard
 * covers only its own gestures. Two simultaneous touches on different surfaces
 * would both write these refs. Making it structural needs a claim owned by this
 * composable — see the note in the schedule README.
 *
 * The state returned is raw positions; turning it into styles is the view's
 * job, since that needs the layout model the view owns.
 *
 * @typeParam TEvent - The event shape; only `id`/`start`/`end` are read.
 * @param options - Geometry sources, snap behavior, and the commit callbacks.
 * @returns Drag state, the pointer handlers to bind, and the keyboard editing API.
 */
export default function useDayIndexGestures<TEvent extends EventLike, TSurface extends string = string>(
  options: UseDayIndexGesturesOptions<TEvent, TSurface>,
) {
  const {
    dayCount,
    origin,
    surfaceEl,
    surface,
    indexFromPoint,
    snapMinutes = 15,
    dragThresholdPx = 4,
    onCommit,
    onCreate,
    onEdit,
    onDragEnd,
  } = options

  // Non-null only while a move/resize is in flight. Shallow because the state
  // is always replaced wholesale, and because `ref` would rewrite the event as
  // `UnwrapRef<TEvent>` — a different type from the one the caller passed in.
  const dragPreview = shallowRef<DragPreview<TEvent, TSurface> | null>(null)
  // Non-null only while a create selection is in flight.
  const createDrag = shallowRef<CreateDrag<TSurface> | null>(null)

  /** True while any gesture is running; the view uses it to suppress tooltips. */
  const isDragging = computed(() => !!dragPreview.value || !!createDrag.value)

  /*
   * Every pointer handler below checks whether the day index it resolved is the
   * one already in the state, and returns if so.
   *
   * These are shallow refs holding objects, so an assignment is a change even
   * when the object is structurally identical, and each one invalidates every
   * reader — in the month, that re-renders the whole grid. A day column is a
   * seventh of the grid wide, so the great majority of moves during a drag land
   * on the day already selected and have nothing to say.
   */

  // ─── Coordinate space ────────────────────────────────────────────────────

  function toTimestamp(absMinutes: number) {
    return toValue(origin).add(absMinutes, 'minute').valueOf()
  }

  function toAbsMinutes(timestamp: number) {
    return dayjs(timestamp).diff(toValue(origin), 'minute')
  }

  function indexAt(clientX: number, clientY: number, el: HTMLElement) {
    return clamp(indexFromPoint(clientX, clientY, el), 0, Math.max(toValue(dayCount) - 1, 0))
  }

  /** Whether a press has travelled far enough to be a drag rather than a click. */
  function clearedThreshold(nativeEvent: PointerEvent, pressOrigin: { x: number, y: number }) {
    return Math.abs(nativeEvent.clientX - pressOrigin.x) >= dragThresholdPx
      || Math.abs(nativeEvent.clientY - pressOrigin.y) >= dragThresholdPx
  }

  /**
   * Whether an event is the current drag target, compared by id: layout
   * recomputation replaces item references, so identity would never match.
   */
  function isDragTarget(event: EventLike) {
    return dragPreview.value?.event.id === event.id
  }

  // Swallows the click that follows a drag: a fast drag can land its pointerup
  // on the block, which would otherwise wrongly open the edit dialog.
  let suppressEventClick = false
  function suppressNextClick() {
    suppressEventClick = true
    setTimeout(() => {
      suppressEventClick = false
    })
  }

  function onEventClick(event: TEvent) {
    if (suppressEventClick) return
    onEdit(event)
  }

  /**
   * Moves focus onto the element a gesture started from.
   *
   * Every gesture calls `preventDefault` on its pointerdown to stop the browser
   * selecting text mid-drag, and that suppresses its focus handling too. Left
   * alone, clicking the calendar leaves focus wherever it was — usually the
   * document — so the next Tab starts at the top of the page and walks the
   * whole chrome before it reaches the grid. Focusing here also moves the
   * roving tabindex to what was clicked, so arrow keys carry on from there.
   *
   * `preventScroll` because the target is already under the pointer; letting
   * the browser scroll it into view would shift the grid mid-gesture.
   *
   * `focusVisible: false` because focus moved by script matches `:focus-visible`
   * — the browser reads a scripted move as intentional navigation, and the
   * `preventDefault` above has already erased the evidence that a pointer
   * started this. Without the flag a click lights the focus indicator up, which
   * is noise: the user knows where they just clicked. The keyboard paths call
   * `focus` without it, so arrows and Tab still light it up. A browser that
   * ignores the option simply shows the indicator, as it did before.
   */
  function focusGestureTarget(nativeEvent: PointerEvent) {
    const el = nativeEvent.currentTarget as HTMLElement | null
    el?.closest<HTMLElement>('[tabindex]')?.focus({ preventScroll: true, focusVisible: false })
  }

  // ─── Create: drag empty space to define a new range ──────────────────────

  /**
   * A press on empty space, watched to see whether it becomes a create.
   *
   * Deliberately not reactive: until the pointer clears the drag threshold the
   * gesture is still just a click, and nothing on screen may react to it. Only
   * once it is armed does `createDrag` appear — so that ref means exactly one
   * thing, a range being drawn.
   */
  let watchedPress: { el: HTMLElement, origin: { x: number, y: number }, start: number } | null = null

  const createGesture = usePointerDrag({ onMove: onCreateMove, onEnd: onCreateEnd })

  /** Press on empty space; a create grows by whole days. */
  function startCreate(nativeEvent: PointerEvent) {
    if (nativeEvent.button !== 0) return // Primary button/contact only.
    const el = toValue(surfaceEl)
    if (!el) return
    nativeEvent.preventDefault() // Prevent text selection while dragging.
    focusGestureTarget(nativeEvent)
    const index = indexAt(nativeEvent.clientX, nativeEvent.clientY, el)
    watchedPress = {
      el,
      origin: { x: nativeEvent.clientX, y: nativeEvent.clientY },
      start: index,
    }
    createGesture.start(nativeEvent)
  }

  function onCreateMove(nativeEvent: PointerEvent) {
    const press = watchedPress
    if (!press) return
    // Below the threshold it is still a click, and a click creates nothing.
    if (!createDrag.value && !clearedThreshold(nativeEvent, press.origin)) return
    const end = indexAt(nativeEvent.clientX, nativeEvent.clientY, press.el)
    if (createDrag.value?.end === end) return
    createDrag.value = { surface, dayIndex: press.start, start: press.start, end }
  }

  function onCreateEnd() {
    const drag = createDrag.value
    createDrag.value = null
    watchedPress = null
    onDragEnd?.()
    // Never armed: the press was a click, and a click creates nothing.
    if (!drag) return
    // The range is inclusive of both end days, so a drag inside a single day is
    // a valid one-day event rather than an empty range.
    emitCreate(Math.min(drag.start, drag.end), Math.max(drag.start, drag.end))
  }

  /** Double-click on empty space: a one-day event on the day clicked. */
  function createAt(nativeEvent: MouseEvent) {
    const el = toValue(surfaceEl)
    if (!el) return
    const index = indexAt(nativeEvent.clientX, nativeEvent.clientY, el)
    emitCreate(index, index)
  }

  /** Creates a one-day event on the day given; the keyboard path. */
  function createDay(index: number) {
    emitCreate(index, index)
  }

  function emitCreate(lo: number, hi: number) {
    onCreate({
      start: toTimestamp(lo * MINUTES_PER_DAY),
      end: toTimestamp(hi * MINUTES_PER_DAY),
      allDay: true,
    })
  }

  // ─── Move: drag the body, keeping the duration ───────────────────────────
  let moveEvent: TEvent | null = null
  let moveOrigin = { x: 0, y: 0 }
  /** Pointer position when the press started, as a day index. */
  let moveGrab = 0
  let moveStart = 0
  let moveLength = 0

  const moveGesture = usePointerDrag({ onMove: onMoveMove, onEnd: onMoveEnd })

  /**
   * Press on a bar's body; it slides by whole days. `fullyVisible` guards the
   * same case the timeline refuses: an event clipped by the displayed window
   * has no true edges to shift, so moving it would corrupt both.
   */
  function startMove(
    nativeEvent: PointerEvent,
    event: TEvent,
    startIndex: number,
    endIndex: number,
    fullyVisible: boolean,
  ) {
    if (nativeEvent.button !== 0 || !fullyVisible) return
    const el = toValue(surfaceEl)
    if (!el) return
    nativeEvent.preventDefault()
    focusGestureTarget(nativeEvent)
    moveEvent = event
    moveOrigin = { x: nativeEvent.clientX, y: nativeEvent.clientY }
    moveGrab = indexAt(nativeEvent.clientX, nativeEvent.clientY, el)
    moveStart = startIndex
    moveLength = endIndex - startIndex
    moveGesture.start(nativeEvent)
  }

  function onMoveMove(nativeEvent: PointerEvent) {
    if (!moveEvent) return
    // Below the threshold it could still be a click, so do nothing yet. Once
    // the preview exists the gesture is a move and the test is behind us.
    if (!dragPreview.value && !clearedThreshold(nativeEvent, moveOrigin)) return
    const el = toValue(surfaceEl)
    if (!el) return
    const start = clamp(
      moveStart + indexAt(nativeEvent.clientX, nativeEvent.clientY, el) - moveGrab,
      0,
      Math.max(toValue(dayCount) - 1 - moveLength, 0),
    )
    // The length is fixed, so the start alone says whether anything moved.
    if (dragPreview.value?.start === start) return
    dragPreview.value = { event: moveEvent, surface, edge: 'move', start, end: start + moveLength }
  }

  function onMoveEnd() {
    const drag = dragPreview.value
    dragPreview.value = null
    moveEvent = null
    onDragEnd?.()
    // Never previewed: the press never cleared the threshold, so it was a
    // click — let the edit handler open it as usual.
    if (!drag) return
    suppressNextClick()
    if (drag.start === moveStart) return // Back where it started.
    // Shift both timestamps by whole days, which preserves the clock time of a
    // promoted (timed) event rather than flattening it to midnight.
    const shiftDays = drag.start - moveStart
    onCommit({
      event: drag.event,
      start: dayjs(drag.event.start).add(shiftDays, 'day').valueOf(),
      end: dayjs(drag.event.end).add(shiftDays, 'day').valueOf(),
    })
  }

  // ─── Resize: drag an edge, moving only that end ──────────────────────────
  let resizeEvent: TEvent | null = null
  let resizeEdge: Exclude<DragEdge, 'move'> = 'end'
  /** The bar's original span, as day indices. */
  let resizeSpan = { start: 0, end: 0 }

  const resizeGesture = usePointerDrag({ onMove: onResizeMove, onEnd: onResizeEnd })

  function startResize(
    nativeEvent: PointerEvent,
    event: TEvent,
    edge: Exclude<DragEdge, 'move'>,
    startIndex: number,
    endIndex: number,
  ) {
    if (nativeEvent.button !== 0) return
    const el = toValue(surfaceEl)
    if (!el) return
    nativeEvent.preventDefault()
    nativeEvent.stopPropagation()
    focusGestureTarget(nativeEvent)
    resizeEvent = event
    resizeEdge = edge
    resizeSpan = { start: startIndex, end: endIndex }
    dragPreview.value = { event, surface, edge, ...resizeSpan }
    resizeGesture.start(nativeEvent)
  }

  function onResizeMove(nativeEvent: PointerEvent) {
    const drag = dragPreview.value
    if (!drag || !resizeEvent) return
    const el = toValue(surfaceEl)
    if (!el) return
    const index = indexAt(nativeEvent.clientX, nativeEvent.clientY, el)
    if (resizeEdge === 'start') {
      const start = Math.min(index, resizeSpan.end)
      if (drag.start === start) return
      dragPreview.value = { ...drag, start }
      return
    }
    const end = Math.max(index, resizeSpan.start)
    if (drag.end === end) return
    dragPreview.value = { ...drag, end }
  }

  function onResizeEnd() {
    const drag = dragPreview.value
    const event = resizeEvent
    dragPreview.value = null
    resizeEvent = null
    onDragEnd?.()
    suppressNextClick()
    if (!drag || !event) return
    // No change → a plain click on the handle.
    if (drag.start === resizeSpan.start && drag.end === resizeSpan.end) return
    // Shift the dragged end by whole days, preserving its clock time.
    const shiftDays = resizeEdge === 'start' ? drag.start - resizeSpan.start : drag.end - resizeSpan.end
    onCommit({
      event,
      start: resizeEdge === 'start' ? dayjs(event.start).add(shiftDays, 'day').valueOf() : event.start,
      end: resizeEdge === 'end' ? dayjs(event.end).add(shiftDays, 'day').valueOf() : event.end,
    })
  }

  // ─── Keyboard editing ────────────────────────────────────────────────────

  function shift(timestamp: number, { minutes = 0, days: dayDelta = 0 }: Delta) {
    return dayjs(timestamp).add(dayDelta, 'day').add(minutes, 'minute').valueOf()
  }

  /**
   * Move an event by keyboard, keeping its duration.
   *
   * @returns The committed range, so the caller can announce what actually happened.
   */
  function nudgeEvent(event: TEvent, delta: Delta) {
    const range = { start: shift(event.start, delta), end: shift(event.end, delta) }
    onCommit({ event, ...range })
    return range
  }

  /**
   * Resize an event by keyboard. The opposite edge is untouched, and the moved
   * edge stops at a floor: one snap unit for a timed event, or the far end of
   * its own day for one measured in whole days — see `wholeDays`.
   *
   * The day floor is the whole point: without it, shrinking a one-day all-day
   * event once more lands its end on its start, leaving an event of no duration
   * still drawn across a full column, which reads as "nothing happened".
   *
   * @returns The committed range, or `null` when the edge could not move.
   */
  function resizeEventBy(event: TEvent, edge: Exclude<DragEdge, 'move'>, delta: Delta) {
    const shifted = shift(edge === 'start' ? event.start : event.end, delta)
    // A whole-day event is refused outright once the moved edge would cross the
    // other one's day, rather than being clamped to that day's last instant:
    // clamping rewrites the timestamp to 23:59:59.999, the store keeps whole
    // seconds, and every further press then "moves" the event by a millisecond
    // and announces it.
    const minLength = snapMinutes * 60_000

    /**
     * Stops the moved edge at the snap floor.
     *
     * `limit` is the furthest it may travel toward the opposite edge; `stay`
     * is its current position, returned when the move is refused outright.
     *
     * Overshooting the floor clamps for a minute-sized delta, so holding an
     * arrow walks the edge down and parks it there. A delta measured in days
     * is refused instead, because a day overshoots a snap unit by so much that
     * clamping invents a length nobody asked for: a promoted 24-hour event
     * asked to shrink by one day would come back fifteen minutes long. Same
     * reasoning as the `wholeDays` refusal below, one floor further in.
     *
     * The snap floor is itself held back to the edge's current position, so an
     * event already shorter than one snap unit — reachable by an Alt-held
     * pointer resize, which snaps to the minute — cannot be "shortened" into
     * growing: without this, asking a 1-minute event's start to move 15 minutes
     * later moves it 14 minutes earlier instead.
     */
    const applyFloor = (limit: number, stay: number) => {
      const clamped = edge === 'start' ? Math.min(shifted, limit) : Math.max(shifted, limit)
      return delta.days && clamped !== shifted ? stay : clamped
    }

    const range = edge === 'start'
      ? {
          start: delta.wholeDays
            ? (dayjs(shifted).isAfter(event.end, 'day') ? event.start : shifted)
            : applyFloor(Math.max(event.end - minLength, event.start), event.start),
          end: event.end,
        }
      : {
          start: event.start,
          end: delta.wholeDays
            ? (dayjs(shifted).isBefore(event.start, 'day') ? event.end : shifted)
            : applyFloor(Math.min(event.start + minLength, event.end), event.end),
        }
    if (range.start === event.start && range.end === event.end) return null
    onCommit({ event, ...range })
    return range
  }

  // ─── Escape cancels whatever is in flight ────────────────────────────────
  function cancel() {
    createGesture.stop()
    moveGesture.stop()
    resizeGesture.stop()
    createDrag.value = null
    dragPreview.value = null
    moveEvent = null
    resizeEvent = null
    watchedPress = null
    onDragEnd?.()
  }

  return {
    dragPreview,
    createDrag,
    isDragging,
    isDragTarget,
    onEventClick,
    startCreate,
    startMove,
    startResize,
    createAt,
    createDay,
    nudgeEvent,
    resizeEventBy,
    cancel,
    // Shared with a view that owns a second surface in another unit.
    toTimestamp,
    toAbsMinutes,
    clearedThreshold,
    focusGestureTarget,
    suppressNextClick,
  }
}
