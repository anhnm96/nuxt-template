import type { DragEdge, EventLike } from './useDayIndexGestures'
import type { DayColumn } from '~/utils/schedule'
import { MINUTES_PER_DAY } from '../utils/week'
import useDayIndexGestures from './useDayIndexGestures'

export const WEEK_SURFACE = {
  /** The scrollable time grid; positions are minutes. */
  GRID: 'grid',
  /** The all-day row; positions are day indices. */
  ALL_DAY: 'allDay',
} as const
export type WeekSurface = ValueOf<typeof WEEK_SURFACE>

interface UseWeekGridGesturesOptions<TEvent> {
  /** The displayed day columns; column count and the minute origin come from here. */
  days: MaybeRefOrGetter<DayColumn[]>
  /** Pixel height of one hour row at the current zoom. */
  hourHeight: MaybeRefOrGetter<number>
  /** First hour displayed, counted from midnight. */
  startHour: MaybeRefOrGetter<number>
  /** Last hour displayed, counted from midnight. */
  endHour: MaybeRefOrGetter<number>
  /** Element whose box spans the grid's day columns — the coordinate reference. */
  gridEl: MaybeRefOrGetter<HTMLElement | null | undefined>
  /** Element whose box spans the all-day row's day columns. */
  allDayEl: MaybeRefOrGetter<HTMLElement | null | undefined>
  /** Scroll container edge-scrolled while a grid gesture runs near its edges. */
  scrollEl: MaybeRefOrGetter<HTMLElement | null | undefined>
  /** Snap granularity in minutes, also the minimum event length. Defaults to `15`. */
  snapMinutes?: number
  /** Length of an event created without a range being drawn. Defaults to `30`. */
  defaultCreateMinutes?: number
  /**
   * Pointer travel before a press counts as a drag rather than a click — for
   * moving a block and for creating alike, since it describes the hand and the
   * pointing device, not the thing being pointed at. Defaults to `4`.
   */
  dragThresholdPx?: number
  /** Called when a move or resize settles on a changed range. */
  onCommit: (payload: { event: TEvent, start: number, end: number }) => void
  /** Called when a drag (or click) on empty space defines a new range. */
  onCreate: (payload: { start: number, end: number, allDay: boolean }) => void
  /** Called when a block is clicked without being dragged. */
  onEdit: (event: TEvent) => void
}

/**
 * Owns every pointer and keyboard interaction in the week view: creating by
 * dragging empty space, moving a block in two dimensions, and resizing it by
 * an edge — on the time grid and on the all-day row alike.
 *
 * The all-day half is {@link useDayIndexGestures}, which the month view uses
 * too; this adds the time grid on top. Both surfaces preview through that one
 * drag state, because only one gesture is meant to be in flight across them —
 * by convention rather than by construction; see {@link useDayIndexGestures}
 * for why it is not enforced. What differs is only the unit — the grid works in minutes from the first
 * displayed day's midnight (so a day change is just ±1440), the all-day row in
 * whole day indices.
 *
 * The state returned is raw positions; turning it into styles is the view's
 * job, since that needs the layout model the view owns.
 *
 * @typeParam TEvent - The event shape; only `id`/`start`/`end` are read.
 * @param options - Geometry sources, snap behavior, and the commit callbacks.
 * @returns Drag state, the pointer handlers to bind, and the keyboard editing API.
 */
export default function useWeekGridGestures<TEvent extends EventLike>(
  options: UseWeekGridGesturesOptions<TEvent>,
) {
  const {
    days,
    hourHeight,
    startHour,
    endHour,
    gridEl,
    allDayEl,
    scrollEl,
    snapMinutes = 15,
    defaultCreateMinutes = 30,
    dragThresholdPx = 4,
    onCommit,
    onCreate,
    onEdit,
  } = options

  const autoScroll = useDragAutoScroll(() => toValue(scrollEl) ?? null)

  // ─── Coordinate space ────────────────────────────────────────────────────

  const dayCount = () => toValue(days).length
  const rangeStartMin = () => toValue(startHour) * 60
  const rangeEndMin = () => (toValue(endHour) + 1) * 60

  /** Midnight of the first displayed day — the origin every minute is measured from. */
  const origin = () => toValue(days)[0]!.dayjs.startOf('day')

  /** Alt held during a gesture drops snapping to the minute. */
  function snapFor(nativeEvent: { altKey: boolean }) {
    return nativeEvent.altKey ? 1 : snapMinutes
  }

  function columnFromX(clientX: number, el: HTMLElement) {
    const rect = el.getBoundingClientRect()
    const count = dayCount()
    if (!count || rect.width <= 0) return 0
    const index = Math.floor(((clientX - rect.left) / rect.width) * count)
    return clamp(index, 0, count - 1)
  }

  /** Minute of the day under the pointer, snapped and clamped to the visible hours. */
  function minuteFromY(clientY: number, el: HTMLElement, snap: number) {
    const rect = el.getBoundingClientRect()
    const raw = rangeStartMin() + ((clientY - rect.top) / toValue(hourHeight)) * 60
    return clamp(Math.round(raw / snap) * snap, rangeStartMin(), rangeEndMin())
  }

  /** Unsnapped minute of the day, for deltas that snap on the result instead. */
  function rawMinuteFromY(clientY: number, el: HTMLElement) {
    const rect = el.getBoundingClientRect()
    return rangeStartMin() + ((clientY - rect.top) / toValue(hourHeight)) * 60
  }

  // The all-day row's gestures, in whole day indices. Its drag state is shared
  // with the grid's below: only one gesture runs at a time across both.
  const index = useDayIndexGestures<TEvent, WeekSurface>({
    dayCount,
    origin,
    surfaceEl: allDayEl,
    surface: WEEK_SURFACE.ALL_DAY,
    indexFromPoint: (clientX, _clientY, el) => columnFromX(clientX, el),
    snapMinutes,
    dragThresholdPx,
    onCommit,
    onCreate,
    onEdit,
    onDragEnd: () => autoScroll.endDrag(),
  })

  const { dragPreview, createDrag, toTimestamp, toAbsMinutes, clearedThreshold } = index

  // ─── Create: drag empty grid space to define a new range ─────────────────

  /**
   * A press on empty space, watched to see whether it becomes a create.
   *
   * Deliberately not reactive: until the pointer clears the drag threshold the
   * gesture is still just a click, and nothing on screen may react to it. Only
   * once it is armed does `createDrag` appear — so that ref means exactly one
   * thing, a range being drawn.
   */
  interface WatchedPress {
    /** The coordinate reference the press was measured against. */
    el: HTMLElement
    origin: { x: number, y: number }
    dayIndex: number
    /** Where the range starts, in minutes of the day. */
    start: number
  }
  let watchedPress: WatchedPress | null = null

  const createGesture = usePointerDrag({ onMove: onCreateMove, onEnd: onCreateEnd })

  /** Press on empty grid space; a create stays in the column it started in. */
  function startGridCreate(nativeEvent: PointerEvent) {
    if (nativeEvent.button !== 0) return // Primary button/contact only.
    const el = toValue(gridEl)
    if (!el) return
    nativeEvent.preventDefault() // Prevent text selection while dragging.
    index.focusGestureTarget(nativeEvent)
    watchedPress = {
      el,
      origin: { x: nativeEvent.clientX, y: nativeEvent.clientY },
      dayIndex: columnFromX(nativeEvent.clientX, el),
      start: minuteFromY(nativeEvent.clientY, el, snapFor(nativeEvent)),
    }
    createGesture.start(nativeEvent)
  }

  function onCreateMove(nativeEvent: PointerEvent) {
    const press = watchedPress
    if (!press) return
    // Below the threshold it is still a click, and a click creates nothing.
    if (!createDrag.value && !clearedThreshold(nativeEvent, press.origin)) return
    autoScroll.updateFromPointer(nativeEvent.clientY)
    createDrag.value = {
      surface: WEEK_SURFACE.GRID,
      dayIndex: press.dayIndex,
      start: press.start,
      end: minuteFromY(nativeEvent.clientY, press.el, snapFor(nativeEvent)),
    }
  }

  function onCreateEnd() {
    const drag = createDrag.value
    createDrag.value = null
    watchedPress = null
    autoScroll.endDrag()
    // Never armed: the press was a click, and a click creates nothing.
    if (!drag) return

    const lo = Math.min(drag.start, drag.end)
    const hi = Math.max(drag.start, drag.end)
    // Cleared the threshold in pixels but not in time — a few pixels at a
    // coarse snap round to the same minute, and a zero-length event is not
    // something the user asked for.
    if (hi <= lo) return
    const base = drag.dayIndex * MINUTES_PER_DAY
    onCreate({ start: toTimestamp(base + lo), end: toTimestamp(base + hi), allDay: false })
  }

  /**
   * Double-click on empty grid space: an event of the default length starting
   * at the snapped minute under the pointer, so both pointer gestures agree
   * about where a click lands.
   */
  function createAtGrid(nativeEvent: MouseEvent) {
    const el = toValue(gridEl)
    if (!el) return
    const base = columnFromX(nativeEvent.clientX, el) * MINUTES_PER_DAY
    // Pull a click near the bottom back inside the visible hours, so the last
    // slot of the day still yields a full-length event.
    const start = Math.min(
      minuteFromY(nativeEvent.clientY, el, snapFor(nativeEvent)),
      rangeEndMin() - defaultCreateMinutes,
    )
    onCreate({
      start: toTimestamp(base + start),
      end: toTimestamp(base + start + defaultCreateMinutes),
      allDay: false,
    })
  }

  // ─── Move: drag the body, keeping the duration ───────────────────────────
  let moveEvent: TEvent | null = null
  let moveOrigin = { x: 0, y: 0 }
  /** Pointer position when the press started, in minutes. */
  let moveGrab = 0
  let moveStart = 0
  let moveLength = 0

  const moveGesture = usePointerDrag({ onMove: onMoveMove, onEnd: onMoveEnd })

  /**
   * Press on a block's body. `fullyVisible` guards the same case the timeline
   * refuses: an event clipped by the displayed window has no true edges to
   * shift, so moving it would corrupt both.
   */
  function startGridMove(nativeEvent: PointerEvent, event: TEvent, fullyVisible: boolean) {
    if (nativeEvent.button !== 0 || !fullyVisible) return
    const el = toValue(gridEl)
    if (!el) return
    nativeEvent.preventDefault()
    index.focusGestureTarget(nativeEvent)
    moveEvent = event
    moveOrigin = { x: nativeEvent.clientX, y: nativeEvent.clientY }
    moveGrab = columnFromX(nativeEvent.clientX, el) * MINUTES_PER_DAY + rawMinuteFromY(nativeEvent.clientY, el)
    moveStart = toAbsMinutes(event.start)
    moveLength = toAbsMinutes(event.end) - moveStart
    moveGesture.start(nativeEvent)
  }

  function onMoveMove(nativeEvent: PointerEvent) {
    if (!moveEvent) return
    // Below the threshold it could still be a click, so do nothing yet. Once
    // the preview exists the gesture is a move and the test is behind us.
    if (!dragPreview.value && !clearedThreshold(nativeEvent, moveOrigin)) return
    const el = toValue(gridEl)
    if (!el) return
    autoScroll.updateFromPointer(nativeEvent.clientY)
    const pointer = columnFromX(nativeEvent.clientX, el) * MINUTES_PER_DAY + rawMinuteFromY(nativeEvent.clientY, el)
    const snap = snapFor(nativeEvent)
    // Snap the resulting start rather than the delta, so a block dragged
    // back to where it began lands exactly there.
    let start = Math.round((moveStart + pointer - moveGrab) / snap) * snap
    // Keep the whole event inside the displayed window. Minute-of-day is
    // deliberately not clamped per column: that would forbid an overnight
    // event from being moved across midnight.
    start = clamp(start, rangeStartMin(), (dayCount() - 1) * MINUTES_PER_DAY + rangeEndMin() - moveLength)
    dragPreview.value = { event: moveEvent, surface: WEEK_SURFACE.GRID, edge: 'move', start, end: start + moveLength }
  }

  function onMoveEnd() {
    const drag = dragPreview.value
    dragPreview.value = null
    moveEvent = null
    autoScroll.endDrag()
    // Never previewed: the press never cleared the threshold, so it was a
    // click — let the edit handler open it as usual.
    if (!drag) return
    index.suppressNextClick()
    if (drag.start === moveStart) return // Back where it started.
    onCommit({ event: drag.event, start: toTimestamp(drag.start), end: toTimestamp(drag.end) })
  }

  // ─── Resize: drag an edge, moving only that end ──────────────────────────
  let resizeEvent: TEvent | null = null
  let resizeEdge: Exclude<DragEdge, 'move'> = 'end'
  /** The block's original span, in minutes. */
  let resizeSpan = { start: 0, end: 0 }

  const resizeGesture = usePointerDrag({ onMove: onResizeMove, onEnd: onResizeEnd })

  function startGridResize(nativeEvent: PointerEvent, event: TEvent, edge: Exclude<DragEdge, 'move'>) {
    if (nativeEvent.button !== 0) return
    const el = toValue(gridEl)
    if (!el) return
    nativeEvent.preventDefault()
    nativeEvent.stopPropagation()
    index.focusGestureTarget(nativeEvent)
    resizeEvent = event
    resizeEdge = edge
    resizeSpan = { start: toAbsMinutes(event.start), end: toAbsMinutes(event.end) }
    dragPreview.value = { event, surface: WEEK_SURFACE.GRID, edge, ...resizeSpan }
    resizeGesture.start(nativeEvent)
  }

  function onResizeMove(nativeEvent: PointerEvent) {
    const drag = dragPreview.value
    if (!drag || !resizeEvent) return
    const el = toValue(gridEl)
    if (!el) return
    autoScroll.updateFromPointer(nativeEvent.clientY)
    const snap = snapFor(nativeEvent)
    const position = columnFromX(nativeEvent.clientX, el) * MINUTES_PER_DAY
      + minuteFromY(nativeEvent.clientY, el, snap)
    // Only the dragged edge moves; keep one snap unit clear of the other.
    dragPreview.value = resizeEdge === 'start'
      ? { ...drag, start: Math.min(position, resizeSpan.end - snap) }
      : { ...drag, end: Math.max(position, resizeSpan.start + snap) }
  }

  function onResizeEnd() {
    const drag = dragPreview.value
    const event = resizeEvent
    dragPreview.value = null
    resizeEvent = null
    autoScroll.endDrag()
    index.suppressNextClick()
    if (!drag || !event) return
    // No change → a plain click on the handle.
    if (drag.start === resizeSpan.start && drag.end === resizeSpan.end) return
    // The untouched edge keeps its original timestamp, so a cross-day event's
    // other end isn't rounded into the displayed window.
    onCommit({
      event,
      start: resizeEdge === 'start' ? toTimestamp(drag.start) : event.start,
      end: resizeEdge === 'end' ? toTimestamp(drag.end) : event.end,
    })
  }

  // ─── Escape cancels whatever is in flight ────────────────────────────────
  function cancel() {
    createGesture.stop()
    moveGesture.stop()
    resizeGesture.stop()
    moveEvent = null
    resizeEvent = null
    watchedPress = null
    // Clears the shared drag state and stops the all-day half's gestures.
    index.cancel()
  }

  useEventListener(document, 'keydown', (nativeEvent: KeyboardEvent) => {
    if (nativeEvent.key === 'Escape' && index.isDragging.value) cancel()
  })

  return {
    dragPreview,
    createDrag,
    isDragging: index.isDragging,
    isDragTarget: index.isDragTarget,
    onEventClick: index.onEventClick,
    startGridCreate,
    startGridMove,
    startGridResize,
    startAllDayCreate: index.startCreate,
    startAllDayMove: index.startMove,
    startAllDayResize: index.startResize,
    createAtGrid,
    createAtAllDay: index.createAt,
    nudgeEvent: index.nudgeEvent,
    resizeEventBy: index.resizeEventBy,
    createRange: onCreate,
    cancel,
    /** Minutes one keyboard step moves or resizes by. */
    snapMinutes,
    /** Length of an event created without a range being drawn. */
    defaultCreateMinutes,
  }
}
