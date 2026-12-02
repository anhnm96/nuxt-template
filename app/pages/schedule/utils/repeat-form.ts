import type { MonthlyBy, Recurrence, RecurrenceEnd } from '~/services/schedule'
import dayjs from 'dayjs/esm'
import { MONTHLY_BY, RECURRENCE_FREQ } from '~/services/schedule'

/**
 * The choices of the unit select. The weekday shortcuts are not rule types:
 * they fill in a weekly rule with fixed weekdays.
 */
export const REPEAT_UNIT = {
  DAILY: 'daily',
  WEEKDAYS: 'weekdays',
  MON_WED_FRI: 'monWedFri',
  TUE_THU: 'tueThu',
  WEEKLY: 'weekly',
  MONTHLY: 'monthly',
  YEARLY: 'yearly',
} as const
export type RepeatUnit = ValueOf<typeof REPEAT_UNIT>

const SHORTCUT_WEEKDAYS: Partial<Record<RepeatUnit, number[]>> = {
  [REPEAT_UNIT.WEEKDAYS]: [1, 2, 3, 4, 5],
  [REPEAT_UNIT.MON_WED_FRI]: [1, 3, 5],
  [REPEAT_UNIT.TUE_THU]: [2, 4],
}

/** Units that show the interval select. A shortcut always repeats every week. */
export const UNITS_WITH_INTERVAL: RepeatUnit[] = [REPEAT_UNIT.DAILY, REPEAT_UNIT.WEEKLY, REPEAT_UNIT.MONTHLY, REPEAT_UNIT.YEARLY]

export const REPEAT_END = {
  NEVER: 'never',
  COUNT: 'count',
  UNTIL: 'until',
} as const
export type RepeatEndType = ValueOf<typeof REPEAT_END>

/** Monday-first, as the week grid shows days. 0 is Sunday. */
export const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0]

export const repeatIntervalOptions = Array.from({ length: 50 }, (_, i) => ({ label: String(i + 1), value: i + 1 }))

export interface RepeatForm {
  unit: RepeatUnit
  /** Used when `unit` is weekly. */
  weekdays: number[]
  monthlyBy: MonthlyBy
  interval: number
  endType: RepeatEndType
  count: number
  /** `YYYY-MM-DD` */
  untilDate: string
}

/** `startDate` is `YYYY-MM-DD`. A weekly rule starts on its weekday. */
export function defaultRepeatForm(startDate: string): RepeatForm {
  return {
    unit: REPEAT_UNIT.WEEKLY,
    weekdays: [dayjs(startDate).day()],
    monthlyBy: MONTHLY_BY.DATE,
    interval: 1,
    endType: REPEAT_END.NEVER,
    count: 10,
    untilDate: startDate,
  }
}

export function repeatFormToRecurrence(form: RepeatForm, startDate: string): Recurrence {
  let end: RecurrenceEnd = { type: 'never' }
  if (form.endType === REPEAT_END.COUNT) end = { type: 'count', count: form.count }
  else if (form.endType === REPEAT_END.UNTIL) end = { type: 'until', date: form.untilDate }

  const shortcut = SHORTCUT_WEEKDAYS[form.unit]
  if (shortcut) return { freq: RECURRENCE_FREQ.WEEKLY, interval: 1, weekdays: [...shortcut], end }

  switch (form.unit) {
    case REPEAT_UNIT.WEEKLY: {
      const weekdays = form.weekdays.length ? [...form.weekdays].sort() : [dayjs(startDate).day()]
      return { freq: RECURRENCE_FREQ.WEEKLY, interval: form.interval, weekdays, end }
    }
    case REPEAT_UNIT.MONTHLY:
      return { freq: RECURRENCE_FREQ.MONTHLY, interval: form.interval, monthlyBy: form.monthlyBy, end }
    case REPEAT_UNIT.YEARLY:
      return { freq: RECURRENCE_FREQ.YEARLY, interval: form.interval, end }
    default:
      return { freq: RECURRENCE_FREQ.DAILY, interval: form.interval, end }
  }
}

function sameDays(a: number[], b: number[]) {
  return a.length === b.length && [...a].sort().every((d, i) => d === [...b].sort()[i])
}

/** A weekly rule that matches a shortcut shows as that shortcut. */
export function recurrenceToRepeatForm(rule: Recurrence, startDate: string): RepeatForm {
  const form = defaultRepeatForm(startDate)
  form.interval = rule.interval
  if (rule.end.type === 'count') {
    form.endType = REPEAT_END.COUNT
    form.count = rule.end.count
  } else if (rule.end.type === 'until') {
    form.endType = REPEAT_END.UNTIL
    form.untilDate = rule.end.date
  }

  switch (rule.freq) {
    case RECURRENCE_FREQ.WEEKLY: {
      const weekdays = rule.weekdays?.length ? rule.weekdays : form.weekdays
      const shortcut = rule.interval === 1
        ? (Object.entries(SHORTCUT_WEEKDAYS).find(([, days]) => sameDays(days, weekdays))?.[0] as RepeatUnit | undefined)
        : undefined
      form.unit = shortcut ?? REPEAT_UNIT.WEEKLY
      form.weekdays = [...weekdays]
      break
    }
    case RECURRENCE_FREQ.MONTHLY:
      form.unit = REPEAT_UNIT.MONTHLY
      form.monthlyBy = rule.monthlyBy ?? MONTHLY_BY.DATE
      break
    case RECURRENCE_FREQ.YEARLY:
      form.unit = REPEAT_UNIT.YEARLY
      break
    default:
      form.unit = REPEAT_UNIT.DAILY
  }
  return form
}

/** The `t` of vue-i18n, in the call form that this file uses. */
type Translate = (key: string, named?: Record<string, unknown>, plural?: number) => string

/** The nth weekday of the month that `date` falls on, from 1 to 5. */
export function nthWeekdayOfMonth(date: string) {
  return Math.ceil(dayjs(date).date() / 7)
}

/** A sentence such as "Every 2 weeks on Mon, Wed · 6 times". `startDate` is `YYYY-MM-DD`. */
export function describeRecurrence(rule: Recurrence, startDate: string, t: Translate): string {
  const start = dayjs(startDate)
  const n = Math.max(1, rule.interval)
  const key = 'schedule.repeat_summary'
  let text: string

  switch (rule.freq) {
    case RECURRENCE_FREQ.WEEKLY: {
      const weekdays = rule.weekdays?.length ? rule.weekdays : [start.day()]
      if (n === 1 && sameDays(weekdays, SHORTCUT_WEEKDAYS[REPEAT_UNIT.WEEKDAYS]!)) {
        text = t(`${key}.every_weekday`)
        break
      }
      const days = WEEKDAY_ORDER
        .filter(d => weekdays.includes(d))
        .map(d => t(`schedule.weekday_short.${d}`))
        .join(t(`${key}.list_separator`))
      text = t(`${key}.weekly`, { n, days }, n)
      break
    }
    case RECURRENCE_FREQ.MONTHLY:
      text = rule.monthlyBy === MONTHLY_BY.NTH_WEEKDAY
        ? t(`${key}.monthly_nth`, { n, nth: t(`schedule.ordinal.${nthWeekdayOfMonth(startDate)}`), weekday: t(`schedule.weekday_long.${start.day()}`) }, n)
        : t(`${key}.monthly_date`, { n, day: start.date() }, n)
      break
    case RECURRENCE_FREQ.YEARLY:
      text = t(`${key}.yearly`, { n, date: start.format(t(`${key}.month_day_format`)) }, n)
      break
    default:
      text = t(`${key}.daily`, { n }, n)
  }

  // vue-i18n trims each plural choice, so the separator lives here rather than in the messages.
  if (rule.end.type === 'count') text += ` · ${t(`${key}.count`, { n: rule.end.count }, rule.end.count)}`
  else if (rule.end.type === 'until') text += ` · ${t(`${key}.until`, { date: rule.end.date })}`
  return text
}
