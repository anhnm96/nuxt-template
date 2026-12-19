import type { ScheduleEventUI } from '~/services/schedule'
import dayjs from 'dayjs/esm'
import { describe, expect, it } from 'vitest'
import {
  buildMonthLayout,
  buildMonthWeeks,
  countHiddenPerRow,
  DAYS_PER_WEEK,
  laneCapacity,
  MONTH_DAY_COUNT,
  MONTH_ROWS,
} from './month'

/** Dates are written as strings here; `ScheduleEventUI` carries them as ms. */
type EventDraft = Omit<Partial<ScheduleEventUI>, 'start' | 'end'> & { start: string, end: string }

function makeEvent(partial: EventDraft): ScheduleEventUI {
  return {
    id: partial.id ?? 'e1',
    title: partial.title ?? 'Event',
    resourceId: partial.resourceId ?? 'cal-1',
    color: partial.color ?? 'red',
    calendarTitle: partial.calendarTitle ?? 'Calendar',
    timed: partial.timed ?? true,
    ...partial,
    start: dayjs(partial.start).valueOf(),
    end: dayjs(partial.end).valueOf(),
  }
}

/** June 2026 starts on a Monday, so it has no leading days. */
const JUNE_2026 = dayjs('2026-06-15')
/** February 2027 starts on a Monday and is 28 days, the worst-case overhang. */
const FEB_2027 = dayjs('2027-02-10')

function weeksOf(month = JUNE_2026) {
  return buildMonthWeeks(month, 1, dayjs('2026-06-17'))
}

/** The bar for an event in a given row, by the id it was made with. */
function barIn(rows: ReturnType<typeof buildMonthLayout>['rows'], row: number, id: string) {
  return rows[row]!.find(bar => bar.event.id === id)
}

describe('buildMonthWeeks', () => {
  it('always draws six rows of seven days', () => {
    const weeks = weeksOf()
    expect(weeks).toHaveLength(MONTH_ROWS)
    expect(weeks.every(week => week.days.length === DAYS_PER_WEEK)).toBe(true)
    expect(weeks.flatMap(week => week.days)).toHaveLength(MONTH_DAY_COUNT)
  })

  it('numbers days by their position in the whole grid', () => {
    const days = weeksOf().flatMap(week => week.days)
    expect(days.map(day => day.index)).toEqual(days.map((_, index) => index))
  })

  it('starts the grid on the requested weekday', () => {
    expect(weeksOf().at(0)!.days[0]!.dayjs.day()).toBe(1)
    expect(buildMonthWeeks(JUNE_2026, 0).at(0)!.days[0]!.dayjs.day()).toBe(0)
  })

  it('marks days outside the visible month', () => {
    const weeks = weeksOf()
    // June 2026 starts on a Monday, so the first cell is the 1st itself.
    expect(weeks[0]!.days[0]!.key).toBe('2026-06-01')
    expect(weeks[0]!.days[0]!.inMonth).toBe(true)
    // Six rows outrun a 30-day month, so the tail belongs to July.
    const last = weeks.at(-1)!.days.at(-1)!
    expect(last.inMonth).toBe(false)
    expect(last.key).toBe('2026-07-12')
  })

  it('keeps six rows for a 28-day month, overhanging by two weeks', () => {
    const weeks = buildMonthWeeks(FEB_2027, 1)
    expect(weeks).toHaveLength(MONTH_ROWS)
    expect(weeks[0]!.days[0]!.key).toBe('2027-02-01')
    // 42 days from 1 February reaches 14 March; the fetch range must cover it.
    expect(weeks.at(-1)!.days.at(-1)!.key).toBe('2027-03-14')
  })

  it('marks today, and only today', () => {
    const marked = weeksOf().flatMap(week => week.days).filter(day => day.isToday)
    expect(marked.map(day => day.key)).toEqual(['2026-06-17'])
  })
})

describe('buildMonthLayout', () => {
  it('splits an event crossing a row boundary into one bar per row', () => {
    // Sun 7 June is the last cell of row 0; Mon 8 June opens row 1.
    const event = makeEvent({ id: 'trip', start: '2026-06-06', end: '2026-06-09', timed: false })
    const { rows } = buildMonthLayout([event], weeksOf())

    const first = barIn(rows, 0, 'trip')!
    const second = barIn(rows, 1, 'trip')!
    expect(first.startCol).toBe(5)
    expect(first.endCol).toBe(6)
    expect(first.continuesAfter).toBe(true)
    expect(first.continuesBefore).toBe(false)
    expect(second.startCol).toBe(0)
    expect(second.endCol).toBe(1)
    expect(second.continuesBefore).toBe(true)
    expect(second.continuesAfter).toBe(false)
  })

  it('gives every slice of an event the whole event\'s range, for gestures', () => {
    const event = makeEvent({ id: 'trip', start: '2026-06-06', end: '2026-06-09', timed: false })
    const { rows } = buildMonthLayout([event], weeksOf())
    // Saturday the 6th is index 5; the event runs to Tuesday the 9th, index 8.
    for (const row of [0, 1]) {
      expect(barIn(rows, row, 'trip')!.eventStartIndex).toBe(5)
      expect(barIn(rows, row, 'trip')!.eventEndIndex).toBe(8)
    }
  })

  it('draws a single-day timed event as a moment, not a bar', () => {
    const event = makeEvent({ id: 'standup', start: '2026-06-03 09:00', end: '2026-06-03 09:30' })
    const { rows } = buildMonthLayout([event], weeksOf())
    const bar = barIn(rows, 0, 'standup')!
    expect(bar.spanning).toBe(false)
    expect(bar.promoted).toBe(false)
    expect(bar.startCol).toBe(bar.endCol)
  })

  it('draws a timed event crossing midnight as a bar', () => {
    const event = makeEvent({ id: 'night', start: '2026-06-03 23:00', end: '2026-06-04 01:00' })
    const bar = barIn(buildMonthLayout([event], weeksOf()).rows, 0, 'night')!
    expect(bar.spanning).toBe(true)
    // `promoted` separates a timed bar from a genuine all-day one, which is
    // what decides whether a resize moves whole days.
    expect(bar.promoted).toBe(true)
  })

  it('does not open a new column for a timed event ending at midnight', () => {
    const event = makeEvent({ id: 'late', start: '2026-06-03 22:00', end: '2026-06-04 00:00' })
    const bar = barIn(buildMonthLayout([event], weeksOf()).rows, 0, 'late')!
    expect(bar.startCol).toBe(bar.endCol)
    expect(bar.spanning).toBe(false)
  })

  it('treats an all-day end date as inclusive', () => {
    const event = makeEvent({ id: 'sprint', start: '2026-06-01', end: '2026-06-03', timed: false })
    const bar = barIn(buildMonthLayout([event], weeksOf()).rows, 0, 'sprint')!
    expect(bar.startCol).toBe(0)
    expect(bar.endCol).toBe(2)
  })

  it('places a spanning bar above a timed event it passes over', () => {
    const bar = makeEvent({ id: 'sprint', start: '2026-06-01', end: '2026-06-05', timed: false })
    const timed = makeEvent({ id: 'standup', start: '2026-06-03 09:00', end: '2026-06-03 09:30' })
    // Passed timed-first, to prove the order comes from the rule and not the input.
    const { rows, laneCounts } = buildMonthLayout([timed, bar], weeksOf())
    expect(barIn(rows, 0, 'sprint')!.lane).toBe(0)
    expect(barIn(rows, 0, 'standup')!.lane).toBe(1)
    expect(laneCounts[0]).toBe(2)
  })

  it('lets a timed event take a lane the bar above it does not cover', () => {
    const bar = makeEvent({ id: 'sprint', start: '2026-06-03', end: '2026-06-05', timed: false })
    const timed = makeEvent({ id: 'standup', start: '2026-06-01 09:00', end: '2026-06-01 09:30' })
    const { rows } = buildMonthLayout([bar, timed], weeksOf())
    // Monday is clear of the Wednesday-to-Friday bar, so lane 0 is free there.
    expect(barIn(rows, 0, 'standup')!.lane).toBe(0)
  })

  it('never lets two bars overlap in one lane', () => {
    const events = [
      makeEvent({ id: 'a', start: '2026-06-01', end: '2026-06-03', timed: false }),
      makeEvent({ id: 'b', start: '2026-06-02', end: '2026-06-04', timed: false }),
      makeEvent({ id: 'c', start: '2026-06-03', end: '2026-06-05', timed: false }),
    ]
    const { rows, laneCounts } = buildMonthLayout(events, weeksOf())
    expect(laneCounts[0]).toBe(3)
    const lanes = rows[0]!.map(item => item.lane)
    expect(new Set(lanes).size).toBe(3)
  })

  it('orders same-day timed events by clock time', () => {
    const events = [
      makeEvent({ id: 'late', start: '2026-06-03 14:00', end: '2026-06-03 15:00' }),
      makeEvent({ id: 'early', start: '2026-06-03 09:00', end: '2026-06-03 09:30' }),
    ]
    const { rows } = buildMonthLayout(events, weeksOf())
    expect(barIn(rows, 0, 'early')!.lane).toBe(0)
    expect(barIn(rows, 0, 'late')!.lane).toBe(1)
  })

  it('clips an event that starts before the grid and flags it unmovable', () => {
    const event = makeEvent({ id: 'long', start: '2026-05-20', end: '2026-06-03', timed: false })
    const bar = barIn(buildMonthLayout([event], weeksOf()).rows, 0, 'long')!
    expect(bar.startCol).toBe(0)
    expect(bar.continuesBefore).toBe(true)
    expect(bar.fullyVisible).toBe(false)
  })

  it('ignores an event entirely outside the displayed days', () => {
    const event = makeEvent({ id: 'gone', start: '2026-09-01', end: '2026-09-02', timed: false })
    const { rows } = buildMonthLayout([event], weeksOf())
    expect(rows.flat()).toHaveLength(0)
  })

  it('places events on leading and trailing days like any other', () => {
    // 12 July 2026 is the last trailing cell of the June grid.
    const event = makeEvent({ id: 'july', start: '2026-07-12', end: '2026-07-12', timed: false })
    const bar = barIn(buildMonthLayout([event], weeksOf()).rows, 5, 'july')!
    expect(bar.eventEndIndex).toBe(MONTH_DAY_COUNT - 1)
    expect(bar.fullyVisible).toBe(true)
  })

  it('returns an empty row per week when there are no events', () => {
    const { rows, laneCounts } = buildMonthLayout([], weeksOf())
    expect(rows).toHaveLength(MONTH_ROWS)
    expect(laneCounts).toEqual(Array.from<number>({ length: MONTH_ROWS }).fill(0))
  })

  it('is stable across repeated builds', () => {
    const events = [
      makeEvent({ id: 'b', start: '2026-06-02', end: '2026-06-04', timed: false }),
      makeEvent({ id: 'a', start: '2026-06-02', end: '2026-06-04', timed: false }),
    ]
    const once = buildMonthLayout(events, weeksOf()).rows[0]!.map(bar => [bar.event.id, bar.lane])
    const twice = buildMonthLayout(events, weeksOf()).rows[0]!.map(bar => [bar.event.id, bar.lane])
    expect(once).toEqual(twice)
  })
})

describe('countHiddenPerRow', () => {
  it('counts a hidden bar in every column it covers', () => {
    const events = [
      makeEvent({ id: 'a', start: '2026-06-01', end: '2026-06-05', timed: false }),
      makeEvent({ id: 'b', start: '2026-06-01', end: '2026-06-05', timed: false }),
      makeEvent({ id: 'c', start: '2026-06-02', end: '2026-06-03', timed: false }),
    ]
    const counts = countHiddenPerRow(buildMonthLayout(events, weeksOf()), 2)
    expect(counts).toHaveLength(MONTH_ROWS)
    // Only `c` is in lane 2 or beyond, covering Tuesday and Wednesday.
    expect(counts[0]).toEqual([0, 1, 1, 0, 0, 0, 0])
    // Every other row is empty, so nothing is behind the cap there.
    expect(counts.slice(1)).toEqual(counts.slice(1).map(() => Array.from<number>({ length: DAYS_PER_WEEK }).fill(0)))
  })
})

describe('laneCapacity', () => {
  it('fits more lanes into a taller row', () => {
    expect(laneCapacity(96, 22, 20)).toBe(3)
    expect(laneCapacity(210, 22, 20)).toBe(9)
  })

  it('never reports fewer than one lane', () => {
    expect(laneCapacity(10, 22, 20)).toBe(1)
    expect(laneCapacity(0, 0, 0)).toBe(1)
  })
})
