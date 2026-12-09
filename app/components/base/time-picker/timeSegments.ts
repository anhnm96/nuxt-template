import type { SegmentLayout, SegmentSpec, SegmentValues } from '../segment-input/segmentModel'
import { gridValues } from '../segment-input/segmentModel'

/**
 * A time of day as Segments: which Segments a locale shows, in what order, and how their
 * values convert to and from `HH:mm`. Adapted from `date-input-model.ts` in ui-sdk.
 */

export type HourCycle = 12 | 24
export type TimeSegmentKey = 'hour' | 'minute' | 'second' | 'dayPeriod'

export interface TimeFormat {
  locale: string
  hourCycle: HourCycle
  seconds: boolean
}

export interface TimeLayoutOptions {
  hourStep?: number
  minuteStep?: number
  /** Accessible names that replace the names from `Intl.DisplayNames`. */
  labels?: Partial<Record<TimeSegmentKey, string>>
}

const ENGLISH_LABELS: Record<TimeSegmentKey, string> = {
  hour: 'hour',
  minute: 'minute',
  second: 'second',
  dayPeriod: 'AM/PM',
}

// Engines add these marks around the parts of some locales, and the server's ICU differs
// from the browser's.
const BIDI_MARKS = /[\u200E\u200F؜]/g

const cache = new Map<string, unknown>()
function cached<T>(key: string, make: () => T) {
  if (!cache.has(key)) cache.set(key, make())
  return cache.get(key) as T
}

export function hourCycleOf(locale: string): HourCycle {
  return cached(`cycle|${locale}`, () => {
    const { hourCycle } = new Intl.DateTimeFormat(locale, { hour: 'numeric' }).resolvedOptions()
    return hourCycle === 'h11' || hourCycle === 'h12' ? 12 : 24
  })
}

/** The locale's names for AM and PM, such as `['午前', '午後']`. */
function dayPeriodsOf(locale: string) {
  return cached(`periods|${locale}`, () => {
    const formatter = new Intl.DateTimeFormat(locale, { hour: 'numeric', hourCycle: 'h12', timeZone: 'UTC' })
    const name = (hour: number) =>
      formatter.formatToParts(Date.UTC(2001, 0, 1, hour)).find(part => part.type === 'dayPeriod')?.value
    return [name(0) ?? 'AM', name(12) ?? 'PM'] as const
  })
}

function labelOf(key: TimeSegmentKey, locale: string) {
  return cached(`label|${locale}|${key}`, () => {
    try {
      return new Intl.DisplayNames(locale, { type: 'dateTimeField' }).of(key) ?? ENGLISH_LABELS[key]
    } catch {
      return ENGLISH_LABELS[key]
    }
  })
}

/** The keys and the text between them, in the order that the locale writes a time. */
function orderOf(format: TimeFormat) {
  return cached(`order|${format.locale}|${format.hourCycle}|${format.seconds}`, () => {
    const formatter = new Intl.DateTimeFormat(format.locale, {
      timeZone: 'UTC',
      numberingSystem: 'latn',
      hour: '2-digit',
      minute: '2-digit',
      ...(format.seconds && { second: '2-digit' }),
      hourCycle: format.hourCycle === 12 ? 'h12' : 'h23',
    })
    const order: ({ key: TimeSegmentKey } | { literal: string })[] = []
    for (const part of formatter.formatToParts(Date.UTC(2001, 1, 3, 16, 5, 6))) {
      if (part.type === 'literal') {
        // Engines differ on the space before AM or PM, so all spaces become one kind.
        const text = part.value.replace(BIDI_MARKS, '').replace(/\s/g, ' ')
        const last = order.at(-1)
        if (last && 'literal' in last) last.literal += text
        else if (text) order.push({ literal: text })
      } else if (['hour', 'minute', 'second', 'dayPeriod'].includes(part.type)) {
        order.push({ key: part.type as TimeSegmentKey })
      }
    }
    while (order[0] && 'literal' in order[0]) order.shift()
    while (order.at(-1) && 'literal' in order.at(-1)!) order.pop()
    return order
  })
}

/** `PageUp` steps by the multiple of `step` nearest to 15 from above. */
function pageStepOf(step: number) {
  return step * Math.ceil(15 / step)
}

export function timeLayout(format: TimeFormat, options: TimeLayoutOptions = {}): SegmentLayout {
  const hourStep = options.hourStep ?? 1
  const minuteStep = options.minuteStep ?? 1
  const label = (key: TimeSegmentKey) => options.labels?.[key] ?? labelOf(key, format.locale)
  const specs: Record<TimeSegmentKey, SegmentSpec> = {
    hour: format.hourCycle === 12
      ? { key: 'hour', label: label('hour'), min: 1, max: 12, digits: 2, step: hourStep, pageStep: hourStep * 3 }
      : { key: 'hour', label: label('hour'), min: 0, max: 23, digits: 2, step: hourStep, pageStep: hourStep * 3 },
    minute: { key: 'minute', label: label('minute'), min: 0, max: 59, digits: 2, step: minuteStep, pageStep: pageStepOf(minuteStep) },
    second: { key: 'second', label: label('second'), min: 0, max: 59, digits: 2, pageStep: 15 },
    dayPeriod: { key: 'dayPeriod', label: label('dayPeriod'), min: 0, max: 1, options: dayPeriodsOf(format.locale), aliases: ['am', 'pm'] },
  }
  return orderOf(format).map(item => ('key' in item ? specs[item.key] : item))
}

const TIME = /^(\d{2}):(\d{2})(?::(\d{2}))?$/

/** The 24-hour parts of an `HH:mm` or `HH:mm:ss` value, or `null` when it is not one. */
export function partsOfTime(time: string) {
  const match = TIME.exec(time)
  if (!match) return null
  const [hour, minute, second] = [Number(match[1]), Number(match[2]), Number(match[3] ?? 0)]
  if (hour > 23 || minute > 59 || second > 59) return null
  return { hour, minute, second }
}

/** The Segment values for 24-hour parts. */
function valuesOfParts(parts: { hour: number, minute: number, second: number }, format: TimeFormat): SegmentValues {
  const values: SegmentValues = { hour: parts.hour, minute: parts.minute }
  if (format.seconds) values.second = parts.second
  if (format.hourCycle === 12) {
    values.hour = parts.hour % 12 || 12
    values.dayPeriod = parts.hour >= 12 ? 1 : 0
  }
  return values
}

/** The Segment values for a model value. Anything other than a time gives empty Segments. */
export function timeToValues(time: string, format: TimeFormat): SegmentValues {
  const parts = partsOfTime(time)
  if (parts) return valuesOfParts(parts, format)
  const empty: SegmentValues = { hour: null, minute: null }
  if (format.seconds) empty.second = null
  if (format.hourCycle === 12) empty.dayPeriod = null
  return empty
}

/** The 24-hour hour that the Segment values stand for, or `null` while the hour or AM/PM is empty. */
export function hourOf(values: SegmentValues, format: TimeFormat) {
  const hour = values.hour ?? null
  if (hour === null || format.hourCycle === 24) return hour
  const period = values.dayPeriod ?? null
  return period === null ? null : (hour % 12) + (period === 1 ? 12 : 0)
}

const pad = (value: number) => String(value).padStart(2, '0')

/** The model value for the Segment values, or `null` while any Segment is empty. */
export function valuesToTime(values: SegmentValues, format: TimeFormat) {
  const hour = hourOf(values, format)
  const minute = values.minute ?? null
  const second = format.seconds ? values.second ?? null : 0
  if (hour === null || minute === null || second === null) return null
  return format.seconds ? `${pad(hour)}:${pad(minute)}:${pad(second)}` : `${pad(hour)}:${pad(minute)}`
}

/**
 * Pasted text as Segment values, or `null` when it is not a time. It takes `9:30`,
 * `09:30:15`, `0930`, `9:30 PM`, `午後9:30` and full-width digits.
 */
export function parseTime(text: string, format: TimeFormat): SegmentValues | null {
  let rest = text.normalize('NFKC').trim().toLowerCase()
  const [am, pm] = dayPeriodsOf(format.locale).map(name => name.toLowerCase())
  let period: 0 | 1 | null = null
  for (const [names, value] of [[[am!, 'a.m.', 'am', 'a'], 0], [[pm!, 'p.m.', 'pm', 'p'], 1]] as const) {
    const name = names.find(candidate => rest.startsWith(candidate) || rest.endsWith(candidate))
    if (name) {
      period = value
      rest = rest.startsWith(name) ? rest.slice(name.length) : rest.slice(0, -name.length)
      break
    }
  }
  let numbers = rest.match(/\d+/g) ?? []
  if (numbers.length === 1 && /^\d{3,4}$/.test(numbers[0]!))
    numbers = [numbers[0]!.slice(0, -2), numbers[0]!.slice(-2)]
  if (numbers.length < 2 || numbers.length > 3 || /[^\d\s:.時分秒h]/.test(rest)) return null
  let hour = Number(numbers[0])
  const [minute, second] = [Number(numbers[1]), Number(numbers[2] ?? 0)]
  if (period !== null) {
    if (hour < 1 || hour > 12) return null
    hour = (hour % 12) + (period === 1 ? 12 : 0)
  }
  if (hour > 23 || minute > 59 || second > 59) return null
  return valuesOfParts({ hour, minute, second }, format)
}

/** The second of the day for an `HH:mm` or `HH:mm:ss` value, or `null` when it is not one. */
export function secondsOfDay(time: string | undefined) {
  const parts = time ? partsOfTime(time) : null
  return parts ? parts.hour * 3600 + parts.minute * 60 + parts.second : null
}

/** The 24-hour hours that Segment values can still become. An hour without AM/PM counts both. */
function possibleHours(values: SegmentValues, format: TimeFormat) {
  const all = Array.from({ length: 24 }, (_, hour) => hour)
  const hour = hourOf(values, format)
  if (hour !== null) return [hour]
  if (format.hourCycle === 24 || (values.hour == null && values.dayPeriod == null)) return all
  if (values.hour == null) return all.filter(h => (h >= 12) === (values.dayPeriod === 1))
  return [values.hour % 12, (values.hour % 12) + 12]
}

/** Whether some time that the Segment values can still become is between `lo` and `hi`, in seconds of the day. */
export function reachable(values: SegmentValues, format: TimeFormat, range: { lo: number, hi: number }) {
  const minuteLo = values.minute ?? 0
  const minuteHi = values.minute ?? 59
  const secondLo = format.seconds ? values.second ?? 0 : 0
  const secondHi = format.seconds ? values.second ?? 59 : 0
  return possibleHours(values, format).some((hour) => {
    const lo = hour * 3600 + minuteLo * 60 + secondLo
    const hi = hour * 3600 + minuteHi * 60 + secondHi
    return hi >= range.lo && lo <= range.hi
  })
}

/** The values that a Segment's column lists. A 12-hour column starts at 12, which is hour 0. */
export function columnValues(spec: SegmentSpec, format: TimeFormat) {
  const values = gridValues(spec)
  return spec.key === 'hour' && format.hourCycle === 12 ? values.sort((a, b) => (a % 12) - (b % 12)) : values
}
