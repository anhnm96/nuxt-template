import type { StoredEvent } from './recurrence'
import type { Recurrence } from '~/services/schedule'
import { describe, expect, it } from 'vitest'
import { deleteFromEvent, editEvent, expandEvent, isSameRecurrence, occurrenceDates } from './recurrence'

function take(event: Pick<StoredEvent, 'start' | 'recurrence'>, n: number) {
  const result: string[] = []
  for (const date of occurrenceDates(event)) {
    if (result.length >= n) break
    result.push(date)
  }
  return result
}

const NEVER = { type: 'never' } as const

function series(recurrence: Recurrence, overrides: Partial<StoredEvent> = {}): StoredEvent {
  return {
    id: 's1',
    title: 'Standup',
    // 2026-12-02 is a Wednesday.
    start: '2026-12-02T09:00:00',
    end: '2026-12-02T09:30:00',
    resourceId: 'team',
    recurrence,
    ...overrides,
  }
}

describe('occurrenceDates', () => {
  it('repeats daily with an interval', () => {
    expect(take(series({ freq: 'daily', interval: 2, end: NEVER }), 3))
      .toEqual(['2026-12-02', '2026-12-04', '2026-12-06'])
  })

  it('repeats weekly on several weekdays and skips days before the start', () => {
    // Mon, Wed, Fri from a Wednesday start.
    expect(take(series({ freq: 'weekly', interval: 1, weekdays: [1, 3, 5], end: NEVER }), 4))
      .toEqual(['2026-12-02', '2026-12-04', '2026-12-07', '2026-12-09'])
  })

  it('treats Sunday as the last day of a Monday-first week', () => {
    expect(take(series({ freq: 'weekly', interval: 2, weekdays: [0, 3], end: NEVER }), 4))
      .toEqual(['2026-12-02', '2026-12-06', '2026-12-16', '2026-12-20'])
  })

  it('defaults a weekly rule to the weekday of the start', () => {
    expect(take(series({ freq: 'weekly', interval: 1, end: NEVER }), 2))
      .toEqual(['2026-12-02', '2026-12-09'])
  })

  it('skips months without the day of the month', () => {
    const event = series({ freq: 'monthly', interval: 1, monthlyBy: 'date', end: NEVER }, { start: '2027-01-31T09:00:00', end: '2027-01-31T10:00:00' })
    expect(take(event, 3)).toEqual(['2027-01-31', '2027-03-31', '2027-05-31'])
  })

  it('repeats monthly on the nth weekday', () => {
    // 2026-12-08 is the 2nd Tuesday.
    const event = series({ freq: 'monthly', interval: 1, monthlyBy: 'nthWeekday', end: NEVER }, { start: '2026-12-08T09:00:00', end: '2026-12-08T10:00:00' })
    expect(take(event, 3)).toEqual(['2026-12-08', '2027-01-12', '2027-02-09'])
  })

  it('skips months without a 5th weekday', () => {
    // 2026-12-29 is the 5th Tuesday.
    const event = series({ freq: 'monthly', interval: 1, monthlyBy: 'nthWeekday', end: NEVER }, { start: '2026-12-29T09:00:00', end: '2026-12-29T10:00:00' })
    expect(take(event, 2)).toEqual(['2026-12-29', '2027-03-30'])
  })

  it('skips Feb 29 in common years', () => {
    const event = series({ freq: 'yearly', interval: 1, end: NEVER }, { start: '2028-02-29T09:00:00', end: '2028-02-29T10:00:00' })
    expect(take(event, 2)).toEqual(['2028-02-29', '2032-02-29'])
  })

  it('stops after a count', () => {
    expect([...occurrenceDates(series({ freq: 'daily', interval: 1, end: { type: 'count', count: 3 } }))])
      .toEqual(['2026-12-02', '2026-12-03', '2026-12-04'])
  })

  it('stops after an inclusive until date', () => {
    expect([...occurrenceDates(series({ freq: 'daily', interval: 1, end: { type: 'until', date: '2026-12-04' } }))])
      .toEqual(['2026-12-02', '2026-12-03', '2026-12-04'])
  })
})

describe('expandEvent', () => {
  const daily = series({ freq: 'daily', interval: 1, end: { type: 'count', count: 3 } })

  it('returns occurrences in range with series fields', () => {
    const result = expandEvent(daily, '2026-12-03T00:00:00', '2026-12-31T23:59:59')
    expect(result.map(e => [e.id, e.start, e.end])).toEqual([
      ['s1__2026-12-03', '2026-12-03T09:00:00', '2026-12-03T09:30:00'],
      ['s1__2026-12-04', '2026-12-04T09:00:00', '2026-12-04T09:30:00'],
    ])
    expect(result[0]).toMatchObject({ seriesId: 's1', occurrenceDate: '2026-12-03', recurrence: daily.recurrence })
  })

  it('counts a cancelled occurrence toward the count', () => {
    const event = { ...daily, exceptions: [{ date: '2026-12-03', cancelled: true }] }
    expect(expandEvent(event, '2026-12-01T00:00:00', '2026-12-31T23:59:59').map(e => e.occurrenceDate))
      .toEqual(['2026-12-02', '2026-12-04'])
  })

  it('applies an override and keeps the rule date', () => {
    const event = { ...daily, exceptions: [{ date: '2026-12-03', override: { title: 'Moved', start: '2026-12-03T14:00:00', end: '2026-12-03T15:00:00', allDay: false, resourceId: 'team' } }] }
    const moved = expandEvent(event, '2026-12-03T00:00:00', '2026-12-03T23:59:59')[0]
    expect(moved).toMatchObject({ id: 's1__2026-12-03', title: 'Moved', start: '2026-12-03T14:00:00', occurrenceDate: '2026-12-03' })
  })

  it('includes an occurrence that starts before the range and ends in it', () => {
    const overnight = series({ freq: 'daily', interval: 1, end: NEVER }, { start: '2026-12-02T22:00:00', end: '2026-12-03T02:00:00' })
    expect(expandEvent(overnight, '2026-12-03T00:00:00', '2026-12-03T01:00:00').map(e => e.occurrenceDate))
      .toEqual(['2026-12-02'])
  })

  it('returns a single event unchanged when it overlaps', () => {
    const single: StoredEvent = { id: 'e1', title: 'One', start: '2026-12-02T09:00:00', end: '2026-12-02T10:00:00', resourceId: 'team' }
    expect(expandEvent(single, '2026-12-01T00:00:00', '2026-12-02T23:59:59')).toEqual([single])
    expect(expandEvent(single, '2026-12-03T00:00:00', '2026-12-03T23:59:59')).toEqual([])
  })
})

describe('editEvent', () => {
  const weekly = series({ freq: 'weekly', interval: 1, weekdays: [1, 3], end: NEVER })
  // A rest parameter, so that an explicit `undefined` gives changes without a rule.
  const changes = (start: string, end: string, ...rule: [Recurrence?]) =>
    ({ title: 'Standup', start, end, allDay: false, resourceId: 'team', recurrence: rule.length ? rule[0] : weekly.recurrence })

  it('stores a "this" edit as an override', () => {
    const [result] = editEvent(weekly, { scope: 'this', occurrenceDate: '2026-12-07', changes: changes('2026-12-07T11:00:00', '2026-12-07T12:00:00'), newId: 'x' })
    expect(result!.start).toBe(weekly.start)
    expect(result!.exceptions).toEqual([{ date: '2026-12-07', override: expect.objectContaining({ start: '2026-12-07T11:00:00' }) }])
  })

  it('moves the whole series by the same amount for "all"', () => {
    // The Monday 2026-12-07 occurrence moves to Tuesday 14:00 and becomes 1 hour long.
    const [result] = editEvent(weekly, { scope: 'all', occurrenceDate: '2026-12-07', changes: changes('2026-12-08T14:00:00', '2026-12-08T15:00:00'), newId: 'x' })
    expect(result).toMatchObject({ id: 's1', start: '2026-12-03T14:00:00', end: '2026-12-03T15:00:00' })
    expect(result!.recurrence!.weekdays).toEqual([2, 4])
  })

  it('moves the series by the amount that an overridden occurrence moved from where it showed', () => {
    // The Monday 2026-12-07 occurrence shows at 10:00. The user drags it to 11:00.
    const moved = { ...weekly, exceptions: [{ date: '2026-12-07', override: changes('2026-12-07T10:00:00', '2026-12-07T10:30:00') }] }
    const [result] = editEvent(moved, { scope: 'all', occurrenceDate: '2026-12-07', changes: changes('2026-12-07T11:00:00', '2026-12-07T11:30:00'), newId: 'x' })
    expect(result!.start).toBe('2026-12-02T10:00:00')
    expect(expandEvent(result!, '2026-12-07T00:00:00', '2026-12-07T23:59:59')[0]!.start).toBe('2026-12-07T11:00:00')
  })

  it('moves cancelled dates and overrides with the series for "all"', () => {
    const withExceptions = {
      ...weekly,
      exceptions: [
        { date: '2026-12-09', cancelled: true },
        { date: '2026-12-14', override: changes('2026-12-14T15:00:00', '2026-12-14T15:30:00') },
      ],
    }
    // The Wednesday 2026-12-02 occurrence moves one day later, to Thursday.
    const [result] = editEvent(withExceptions, { scope: 'all', occurrenceDate: '2026-12-02', changes: changes('2026-12-03T09:00:00', '2026-12-03T09:30:00'), newId: 'x' })
    expect(result!.exceptions).toEqual([
      { date: '2026-12-10', cancelled: true },
      { date: '2026-12-15', override: expect.objectContaining({ start: '2026-12-15T15:00:00' }) },
    ])
    expect(expandEvent(result!, '2026-12-08T00:00:00', '2026-12-13T23:59:59').map(e => e.occurrenceDate))
      .toEqual(['2026-12-08'])
  })

  it('drops the exceptions when "all" changes the rule', () => {
    const withExceptions = { ...weekly, exceptions: [{ date: '2026-12-09', cancelled: true }] }
    const daily: Recurrence = { freq: 'daily', interval: 1, end: NEVER }
    const [result] = editEvent(withExceptions, { scope: 'all', occurrenceDate: '2026-12-02', changes: changes(weekly.start, weekly.end, daily), newId: 'x' })
    expect(result!.exceptions).toBeUndefined()
  })

  it('keeps later cancelled dates in the new series for "following"', () => {
    const counted = series({ freq: 'daily', interval: 1, end: { type: 'count', count: 5 } }, { exceptions: [{ date: '2026-12-05', cancelled: true }] })
    const [, next] = editEvent(counted, { scope: 'following', occurrenceDate: '2026-12-04', changes: changes('2026-12-05T10:00:00', '2026-12-05T10:30:00', counted.recurrence), newId: 's2' })
    expect(next!.exceptions).toEqual([{ date: '2026-12-06', cancelled: true }])
    // 2 of the 5 occurrences stay in the old series, and 1 of the remaining 3 stays cancelled.
    expect(expandEvent(next!, '2026-12-01T00:00:00', '2026-12-31T23:59:59').map(e => e.occurrenceDate))
      .toEqual(['2026-12-05', '2026-12-07'])
  })

  it('keeps the exceptions when "all" changes only the end', () => {
    const counted = series({ freq: 'daily', interval: 1, end: { type: 'count', count: 6 } }, { exceptions: [{ date: '2026-12-04', cancelled: true }] })
    const longer: Recurrence = { ...counted.recurrence!, end: { type: 'count', count: 8 } }
    const [result] = editEvent(counted, { scope: 'all', occurrenceDate: '2026-12-02', changes: changes(counted.start, counted.end, longer), newId: 'x' })
    expect(result!.exceptions).toEqual([{ date: '2026-12-04', cancelled: true }])
    expect(result!.recurrence!.end).toEqual({ type: 'count', count: 8 })
  })

  it('keeps a monthly nth-weekday exception in its month', () => {
    // The 2nd Tuesday series moves to the 2nd Wednesday. In Sep 2027 the 2nd Tuesday is the 14th
    // and the 2nd Wednesday is the 8th, so a shift by days would miss the occurrence.
    const nth = series({ freq: 'monthly', interval: 1, monthlyBy: 'nthWeekday', end: NEVER }, {
      start: '2026-12-08T09:00:00',
      end: '2026-12-08T10:00:00',
      exceptions: [{ date: '2027-09-14', cancelled: true }],
    })
    const [result] = editEvent(nth, { scope: 'all', occurrenceDate: '2026-12-08', changes: changes('2026-12-09T09:00:00', '2026-12-09T10:00:00', nth.recurrence), newId: 'x' })
    expect(result!.exceptions).toEqual([{ date: '2027-09-08', cancelled: true }])
    expect(expandEvent(result!, '2027-09-01T00:00:00', '2027-09-30T23:59:59')).toEqual([])
  })

  it('drops a monthly exception whose month the moved rule skips', () => {
    // The series moves from the 28th to the 31st. February and April have no 31st.
    const monthly = series({ freq: 'monthly', interval: 1, monthlyBy: 'date', end: NEVER }, {
      start: '2027-01-28T09:00:00',
      end: '2027-01-28T10:00:00',
      exceptions: [{ date: '2027-02-28', cancelled: true }, { date: '2027-03-28', cancelled: true }, { date: '2027-04-28', cancelled: true }],
    })
    const [result] = editEvent(monthly, { scope: 'all', occurrenceDate: '2027-01-28', changes: changes('2027-01-31T09:00:00', '2027-01-31T10:00:00', monthly.recurrence), newId: 'x' })
    expect(result!.exceptions).toEqual([{ date: '2027-03-31', cancelled: true }])
  })

  it('keeps a yearly exception in its year', () => {
    // The series moves from Feb 28 to Feb 29, so it occurs only in leap years.
    const yearly = series({ freq: 'yearly', interval: 1, end: NEVER }, {
      start: '2028-02-28T09:00:00',
      end: '2028-02-28T10:00:00',
      exceptions: [{ date: '2029-02-28', cancelled: true }, { date: '2032-02-28', cancelled: true }],
    })
    const [result] = editEvent(yearly, { scope: 'all', occurrenceDate: '2028-02-28', changes: changes('2028-02-29T09:00:00', '2028-02-29T10:00:00', yearly.recurrence), newId: 'x' })
    expect(result!.exceptions).toEqual([{ date: '2032-02-29', cancelled: true }])
  })

  it('gives other overrides the fields that the series edit changed', () => {
    const withOverride = { ...weekly, exceptions: [{ date: '2026-12-14', override: changes('2026-12-14T15:00:00', '2026-12-14T15:30:00') }] }
    const renamed = { ...changes('2026-12-02T09:00:00', '2026-12-02T10:00:00'), title: 'Sync' }
    const [result] = editEvent(withOverride, { scope: 'all', occurrenceDate: '2026-12-02', changes: renamed, newId: 'x' })
    // The override keeps its own start. It takes the new title and grows by the same 30 minutes.
    expect(result!.exceptions![0]!.override).toMatchObject({ title: 'Sync', start: '2026-12-14T15:00:00', end: '2026-12-14T16:00:00' })
  })

  it('keeps the remaining count for "following" when only the pattern changes', () => {
    const counted = series({ freq: 'daily', interval: 1, end: { type: 'count', count: 5 } })
    const everyOtherDay: Recurrence = { ...counted.recurrence!, interval: 2 }
    const [old, next] = editEvent(counted, { scope: 'following', occurrenceDate: '2026-12-04', changes: changes('2026-12-04T09:00:00', '2026-12-04T09:30:00', everyOtherDay), newId: 's2' })
    expect(expandEvent(old!, '2026-12-01T00:00:00', '2026-12-31T23:59:59')).toHaveLength(2)
    expect(next!.recurrence!.end).toEqual({ type: 'count', count: 3 })
  })

  it('makes a single event when "all" has no rule', () => {
    const [result] = editEvent(weekly, { scope: 'all', occurrenceDate: '2026-12-02', changes: changes('2026-12-02T09:00:00', '2026-12-02T09:30:00', undefined), newId: 'x' })
    expect(result!.recurrence).toBeUndefined()
  })

  it('splits the series for "following"', () => {
    const counted = series({ freq: 'daily', interval: 1, end: { type: 'count', count: 5 } })
    const [old, next] = editEvent(counted, { scope: 'following', occurrenceDate: '2026-12-04', changes: changes('2026-12-04T10:00:00', '2026-12-04T10:30:00', counted.recurrence), newId: 's2' })
    expect(old!.recurrence!.end).toEqual({ type: 'until', date: '2026-12-03' })
    expect(next).toMatchObject({ id: 's2', start: '2026-12-04T10:00:00' })
    // 2 occurrences stay in the old series, so 3 remain.
    expect(next!.recurrence!.end).toEqual({ type: 'count', count: 3 })
  })

  it('treats "following" on the first occurrence as "all"', () => {
    const result = editEvent(weekly, { scope: 'following', occurrenceDate: '2026-12-02', changes: changes('2026-12-02T10:00:00', '2026-12-02T10:30:00'), newId: 's2' })
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ id: 's1', start: '2026-12-02T10:00:00' })
  })

  it('adds a rule to a single event', () => {
    const single: StoredEvent = { id: 'e1', title: 'One', start: '2026-12-02T09:00:00', end: '2026-12-02T10:00:00', resourceId: 'team' }
    const [result] = editEvent(single, { scope: 'all', changes: changes(single.start, single.end), newId: 'x' })
    expect(result).toMatchObject({ id: 'e1', recurrence: weekly.recurrence })
  })
})

describe('deleteFromEvent', () => {
  const daily = series({ freq: 'daily', interval: 1, end: NEVER }, { exceptions: [{ date: '2026-12-05', cancelled: true }] })

  it('cancels one occurrence for "this"', () => {
    const [result] = deleteFromEvent(daily, 'this', '2026-12-03')
    expect(result!.exceptions!.map(e => e.date)).toEqual(['2026-12-05', '2026-12-03'])
  })

  it('ends the series before the occurrence for "following"', () => {
    const [result] = deleteFromEvent(daily, 'following', '2026-12-04')
    expect(result!.recurrence!.end).toEqual({ type: 'until', date: '2026-12-03' })
    expect(result!.exceptions).toEqual([])
  })

  it('deletes the series for "following" on the first occurrence', () => {
    expect(deleteFromEvent(daily, 'following', '2026-12-02')).toEqual([])
  })
})

describe('isSameRecurrence', () => {
  it('ignores fields that the frequency does not use', () => {
    expect(isSameRecurrence(
      { freq: 'daily', interval: 1, weekdays: [1], monthlyBy: 'date', end: NEVER },
      { freq: 'daily', interval: 1, end: NEVER },
    )).toBe(true)
    expect(isSameRecurrence({ freq: 'weekly', interval: 1, weekdays: [3, 1], end: NEVER }, { freq: 'weekly', interval: 1, weekdays: [1, 3], end: NEVER })).toBe(true)
    expect(isSameRecurrence({ freq: 'daily', interval: 1, end: NEVER }, undefined)).toBe(false)
  })
})
