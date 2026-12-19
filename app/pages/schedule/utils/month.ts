import type { Dayjs } from 'dayjs/esm'
import type { WeekStartsOn } from '~/components/base/calendar/utils'
import type { ScheduleEventUI } from '~/services/schedule'
import dayjs from 'dayjs/esm'
import { buildMonthMatrix, DAYS_IN_WEEK, FIXED_WEEK_ROWS } from '~/components/base/calendar/utils'
import { countHiddenPerColumn, isPromotedToAllDay, lastCoveredDay } from './week'

/*
 * Both re-exported rather than redeclared: `buildMonthWeeks` below asks
 * `buildMonthMatrix` for a fixed-week matrix, so these are the two numbers that
 * call returns, read from this side. Declaring them again would let the grid
 * and the keyboard's bounds disagree silently if the calendar's ever changed.
 */
export const DAYS_PER_WEEK = DAYS_IN_WEEK
/**
 * Rows a month always draws.
 *
 * Fixed rather than the month's natural 4 to 6, so row height never changes as
 * the user pages. Row height decides how many lanes fit, so a varying one would
 * move the `+N more` counters about on every page.
 */
export const MONTH_ROWS = FIXED_WEEK_ROWS
export const MONTH_DAY_COUNT = MONTH_ROWS * DAYS_PER_WEEK

/** One day cell. `index` is the unit every month gesture addresses days by. */
export interface MonthDay {
  key: string
  dayjs: Dayjs
  /** Day of the month, for the cell's number. */
  label: string
  /** Position in the whole grid, 0 to {@link MONTH_DAY_COUNT} - 1. */
  index: number
  /** False for the leading and trailing days, which belong to adjacent months. */
  inMonth: boolean
  isToday: boolean
}

export interface MonthWeek {
  key: string
  rowIndex: number
  days: MonthDay[]
}

/**
 * An event as it appears in one week row.
 *
 * An event crossing a row boundary yields one of these per row it touches, the
 * same way a week-view segment is one day's slice; `continuesBefore` and
 * `continuesAfter` mark the edges that were cut rather than the event's own.
 */
export interface MonthBar {
  key: string
  event: ScheduleEventUI
  rowIndex: number
  /** First and last column within the row, both inclusive. */
  startCol: number
  endCol: number
  /**
   * The whole event's displayed range, in whole-grid indices, clipped to the
   * grid but not to this row. This is what gestures commit in.
   *
   * A gesture reads this rather than the row slice above: the slice is what the
   * user grabbed, but the preview has to show the event. Previewing the slice
   * draws a cross-row event as just the part under the cursor, which is not
   * what releasing commits.
   */
  eventStartIndex: number
  eventEndIndex: number
  continuesBefore: boolean
  continuesAfter: boolean
  lane: number
  /**
   * Drawn as a bar across its columns. A single-day timed event is drawn as a
   * dot, a time and a title instead, so it reads as a moment rather than a span.
   */
  spanning: boolean
  /**
   * A timed event drawn as a bar. Wider than the week's 24-hour promotion: any
   * timed event covering more than one day qualifies. Gestures read it to tell
   * a genuine all-day event, which resizes in whole days, from a timed one.
   */
  promoted: boolean
  /** Both true edges fall inside the grid, so the event can be moved as a whole. */
  fullyVisible: boolean
}

export interface MonthLayout {
  /** One entry per week row, each holding that row's bars. */
  rows: MonthBar[][]
  /** Lanes used by each row. */
  laneCounts: number[]
}

/**
 * The displayed grid, as week rows of day cells.
 *
 * @param visibleMonth - Any day inside the month to show.
 * @param weekStartsOn - Day the week starts on; `1` is Monday.
 * @param today - Injected so the result is testable without the clock.
 */
export function buildMonthWeeks(
  visibleMonth: Dayjs,
  weekStartsOn: WeekStartsOn = 1,
  today: Dayjs = dayjs(),
): MonthWeek[] {
  const matrix = buildMonthMatrix({
    visibleMonth: visibleMonth.toDate(),
    weekStartsOn,
    fixedWeeks: true,
  })
  const month = visibleMonth.month()

  return matrix.map((row, rowIndex) => ({
    key: `row-${rowIndex}`,
    rowIndex,
    days: row.map((date, column) => {
      const day = dayjs(date)
      return {
        key: day.format('YYYY-MM-DD'),
        dayjs: day,
        label: day.format('D'),
        index: rowIndex * DAYS_PER_WEEK + column,
        inMonth: day.month() === month,
        isToday: day.isSame(today, 'day'),
      }
    }),
  }))
}

/** One week row's slice of a range of day indices. */
export interface RowSpan {
  rowIndex: number
  /** First and last column within the row, both inclusive. */
  startCol: number
  endCol: number
  /** The range continues past this row; the edge here is a cut, not its own. */
  continuesBefore: boolean
  continuesAfter: boolean
}

/**
 * Cuts a range of day indices into one span per week row it covers.
 *
 * Shared by the committed layout and by the live drag preview: a move can carry
 * an event into another row, so the preview has to be re-cut as it travels
 * rather than redrawn inside the row it started in.
 *
 * @param startIndex - First day index, inclusive.
 * @param endIndex - Last day index, inclusive.
 */
export function splitIndexRange(startIndex: number, endIndex: number): RowSpan[] {
  const spans: RowSpan[] = []
  for (let row = Math.floor(startIndex / DAYS_PER_WEEK); row <= Math.floor(endIndex / DAYS_PER_WEEK); row++) {
    const rowFirst = row * DAYS_PER_WEEK
    const spanStart = Math.max(startIndex, rowFirst)
    const spanEnd = Math.min(endIndex, rowFirst + DAYS_PER_WEEK - 1)
    spans.push({
      rowIndex: row,
      startCol: spanStart - rowFirst,
      endCol: spanEnd - rowFirst,
      continuesBefore: startIndex < spanStart,
      continuesAfter: endIndex > spanEnd,
    })
  }
  return spans
}

/**
 * Places every event into the week rows it touches, packed into lanes.
 *
 * Spanning bars and single-day timed events share one lane stack, so a bar
 * passing over a day pushes that day's timed events down and the columns under
 * it stay aligned. That ordering is why {@link assignLanes} is not used here:
 * it sorts by start time, which would let a Monday-only event take the lane
 * above a Monday-to-Friday bar.
 *
 * @param events - Display-ready events, already filtered to the visible calendars.
 * @param weeks - The displayed grid from {@link buildMonthWeeks}.
 * @returns Bars grouped by row, and the lanes each row uses.
 */
export function buildMonthLayout(events: ScheduleEventUI[], weeks: MonthWeek[]): MonthLayout {
  const gridStart = weeks[0]?.days[0]?.dayjs
  const rows: MonthBar[][] = weeks.map(() => [])
  if (!gridStart) return { rows, laneCounts: weeks.map(() => 0) }

  const lastIndex = weeks.length * DAYS_PER_WEEK - 1

  for (const event of events) {
    const rawStart = dayjs(event.start).startOf('day').diff(gridStart, 'day')
    const rawEnd = Math.max(lastCoveredDay(event).diff(gridStart, 'day'), rawStart)
    // Entirely outside the displayed days.
    if (rawEnd < 0 || rawStart > lastIndex) continue

    const startIndex = Math.max(rawStart, 0)
    const endIndex = Math.min(rawEnd, lastIndex)
    // A timed event covering one day only is a moment, not a span. Everything
    // else — all-day, multi-day, or long enough to be promoted — is a bar.
    const spanning = !event.timed || isPromotedToAllDay(event) || rawEnd > rawStart

    for (const span of splitIndexRange(startIndex, endIndex)) {
      rows[span.rowIndex]!.push({
        key: `${event.id}-${span.rowIndex}`,
        event,
        ...span,
        eventStartIndex: startIndex,
        eventEndIndex: endIndex,
        // The grid's own edges are cuts too, so a clipped event reports the
        // same "continues" flags as one cut by a row boundary.
        continuesBefore: span.continuesBefore || rawStart < startIndex,
        continuesAfter: span.continuesAfter || rawEnd > endIndex,
        lane: 0,
        spanning,
        promoted: event.timed && spanning,
        fullyVisible: rawStart >= 0 && rawEnd <= lastIndex,
      })
    }
  }

  const laneCounts = rows.map(packRow)
  return { rows, laneCounts }
}

/**
 * Assigns each bar in one row the lowest lane free across every column it covers.
 *
 * Occupancy is tracked per column rather than by each lane's last end, because
 * the bars are not sorted by start column: spanning bars are placed first
 * whatever their start, so a lane can be free early and taken later.
 *
 * Mutates `bars` in place and returns the lanes used.
 */
function packRow(bars: MonthBar[]): number {
  bars.sort(compareBars)
  // One row of seven flags per lane; `true` where that lane is taken.
  const lanes: boolean[][] = []

  for (const bar of bars) {
    let lane = lanes.findIndex(columns =>
      columns.every((taken, column) =>
        !taken || column < bar.startCol || column > bar.endCol))
    if (lane === -1) {
      lane = lanes.length
      lanes.push(Array.from<boolean>({ length: DAYS_PER_WEEK }).fill(false))
    }
    for (let column = bar.startCol; column <= bar.endCol; column++) lanes[lane]![column] = true
    bar.lane = lane
  }
  return lanes.length
}

/**
 * Reading order within a row: bars above moments, then left to right, then
 * longest first, then by clock time. The last two keys only break ties, but
 * they must be total — an unstable order would reshuffle lanes between renders.
 */
function compareBars(a: MonthBar, b: MonthBar): number {
  return Number(b.spanning) - Number(a.spanning)
    || a.startCol - b.startCol
    || (b.endCol - b.startCol) - (a.endCol - a.startCol)
    || a.event.start - b.event.start
    || a.event.id.localeCompare(b.event.id)
}

/** A row's `+N more` counter for one column. */
export interface OverflowCounter {
  column: number
  count: number
  /** Whole-grid day index, which is what the popover is opened by. */
  index: number
  /** Matches the `data-bar-key` the counter renders with. */
  key: string
}

/**
 * Events behind the lane cap, per column, for every week row.
 *
 * Lives here rather than in the view because it is layout arithmetic: it reads
 * the packing {@link buildMonthLayout} produced, and the row stride is this
 * module's own {@link DAYS_PER_WEEK}. The shared counter works in a row's own
 * columns, which for a month bar are `startCol`/`endCol`.
 *
 * @param layout - The packed layout from {@link buildMonthLayout}.
 * @param visibleLanes - Lanes each row has room to draw.
 * @returns One array of per-column counts per row.
 */
export function countHiddenPerRow(layout: MonthLayout, visibleLanes: number): number[][] {
  return layout.rows.map(bars =>
    countHiddenPerColumn(
      bars.map(bar => ({ lane: bar.lane, startIndex: bar.startCol, endIndex: bar.endCol })),
      visibleLanes,
      DAYS_PER_WEEK,
    ))
}

/**
 * The columns of one row that have events behind the lane cap.
 *
 * Shared by the row that renders the counters and by the view that builds the
 * keyboard order over them: both need the same filter and the same key, and a
 * counter the two disagree about is a tab stop pointing at nothing.
 *
 * @param hiddenPerColumn - Hidden counts per column, from `countHiddenPerColumn`.
 * @param rowIndex - Which week row these columns belong to.
 */
export function overflowCounters(hiddenPerColumn: number[], rowIndex: number): OverflowCounter[] {
  return hiddenPerColumn.flatMap((count, column) => {
    const index = rowIndex * DAYS_PER_WEEK + column
    return count > 0 ? [{ column, count, index, key: `more-${index}` }] : []
  })
}

/**
 * How many lanes fit in a row of this height.
 *
 * Row height follows the viewport, so the cap cannot be a constant: the same
 * month shows three lanes on a laptop and nine on a large monitor.
 *
 * @param rowHeight - Measured height of one week row, in px.
 * @param dateRowHeight - Space reserved at the top for the day numbers, in px.
 * @param laneHeight - Height of one lane including its gap, in px.
 * @returns At least 1, so a row always shows something.
 */
export function laneCapacity(rowHeight: number, dateRowHeight: number, laneHeight: number): number {
  if (laneHeight <= 0) return 1
  return Math.max(Math.floor((rowHeight - dateRowHeight) / laneHeight), 1)
}
