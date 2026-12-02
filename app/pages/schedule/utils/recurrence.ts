import type { Dayjs } from 'dayjs/esm'
import type { EditScope, Recurrence, ScheduleEvent, ScheduleEventInput } from '~/services/schedule'
import dayjs from 'dayjs/esm'
import { API_DATE_FORMAT, EDIT_SCOPE, MONTHLY_BY, RECURRENCE_FREQ } from '~/services/schedule'

export const DAY_FORMAT = 'YYYY-MM-DD'

/**
 * Stops a rule that can never produce a date, for example "every 50 years on Feb 29".
 * No real rule scans this many candidates before it reaches a range that the page shows.
 */
const MAX_CANDIDATES = 20_000

/** A change to one occurrence of a series, keyed by the date that the rule gave it. */
export interface OccurrenceException {
  /** `YYYY-MM-DD`. The date that the rule gave the occurrence. */
  date: string
  cancelled?: boolean
  override?: Omit<ScheduleEventInput, 'recurrence'>
}

/** An event as the backend stores it: one record for a whole series. */
export interface StoredEvent {
  id: string
  title: string
  start: string
  end: string
  resourceId: string
  allDay?: boolean
  color?: string
  recurrence?: Recurrence
  exceptions?: OccurrenceException[]
}

/** Monday-first position of a dayjs weekday (0 = Sunday). */
function mondayIndex(weekday: number) {
  return (weekday + 6) % 7
}

/** The Monday of the week that contains `day`, at the same time of day. */
export function mondayOf(day: Dayjs) {
  return day.subtract(mondayIndex(day.day()), 'day')
}

function* candidateDates(first: Dayjs, rule: Recurrence): Generator<Dayjs> {
  const interval = Math.max(1, rule.interval)

  for (let k = 0; k < MAX_CANDIDATES; k++) {
    switch (rule.freq) {
      case RECURRENCE_FREQ.DAILY:
        yield first.add(k * interval, 'day')
        break
      case RECURRENCE_FREQ.WEEKLY: {
        const weekdays = rule.weekdays?.length ? rule.weekdays : [first.day()]
        const sorted = [...new Set(weekdays)].sort((a, b) => mondayIndex(a) - mondayIndex(b))
        const monday = mondayOf(first).add(k * interval, 'week')
        for (const weekday of sorted) {
          const date = monday.add(mondayIndex(weekday), 'day')
          if (!date.isBefore(first, 'day')) yield date
        }
        break
      }
      case RECURRENCE_FREQ.MONTHLY: {
        const month = first.startOf('month').add(k * interval, 'month')
        let day = first.date()
        if (rule.monthlyBy === MONTHLY_BY.NTH_WEEKDAY) {
          const nth = Math.ceil(first.date() / 7)
          day = 1 + ((first.day() - month.day() + 7) % 7) + (nth - 1) * 7
        }
        // A month without this day has no occurrence, as in RFC 5545.
        if (day <= month.daysInMonth()) yield month.date(day)
        break
      }
      case RECURRENCE_FREQ.YEARLY: {
        const date = dayjs(new Date(first.year() + k * interval, first.month(), first.date()))
        // In a common year, `Date` changes Feb 29 to Mar 1. That year has no occurrence.
        if (date.month() === first.month()) yield date
        break
      }
    }
  }
}

/**
 * Yields the `YYYY-MM-DD` dates of a series in order and applies its end condition.
 * A cancelled occurrence still counts toward a `count` end, as in RFC 5545.
 */
export function* occurrenceDates(event: Pick<StoredEvent, 'start' | 'recurrence'>): Generator<string> {
  const rule = event.recurrence
  if (!rule) {
    yield event.start.slice(0, 10)
    return
  }
  let count = 0
  for (const date of candidateDates(dayjs(event.start).startOf('day'), rule)) {
    const day = date.format(DAY_FORMAT)
    if (rule.end.type === 'until' && day > rule.end.date) return
    if (rule.end.type === 'count' && count >= rule.end.count) return
    count++
    yield day
  }
}

export function firstOccurrenceDate(event: Pick<StoredEvent, 'start' | 'recurrence'>) {
  return occurrenceDates(event).next().value as string | undefined
}

function countOccurrencesBefore(event: StoredEvent, date: string) {
  let count = 0
  for (const day of occurrenceDates(event)) {
    if (day >= date) break
    count++
  }
  return count
}

function durationMs(item: { start: string, end: string }) {
  return dayjs(item.end).diff(dayjs(item.start))
}

/** The start that the rule gives an occurrence, before any override. */
function ruleStart(event: StoredEvent, date: string) {
  return `${date}T${event.start.slice(11)}`
}

/** `start` and `end` are `API_DATE_FORMAT` strings, so they compare as text. */
function overlaps(item: { start: string, end: string }, rangeStart: string, rangeEnd: string) {
  return item.start <= rangeEnd && item.end >= rangeStart
}

/**
 * Returns the occurrences of `event` that overlap `[rangeStart, rangeEnd]`.
 * Both bounds are `API_DATE_FORMAT` strings and inclusive.
 * An event without a rule returns itself.
 */
export function expandEvent(event: StoredEvent, rangeStart: string, rangeEnd: string): ScheduleEvent[] {
  const { exceptions: _exceptions, recurrence, ...base } = event
  if (!recurrence) return overlaps(event, rangeStart, rangeEnd) ? [base] : []

  const duration = durationMs(event)
  const lastDay = rangeEnd.slice(0, 10)
  const exceptions = new Map(event.exceptions?.map(e => [e.date, e]))
  const result: ScheduleEvent[] = []

  for (const date of occurrenceDates(event)) {
    // An occurrence that starts after the range cannot overlap it.
    // Overrides that move an occurrence earlier than its rule date are not searched for.
    if (date > lastDay) break
    const exception = exceptions.get(date)
    if (exception?.cancelled) continue

    const start = ruleStart(event, date)
    const occurrence: ScheduleEvent = {
      ...base,
      start,
      end: dayjs(start).add(duration, 'ms').format(API_DATE_FORMAT),
      ...exception?.override,
      id: `${event.id}__${date}`,
      seriesId: event.id,
      occurrenceDate: date,
      recurrence,
    }
    if (overlaps(occurrence, rangeStart, rangeEnd)) result.push(occurrence)
  }
  return result
}

/** Compares two rules by meaning. Fields that the frequency ignores do not count. */
export function isSameRecurrence(a?: Recurrence, b?: Recurrence) {
  return JSON.stringify(normalizeRecurrence(a)) === JSON.stringify(normalizeRecurrence(b))
}

/** Compares two rules without their end conditions. Rules that match give the same dates. */
function isSamePattern(a?: Recurrence, b?: Recurrence) {
  const never = { type: 'never' } as const
  return isSameRecurrence(a && { ...a, end: never }, b && { ...b, end: never })
}

function normalizeRecurrence(rule?: Recurrence) {
  if (!rule) return null
  return {
    freq: rule.freq,
    interval: Math.max(1, rule.interval),
    weekdays: rule.freq === RECURRENCE_FREQ.WEEKLY ? [...new Set(rule.weekdays ?? [])].sort() : undefined,
    monthlyBy: rule.freq === RECURRENCE_FREQ.MONTHLY ? (rule.monthlyBy ?? MONTHLY_BY.DATE) : undefined,
    end: rule.end,
  }
}

/** Moves the weekdays of a weekly rule by `days`, so they follow a moved series start. */
function shiftWeekdays(rule: Recurrence, days: number): Recurrence {
  if (rule.freq !== RECURRENCE_FREQ.WEEKLY || !rule.weekdays?.length || days % 7 === 0) return rule
  const weekdays = [...new Set(rule.weekdays.map(d => (((d + days) % 7) + 7) % 7))].sort()
  return { ...rule, weekdays }
}

function dayDiff(from: string, to: string) {
  return dayjs(to).startOf('day').diff(dayjs(from).startOf('day'), 'day')
}

function addDays(date: string, days: number) {
  return dayjs(date).add(days, 'day').format(DAY_FORMAT)
}

function addMs(value: string, ms: number) {
  return dayjs(value).add(ms, 'ms').format(API_DATE_FORMAT)
}

function upsertException(event: StoredEvent, exception: OccurrenceException): StoredEvent {
  const exceptions = (event.exceptions ?? []).filter(e => e.date !== exception.date)
  return { ...event, exceptions: [...exceptions, exception] }
}

function inputFields({ title, start, end, allDay, resourceId }: ScheduleEventInput) {
  return { title, start, end, allDay, resourceId }
}

/** A color override belongs to the old calendar. A move to another calendar drops it. */
function keptColor(event: StoredEvent, changes: ScheduleEventInput) {
  return changes.resourceId === event.resourceId ? event.color : undefined
}

/** Ends a series on the day before `date`. */
function truncateBefore(event: StoredEvent, date: string): StoredEvent {
  return {
    ...event,
    recurrence: { ...event.recurrence!, end: { type: 'until', date: addDays(date, -1) } },
    exceptions: event.exceptions?.filter(e => e.date < date),
  }
}

/**
 * Yields each occurrence with its slot: a number that a moved series keeps.
 *
 * A monthly or yearly slot is the month or year count from the series start. A move cannot
 * then give an exception to another month or year when the new rule skips one.
 * A daily or weekly slot is the position in the series.
 */
function* occurrenceSlots(event: StoredEvent): Generator<[slot: number, date: string]> {
  const freq = event.recurrence!.freq
  const firstMonth = dayjs(event.start).startOf('month')
  let position = 0
  for (const date of occurrenceDates(event)) {
    if (freq === RECURRENCE_FREQ.MONTHLY) yield [dayjs(date).diff(firstMonth, 'month'), date]
    else if (freq === RECURRENCE_FREQ.YEARLY) yield [dayjs(date).year() - firstMonth.year(), date]
    else yield [position, date]
    position++
  }
}

/**
 * Moves the exceptions of `from` onto the occurrences of `to`, slot by slot.
 *
 * A cancelled date stays cancelled, so it still counts toward a `count` end.
 * An exception whose slot is not in `to` no longer applies, and it is dropped.
 * The edited occurrence keeps an override only when it had one; the override then holds `changes`.
 * Other overrides move by `moveMs` and take the fields that the series edit changed.
 */
function moveExceptions(from: StoredEvent, to: StoredEvent, editedDate: string, changes: ScheduleEventInput, moveMs: number) {
  const exceptions = from.exceptions ?? []
  if (!exceptions.length) return undefined
  const lastDate = exceptions.reduce((max, e) => (e.date > max ? e.date : max), '')

  const slotOf = new Map<string, number>()
  for (const [slot, date] of occurrenceSlots(from)) {
    if (date > lastDate) break
    slotOf.set(date, slot)
  }
  const lastSlot = Math.max(-1, ...slotOf.values())
  const dateOf = new Map<number, string>()
  for (const [slot, date] of occurrenceSlots(to)) {
    if (slot > lastSlot) break
    dateOf.set(slot, date)
  }

  const durationChange = durationMs(changes) - durationMs(from)
  const result: OccurrenceException[] = []
  for (const exception of exceptions) {
    const slot = slotOf.get(exception.date)
    const date = slot === undefined ? undefined : dateOf.get(slot)
    if (!date) continue
    if (exception.cancelled) {
      result.push({ date, cancelled: true })
    } else if (exception.date === editedDate) {
      result.push({ date, override: inputFields(changes) })
    } else if (exception.override) {
      const override = exception.override
      const start = addMs(override.start, moveMs)
      result.push({
        date,
        override: {
          title: changes.title !== from.title ? changes.title : override.title,
          resourceId: changes.resourceId !== from.resourceId ? changes.resourceId : override.resourceId,
          allDay: changes.allDay !== !!from.allDay ? changes.allDay : override.allDay,
          start,
          end: addMs(start, durationMs(override) + durationChange),
        },
      })
    }
  }
  return result.length ? result : undefined
}

/**
 * Applies `changes` to a whole series.
 *
 * The series moves by the amount that the edited occurrence moved from where it showed.
 * When the rule gives the same dates, weekly weekdays and the exceptions follow the start.
 * A rule that gives other dates drops the exceptions, because they no longer apply.
 */
function editAll(event: StoredEvent, occurrenceDate: string, changes: ScheduleEventInput): StoredEvent {
  const override = event.exceptions?.find(e => e.date === occurrenceDate)?.override
  const moveMs = dayjs(changes.start).diff(dayjs(override?.start ?? ruleStart(event, occurrenceDate)))
  const start = addMs(event.start, moveMs)
  const end = addMs(start, durationMs(changes))

  const result: StoredEvent = { id: event.id, color: keptColor(event, changes), ...inputFields(changes), start, end }
  if (!changes.recurrence) return result
  if (!isSamePattern(changes.recurrence, event.recurrence)) return { ...result, recurrence: changes.recurrence }

  result.recurrence = { ...shiftWeekdays(event.recurrence!, dayDiff(event.start, start)), end: changes.recurrence.end }
  const exceptions = moveExceptions(event, result, occurrenceDate, changes, moveMs)
  if (exceptions) result.exceptions = exceptions
  return result
}

/**
 * Ends `event` before the occurrence and starts a new series at it.
 * The new series is the tail of the old one, with `changes` applied as for `all`.
 */
function editFollowing(event: StoredEvent, occurrenceDate: string, changes: ScheduleEventInput, newId: string): StoredEvent[] {
  const head = truncateBefore(event, occurrenceDate)
  if (!changes.recurrence) return [head, { id: newId, color: keptColor(event, changes), ...inputFields(changes) }]

  // The two parts together keep the original number of occurrences.
  // The form shows the count of the old series, so an unchanged end means the remaining count.
  const oldEnd = event.recurrence!.end
  let tailEnd = oldEnd
  if (oldEnd.type === 'count')
    tailEnd = { type: 'count', count: oldEnd.count - countOccurrencesBefore(event, occurrenceDate) }
  const endUnchanged = JSON.stringify(changes.recurrence.end) === JSON.stringify(oldEnd)

  const tailStart = ruleStart(event, occurrenceDate)
  const tail: StoredEvent = {
    ...event,
    id: newId,
    start: tailStart,
    end: addMs(tailStart, durationMs(event)),
    recurrence: { ...event.recurrence!, end: tailEnd },
    exceptions: event.exceptions?.filter(e => e.date >= occurrenceDate),
  }
  const tailChanges = endUnchanged ? { ...changes, recurrence: { ...changes.recurrence, end: tailEnd } } : changes
  return [head, editAll(tail, occurrenceDate, tailChanges)]
}

export interface EditRequest {
  scope: EditScope
  /** Required for an occurrence of a series. */
  occurrenceDate?: string
  changes: ScheduleEventInput
  /** The id for a new series. Only `following` uses it. */
  newId: string
}

/**
 * Applies an edit to a stored event and returns the records that replace it.
 * `following` on the first occurrence acts as `all`.
 */
export function editEvent(event: StoredEvent, { scope, occurrenceDate, changes, newId }: EditRequest): StoredEvent[] {
  if (!event.recurrence) {
    const result: StoredEvent = { id: event.id, color: keptColor(event, changes), ...inputFields(changes) }
    if (changes.recurrence) result.recurrence = changes.recurrence
    return [result]
  }
  const date = occurrenceDate ?? firstOccurrenceDate(event)!

  if (scope === EDIT_SCOPE.THIS)
    return [upsertException(event, { date, override: inputFields(changes) })]
  if (scope === EDIT_SCOPE.FOLLOWING && date !== firstOccurrenceDate(event))
    return editFollowing(event, date, changes, newId)
  return [editAll(event, date, changes)]
}

/**
 * Applies a delete to a stored event and returns the records that replace it.
 * An empty array deletes the event.
 */
export function deleteFromEvent(event: StoredEvent, scope: EditScope, occurrenceDate?: string): StoredEvent[] {
  if (!event.recurrence || !occurrenceDate || scope === EDIT_SCOPE.ALL) return []
  if (scope === EDIT_SCOPE.THIS)
    return [upsertException(event, { date: occurrenceDate, cancelled: true })]
  if (occurrenceDate === firstOccurrenceDate(event)) return []
  return [truncateBefore(event, occurrenceDate)]
}
