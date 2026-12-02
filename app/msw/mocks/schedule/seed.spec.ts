import dayjs from 'dayjs/esm'
import { describe, expect, it } from 'vitest'
import { expandEvent } from '~/pages/schedule/utils/recurrence'
import calendars from './calendars.mock.json'
import { seedEvents } from './seed'

// A Wednesday. Its week runs from Mon 2026-11-30 to Sun 2026-12-06.
const TODAY = dayjs('2026-12-02T15:00:00')

function shownBetween(today: dayjs.Dayjs, start: string, end: string) {
  return seedEvents(today).flatMap(event => expandEvent(event, `${start}T00:00:00`, `${end}T23:59:59`))
}

describe('seedEvents', () => {
  it('gives the same events for the same date', () => {
    expect(seedEvents(TODAY)).toEqual(seedEvents(dayjs('2026-12-04T08:00:00')))
  })

  it('uses only known calendars and gives each event a positive length', () => {
    const ids = new Set(calendars.flatMap(group => group.children.map(c => c.id)))
    for (const event of seedEvents(TODAY)) {
      expect(ids).toContain(event.resourceId)
      expect(event.end > event.start).toBe(true)
    }
  })

  it('shows the series, their exceptions and the layout edge cases in the current week', () => {
    const shown = shownBetween(TODAY, '2026-11-30', '2026-12-06')
    const titles = shown.map(e => e.title)
    expect(titles).toEqual(expect.arrayContaining([
      'Daily standup',
      '1:1 with manager',
      'Support rotation',
      'Night deploy',
      'Conference trip',
      'Release checklist',
      'Design sync',
    ]))
    // Thursday's standup moved to 10:30.
    expect(shown).toContainEqual(expect.objectContaining({ title: 'Daily standup', occurrenceDate: '2026-12-03', start: '2026-12-03T10:30:00' }))
  })

  it('cancels the Wednesday standup of the next week', () => {
    const standups = shownBetween(TODAY, '2026-12-07', '2026-12-13').filter(e => e.seriesId === 'daily-standup')
    expect(standups.map(e => e.occurrenceDate)).toEqual(['2026-12-07', '2026-12-08', '2026-12-10', '2026-12-11'])
  })

  it('gives a week the same events when the seed date moves to another week', () => {
    // Two weeks, so that the two-weekly sprint review shows. Neither seed date has them as its current week.
    const weeks = (today: dayjs.Dayjs) => shownBetween(today, '2027-01-04', '2027-01-17')
    expect(weeks(TODAY.add(1, 'week'))).toEqual(weeks(TODAY))
    expect(weeks(TODAY).map(e => e.title)).toContain('Sprint review')
  })

  it('fills the weeks far from the seed date', () => {
    expect(shownBetween(TODAY, '2027-04-05', '2027-04-11').length).toBeGreaterThan(5)
    expect(shownBetween(TODAY, '2026-07-06', '2026-07-12').length).toBeGreaterThan(5)
  })
})
