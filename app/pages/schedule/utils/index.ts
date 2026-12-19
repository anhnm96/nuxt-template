import type { Dayjs } from 'dayjs/esm'
import dayjs from 'dayjs/esm'

/**
 * Clamps an event to the minute range displayed on the timeline.
 *
 * Minutes are counted from midnight of `rangeStart`, so the range can span
 * several days (a week) as well as a single one. Events starting before or
 * ending after the range are pulled in to its bounds, so a longer event
 * renders as the slice that falls inside the displayed window.
 *
 * @param event - The event's start/end timestamps (ms).
 * @param event.start - Start timestamp (ms).
 * @param event.end - End timestamp (ms).
 * @param rangeStart - First day shown on the timeline; minutes are measured from its midnight.
 * @param startHour - First hour shown, counted from `rangeStart` midnight.
 * @param endHour - Last hour shown, counted from `rangeStart` midnight.
 * @returns Start and end as minutes from `rangeStart` midnight, clamped to the
 *   displayed range, with `endMin` never before `startMin`.
 */
export function clampEventToRangeMinutes(
  event: { start: number, end: number },
  rangeStart: Dayjs,
  startHour: number,
  endHour: number,
): { startMin: number, endMin: number } {
  const base = rangeStart.startOf('day')
  const rangeStartMin = startHour * 60
  const rangeEndMin = (endHour + 1) * 60
  const startMin = clamp(dayjs(event.start).diff(base, 'minute'), rangeStartMin, rangeEndMin)
  const endMin = clamp(dayjs(event.end).diff(base, 'minute'), startMin, rangeEndMin)
  return { startMin, endMin }
}

/**
 * Packs time ranges into lanes (horizontal bands) so overlapping items never
 * share one.
 *
 * First-fit in start order, which yields the minimum number of lanes: each
 * item takes the lowest lane already free at its start time, or opens a new
 * one. Pure and DOM-free, so it's straightforward to unit test.
 *
 * @typeParam T - Any object carrying `startMin`/`endMin`; other fields pass through untouched.
 * @param items - The ranges to pack. Not mutated; the result holds copies.
 * @returns The items sorted by start time, each with its assigned `lane`
 *   (0-based), plus `laneCount` — the number of lanes used, at least 1 even
 *   when `items` is empty.
 */
export function assignLanes<T extends { startMin: number, endMin: number }>(
  items: T[],
): { items: (T & { lane: number })[], laneCount: number } {
  const laidOut = items
    .map(item => ({ ...item, lane: 0 }))
    .sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin)
  // End minute of the last item placed in each lane.
  const laneEnds: number[] = []
  for (const item of laidOut) {
    // Find a lane that's free before this item's start (open one if none).
    let lane = laneEnds.findIndex(end => end <= item.startMin)
    if (lane === -1) {
      lane = laneEnds.length
      laneEnds.push(item.endMin)
    } else {
      laneEnds[lane] = item.endMin
    }
    item.lane = lane
  }
  return { items: laidOut, laneCount: Math.max(laneEnds.length, 1) }
}

/**
 * Edge chip for an event that has scrolled off-screen.
 *
 * Besides `side` and `target` (the scrollLeft to reveal it), it carries the
 * nearest event's `item` on that side (used for tooltip/label display).
 * Horizontal position is left to the caller's `position: sticky`, so no
 * coordinate is stored here.
 *
 * @typeParam T - Type of the payload attached to the nearest event.
 */
export interface OffscreenChip<T = unknown> {
  side: 'start' | 'end'
  target: number
  item: T
}

/**
 * Computes edge chips for events sitting outside the visible window, from
 * each event's pixel range (px from the timeline start).
 *
 * @typeParam T - Type of the payload carried on each range and returned on its chip.
 * @param ranges - Each event's pixel range (`start`/`end`, px from the timeline start) plus its payload `item`.
 * @param visStart - Left edge of the visible timeline window, in the same px coordinate space as `ranges`.
 * @param visW - Width of the visible timeline window (excluding any frozen columns).
 * @param revealPad - How many px of the revealed edge to keep inside the visible window after scrolling. Defaults to `24`.
 * @returns An empty array if any event overlaps the visible window. Otherwise, a chip for the nearest event on
 *   each side that has one off-screen — both `start` and `end` if events are off-screen on both sides.
 *   `target` is the scrollLeft that reveals that edge `revealPad` px into the visible window when clicked.
 */
export function computeOffscreenChips<T>(
  ranges: { start: number, end: number, item: T }[],
  visStart: number,
  visW: number,
  revealPad = 24,
): OffscreenChip<T>[] {
  if (!ranges.length || visW <= 0) return []
  const visEnd = visStart + visW
  // Nearest fully-left / fully-right event relative to the visible window.
  let nearestLeftER = -Infinity
  let nearestRightEL = Infinity
  let nearestLeft: { start: number, item: T } | null = null
  let nearestRight: { end: number, item: T } | null = null
  for (const { start: eL, end: eR, item } of ranges) {
    // Any event overlapping the visible window means no chip is needed.
    if (eR > visStart && eL < visEnd) return []
    if (eR <= visStart) {
      if (eR > nearestLeftER) {
        nearestLeftER = eR
        nearestLeft = { start: eL, item }
      }
    } else if (eL < nearestRightEL) {
      nearestRightEL = eL
      nearestRight = { end: eR, item }
    }
  }
  const chips: OffscreenChip<T>[] = []
  if (nearestLeft)
    chips.push({ side: 'start', target: Math.max(nearestLeft.start - revealPad, 0), item: nearestLeft.item })
  if (nearestRight)
    chips.push({ side: 'end', target: Math.max(nearestRight.end - visW + revealPad, 0), item: nearestRight.item })
  return chips
}

/**
 * One day as the schedule writes it, in labels and in announcements alike.
 *
 * The format is defined once here because it is the view-facing date spelling:
 * the app ships `en` and `ja`, so this is the line that becomes locale-driven,
 * and a copy of the pattern elsewhere would be missed when it does.
 *
 * @param timestamp - The day to name (ms).
 */
export function formatDayLabel(timestamp: number): string {
  return dayjs(timestamp).format('ddd D MMM')
}

/**
 * A day range as the live region says it: one date, or two joined by "to".
 *
 * Shared by the week's all-day row and the month view, which announce the same
 * sentence about the same kind of edit.
 *
 * @param start - Start timestamp (ms).
 * @param end - End timestamp (ms).
 */
export function describeDayRange(start: number, end: number): string {
  const from = formatDayLabel(start)
  const to = formatDayLabel(end)
  return from === to ? from : `${from} to ${to}`
}

/**
 * Horizontal geometry of a run of day columns, as percentages.
 *
 * Shared by every day-column surface: the week's all-day bars and its
 * drag-to-create outline, and the month's bars, previews and `+N more`
 * counters. The insets are the point of sharing — a bar and the dashed
 * rectangle drawn over the same columns misalign the moment two copies of
 * these numbers disagree.
 *
 * @param startCol - First column covered, inclusive.
 * @param endCol - Last column covered, inclusive.
 * @param columnCount - Columns across the surface.
 */
export function columnSpanStyle(startCol: number, endCol: number, columnCount: number) {
  const column = 100 / columnCount
  return {
    left: `calc(${startCol * column}% + 2px)`,
    width: `calc(${(endCol - startCol + 1) * column}% - 4px)`,
  }
}

/**
 * A band of a grid that an event tooltip must not cover.
 *
 * The tooltip opens outside the band, so it never hides the other events the band
 * holds. The week grid's band is a day column, which holds that day's events; the
 * month's is a week row, which holds that week's lanes. See the tooltip's `DESIGN.md`
 * for why a Reference does this and a large `offset` does not.
 */
export interface TooltipRegion {
  /** The side to open toward, measured from the band. */
  placement: Position
  /** The band box. A getter, because scroll, zoom and resize move the band. */
  box: () => DOMRect | undefined
}

/**
 * The tooltip regions of a grid of `count` bands along `axis`.
 *
 * Each band opens away from the nearer edge of the grid, which is where the room is.
 * A grid of one band (the day view) has no outside to open into, so it gets no regions
 * and its tooltips fall back to their own `placement`.
 *
 * @param count - Bands in the grid.
 * @param axis - How the bands are laid out; `horizontal` for columns, `vertical` for rows.
 * @param box - The box of band `index`, read when a tooltip is positioned.
 */
export function tooltipRegions(
  count: number,
  axis: 'horizontal' | 'vertical',
  box: (index: number) => DOMRect | undefined,
): TooltipRegion[] {
  if (count < 2) return []
  // Named once, so the rule below reads as one question: which half is this band in?
  const [near, far] = axis === 'horizontal' ? (['right', 'left'] as const) : (['bottom', 'top'] as const)
  return Array.from({ length: count }, (_, index) => ({
    // The band's center is at or before the grid's center.
    placement: 2 * index <= count - 1 ? near : far,
    box: () => box(index),
  }))
}
