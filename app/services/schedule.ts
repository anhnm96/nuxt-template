export function getScheduleList(start: string, end: string, type: string) {
  return useNuxtApp().$api<ApiResponse<ScheduleListResponse>>('/schedule/list', {
    query: {
      start,
      end,
      widget: false,
      type,
    },
  })
}

/** Local date-time format of `start` and `end`. It has no offset. */
export const API_DATE_FORMAT = 'YYYY-MM-DDTHH:mm:ss'

/**
 * The caller shows errors as a toast, so these calls disable the global alert dialog.
 */
const WRITE_OPTIONS = { showAlertOnError: false } as const

export function createEvent(input: ScheduleEventInput) {
  return useNuxtApp().$api<ApiResponse<ScheduleEvent>>('/schedule/events', {
    ...WRITE_OPTIONS,
    method: 'POST',
    body: input,
  })
}

/**
 * `id` is the series id for an occurrence, or the event id for a single event.
 * `occurrenceDate` names the occurrence that the user edited; a single event ignores it.
 */
export function updateEvent(id: string, body: { scope: EditScope, occurrenceDate?: string, changes: ScheduleEventInput }) {
  return useNuxtApp().$api<ApiResponse<null>>(`/schedule/events/${encodeURIComponent(id)}`, {
    ...WRITE_OPTIONS,
    method: 'PATCH',
    body,
  })
}

export function deleteEvent(id: string, params: { scope: EditScope, occurrenceDate?: string }) {
  return useNuxtApp().$api<ApiResponse<null>>(`/schedule/events/${encodeURIComponent(id)}`, {
    ...WRITE_OPTIONS,
    method: 'DELETE',
    query: params,
  })
}

/** Which occurrences of a series an edit or a delete applies to. */
export const EDIT_SCOPE = {
  THIS: 'this',
  FOLLOWING: 'following',
  ALL: 'all',
} as const
export type EditScope = ValueOf<typeof EDIT_SCOPE>

export const RECURRENCE_FREQ = {
  DAILY: 'daily',
  WEEKLY: 'weekly',
  MONTHLY: 'monthly',
  YEARLY: 'yearly',
} as const
export type RecurrenceFreq = ValueOf<typeof RECURRENCE_FREQ>

export const MONTHLY_BY = {
  DATE: 'date',
  NTH_WEEKDAY: 'nthWeekday',
} as const
export type MonthlyBy = ValueOf<typeof MONTHLY_BY>

export type RecurrenceEnd
  = | { type: 'never' }
    | { type: 'count', count: number }
    /** `date` is `YYYY-MM-DD` and inclusive. */
    | { type: 'until', date: string }

/**
 * A repeat rule. The series start supplies the time of day, the default weekday,
 * the day of the month and the nth weekday.
 */
export interface Recurrence {
  freq: RecurrenceFreq
  /** Repeat every `interval` days, weeks, months or years. */
  interval: number
  /** Weekly only. 0 is Sunday, as in dayjs. */
  weekdays?: number[]
  /** Monthly only. */
  monthlyBy?: MonthlyBy
  end: RecurrenceEnd
}

/** The fields that the create/edit form writes. */
export interface ScheduleEventInput {
  title: string
  /** `YYYY-MM-DDTHH:mm:ss`, local time. */
  start: string
  /** `YYYY-MM-DDTHH:mm:ss`, local time. An all-day event ends at 23:59:59 of its last day. */
  end: string
  allDay: boolean
  resourceId: string
  recurrence?: Recurrence
}

export interface ScheduleListResponse {
  /** Calendars, grouped for the sidebar / timeline rows. */
  calendars: CalendarGroup[]
  events: ScheduleEvent[]
}

/** A group of calendars, e.g. "Owned Calendars". */
export interface CalendarGroup {
  id: string
  title: string
  children: CalendarItem[]
}

/** A single calendar — one checkbox in the sidebar, one row on the timeline. */
export interface CalendarItem {
  id: string
  title: string
  /** Any CSS color value, e.g. `var(--color-blue-500)`. */
  color: string
}

export interface ScheduleEvent {
  id: string
  title: string
  /** ISO date-time string. */
  start: string
  /** ISO date-time string. */
  end: string
  /** Id of the calendar this event belongs to. */
  resourceId: string
  allDay?: boolean
  /** Per-event color override; falls back to its calendar's color. */
  color?: string
  /** Set on an occurrence of a repeating series. The id of the series. */
  seriesId?: string
  /**
   * Set on an occurrence. The `YYYY-MM-DD` date that the rule gave this occurrence.
   * It stays the same when the occurrence moves to another day.
   */
  occurrenceDate?: string
  /** Set on an occurrence. The rule of its series. */
  recurrence?: Recurrence
}

/**
 * A `ScheduleEvent` prepared for display: timestamps resolved to ms and the
 * color resolved against its calendar.
 */
export interface ScheduleEventUI extends Omit<ScheduleEvent, 'start' | 'end'> {
  start: number
  end: number
  /** `false` for all-day events. */
  timed: boolean
  color: string
  /** Title of the calendar this event belongs to. */
  calendarTitle: string
}
