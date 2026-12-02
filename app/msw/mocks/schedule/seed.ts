import type { Dayjs } from 'dayjs/esm'
import type { OccurrenceException, StoredEvent } from '~/pages/schedule/utils/recurrence'
import dayjs from 'dayjs/esm'
import { DAY_FORMAT, mondayOf, occurrenceDates } from '~/pages/schedule/utils/recurrence'
import { API_DATE_FORMAT, MONTHLY_BY, RECURRENCE_FREQ } from '~/services/schedule'

/** The seed fills this many weeks before and after the current week. */
const WEEKS_AROUND = 26

/**
 * A Monday. The series start in its week.
 * The week numbers of the draws count from it.
 * Neither moves with today, so a date keeps its events when today moves to another week.
 */
const EPOCH_MONDAY = dayjs('2024-01-01')

/** The ids in `calendars.mock.json`. */
type CalendarId = 'personal' | 'learning' | 'product-team' | 'support'

type EventFields = NonNullable<OccurrenceException['override']>

/** A one-off event of a week. `build` gets the event id that the seed makes from `key`. */
type Candidate = [key: string, probability: number, build: (id: string) => StoredEvent | StoredEvent[]]

function at(day: Dayjs, hour: number, minute = 0) {
  return day.hour(hour).minute(minute).second(0).millisecond(0)
}

function timedFields(resourceId: CalendarId, title: string, start: Dayjs, minutes: number): EventFields {
  return {
    title,
    resourceId,
    allDay: false,
    start: start.format(API_DATE_FORMAT),
    end: start.add(minutes, 'minute').format(API_DATE_FORMAT),
  }
}

function timed(id: string, resourceId: CalendarId, title: string, start: Dayjs, minutes: number): StoredEvent {
  return { id, ...timedFields(resourceId, title, start, minutes) }
}

function allDay(id: string, resourceId: CalendarId, title: string, day: Dayjs, days = 1): StoredEvent {
  return {
    id,
    title,
    resourceId,
    allDay: true,
    start: at(day, 0).format(API_DATE_FORMAT),
    end: at(day.add(days - 1, 'day'), 23, 59).second(59).format(API_DATE_FORMAT),
  }
}

/** A stable pseudo-random number in [0, 1) for a week and a key. */
function chance(week: number, key: string) {
  let hash = week * 31
  for (const char of key) hash = (hash * 31 + char.charCodeAt(0)) | 0
  const value = Math.sin(hash) * 10000
  return value - Math.floor(value)
}

function firstDateFrom(event: StoredEvent, from: string) {
  for (const date of occurrenceDates(event)) {
    if (date >= from) return date
  }
  return undefined
}

/** The series have fixed dates. Their exceptions are in the weeks around `monday`. */
function seriesEvents(monday: Dayjs): StoredEvent[] {
  const standup: StoredEvent = {
    ...timed('daily-standup', 'product-team', 'Daily standup', at(EPOCH_MONDAY, 9, 30), 15),
    recurrence: { freq: RECURRENCE_FREQ.WEEKLY, interval: 1, weekdays: [1, 2, 3, 4, 5], end: { type: 'never' } },
  }
  const thursday = monday.add(3, 'day')
  standup.exceptions = [
    { date: thursday.format(DAY_FORMAT), override: timedFields('product-team', 'Daily standup', at(thursday, 10, 30), 15) },
    { date: monday.add(9, 'day').format(DAY_FORMAT), cancelled: true },
  ]

  const oneOnOne: StoredEvent = {
    ...timed('one-on-one', 'product-team', '1:1 with manager', at(EPOCH_MONDAY.add(3, 'day'), 11), 30),
    recurrence: { freq: RECURRENCE_FREQ.WEEKLY, interval: 1, weekdays: [4], end: { type: 'never' } },
  }

  const sprintReview: StoredEvent = {
    ...timed('sprint-review', 'product-team', 'Sprint review', at(EPOCH_MONDAY.add(4, 'day'), 16), 60),
    recurrence: { freq: RECURRENCE_FREQ.WEEKLY, interval: 2, weekdays: [5], end: { type: 'never' } },
  }
  // The first review on or after this Monday runs longer, so an override with its own length shows.
  const longReview = firstDateFrom(sprintReview, monday.format(DAY_FORMAT))
  if (longReview) {
    sprintReview.exceptions = [{
      date: longReview,
      override: timedFields('product-team', 'Sprint review and demo', at(dayjs(longReview), 15, 30), 90),
    }]
  }

  const onCall: StoredEvent = {
    ...allDay('on-call', 'support', 'On-call', dayjs('2024-01-09')),
    recurrence: { freq: RECURRENCE_FREQ.MONTHLY, interval: 1, monthlyBy: MONTHLY_BY.NTH_WEEKDAY, end: { type: 'never' } },
  }

  const anniversary: StoredEvent = {
    ...allDay('team-anniversary', 'personal', 'Team anniversary', dayjs('2024-12-15')),
    recurrence: { freq: RECURRENCE_FREQ.YEARLY, interval: 1, end: { type: 'never' } },
  }

  return [standup, oneOnOne, sprintReview, onCall, anniversary]
}

/**
 * The one-off events of one week.
 * `showcase` adds the layout edge cases, so the current week always shows them.
 */
function weekEvents(monday: Dayjs, showcase: boolean): StoredEvent[] {
  const week = Math.round(monday.diff(EPOCH_MONDAY, 'day') / 7)
  const id = (key: string) => `seed-${week}-${key}`
  const pick = <T>(key: string, options: T[]): T => options[Math.floor(chance(week, key) * options.length)]!
  const [mon, tue, wed, thu, fri, sat, sun] = Array.from({ length: 7 }, (_, i) => monday.add(i, 'day')) as [Dayjs, Dayjs, Dayjs, Dayjs, Dayjs, Dayjs, Dayjs]

  const events: StoredEvent[] = []
  if (mon.date() <= 7) events.push(timed(id('monthly-planning'), 'product-team', 'Monthly planning', at(mon, 9), 90))

  const candidates: Candidate[] = [
    ['gym-1', 0.7, id => timed(id, 'personal', 'Gym session', at(tue, pick('gym-1-time', [7, 18]), 30), 60)],
    ['gym-2', 0.6, id => timed(id, 'personal', 'Gym session', at(thu, pick('gym-2-time', [7, 18]), 30), 60)],
    ['design-review', 0.5, id => timed(id, 'product-team', 'Design review', at(pick('design-review-day', [tue, wed]), 13), 60)],
    ['typescript', 0.5, id => timed(id, 'learning', 'TypeScript course', at(tue, 20), 90)],
    ['reading', 0.5, id => timed(id, 'learning', 'Reading time', at(thu, 21), 60)],
    ['bug-triage', 0.5, id => timed(id, 'support', 'Bug triage', at(pick('bug-triage-day', [wed, thu]), 14), 60)],
    // When it occurs, it overlaps the standup.
    ['escalation', 0.3, id => timed(id, 'support', 'Customer escalation', at(pick('escalation-day', [mon, tue, wed]), 9, 30), 75)],
    ['lunch', 0.4, id => timed(id, 'personal', pick('lunch-title', ['Lunch with Mai', 'Team lunch', 'Lunch with Ken']), at(pick('lunch-day', [wed, fri]), 12), 60)],
    ['errand', 0.25, id => timed(id, 'personal', pick('errand-title', ['Dentist appointment', 'Haircut', 'Car service']), at(pick('errand-day', [mon, wed, sat]), pick('errand-time', [8, 17])), 45)],
    ['meetup', 0.15, id => timed(id, 'learning', 'Vue meetup', at(fri, 19), 120)],
    ['family-dinner', 0.3, id => timed(id, 'personal', 'Family dinner', at(sun, 18, 30), 150)],
    ['weekend-trip', 0.12, id => allDay(id, 'personal', 'Weekend trip', sat, 2)],
    ['offsite', 0.06, id => allDay(id, 'product-team', 'Team offsite', tue, 2)],
  ]
  const edgeCases: Candidate[] = [
    ['support-rotation', 0.25, id => ({ ...allDay(id, 'support', 'Support rotation', wed, 3), color: 'var(--color-rose-500)' })],
    // It ends after midnight, so it has a segment in two days.
    ['night-deploy', 0.2, id => timed(id, 'product-team', 'Night deploy', at(wed, 22, 30), 210)],
    // A timed event of more than 24 hours. The all-day row shows it.
    ['conference', 0.06, id => timed(id, 'learning', 'Conference trip', at(thu, 9), 56 * 60)],
    // Two events that overlap on different calendars.
    ['release', 0.25, id => [
      timed(`${id}-checklist`, 'product-team', 'Release checklist', at(thu, 9), 60),
      timed(`${id}-design-sync`, 'personal', 'Design sync', at(thu, 9, 30), 60),
    ]],
  ]

  const draw = (list: Candidate[], always: boolean) => list
    .filter(([key, probability]) => always || chance(week, key) < probability)
    .flatMap(([key, , build]) => build(id(key)))
  return [...events, ...draw(candidates, false), ...draw(edgeCases, showcase)]
}

/**
 * Builds the mock events around `today`.
 * The same `today` gives the same events, so a reload shows the same calendar.
 */
export function seedEvents(today: Dayjs): StoredEvent[] {
  const monday = mondayOf(today).startOf('day')
  const events = seriesEvents(monday)
  for (let offset = -WEEKS_AROUND; offset <= WEEKS_AROUND; offset++)
    events.push(...weekEvents(monday.add(offset, 'week'), offset === 0))
  return events
}
