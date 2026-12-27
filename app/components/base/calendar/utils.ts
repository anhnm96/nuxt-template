/**
 * The unit one selection covers. `date` rather than `day` because that is what every call
 * site in this app already says — `DateRangePicker`'s `periodType`, the `filter.*` keys.
 */
export type CalendarPeriod = 'date' | 'month' | 'quarter' | 'year'

/** Sunday…Saturday, matching `Date.prototype.getDay`. */
export type WeekStartsOn = 0 | 1 | 2 | 3 | 4 | 5 | 6

export const DAYS_IN_WEEK = 7
/** Rows drawn when `fixedWeeks` is on. The natural range across all months is 4–6. */
export const FIXED_WEEK_ROWS = 6

/** The cells in one row of the view that shows this period. */
export const COLUMNS: Record<CalendarPeriod, number> = {
  date: DAYS_IN_WEEK,
  month: 3,
  quarter: 2,
  year: 4,
}

/**
 * The months in one page of the view that shows this period. Every page is a whole number of
 * months, so one formula pages all four views. A page of years is 12 years; see DESIGN.md,
 * "Year pages tile on 12".
 */
export const PAGE_MONTHS: Record<CalendarPeriod, number> = {
  date: 1,
  month: 12,
  quarter: 12,
  year: 144,
}

/** The months in one period. The day is the only period that is not a whole number of months. */
const PERIOD_MONTHS: Record<Exclude<CalendarPeriod, 'date'>, number> = { month: 1, quarter: 3, year: 12 }

const MS_PER_DAY = 86_400_000

/** Local midnight. `new Date(50, 0, 1)` is in 1950, but `setFullYear` keeps the year 50. */
function localDate(year: number, month: number, day = 1): Date {
  const date = new Date(2000, 0, 1)
  date.setFullYear(year, month, day)
  return date
}

// #region period numbers
/**
 * The number of the period that holds `date`. Consecutive periods have consecutive numbers, so
 * a comparison, a bound and an arrow key are whole-number arithmetic. The count of days uses
 * UTC, so a change to summer time cannot move a day. See DESIGN.md, "Period numbers".
 */
export function periodNumber(date: Date, period: CalendarPeriod): number {
  const year = date.getFullYear()
  const month = date.getMonth()
  if (period === 'date') return new Date(0).setUTCFullYear(year, month, date.getDate()) / MS_PER_DAY
  return Math.floor((year * 12 + month) / PERIOD_MONTHS[period])
}

/** The first day of a period, at local midnight. The inverse of `periodNumber`. */
export function periodStart(number: number, period: CalendarPeriod): Date {
  if (period !== 'date') return localDate(0, number * PERIOD_MONTHS[period])
  const utc = new Date(number * MS_PER_DAY)
  return localDate(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate())
}
// #endregion period numbers

// #region dates
/** `false` for an Invalid Date, which `new Date('')` gives for an empty form field. */
export function isValidDate(date: Date | Nullish): date is Date {
  return !!date && !Number.isNaN(date.getTime())
}

/**
 * The canonical encoding of a period: its first instant, at local midnight. Every value the
 * Calendar emits is one of these. See ADR-0008.
 */
export function startOfPeriod(date: Date, period: CalendarPeriod): Date {
  return periodStart(periodNumber(date, period), period)
}

/**
 * The last instant of the period holding `date`. Not what the Calendar emits — it is the
 * sanctioned way for a consumer to expand a stored value into a range bound, e.g. the end
 * of a `DateRangePicker` pair. Without it every caller reinvents `endOf` and some forget,
 * which silently truncates the last period of the range.
 */
export function endOfPeriod(date: Date, period: CalendarPeriod): Date {
  return new Date(periodStart(periodNumber(date, period) + 1, period).getTime() - 1)
}

/** Do both dates fall in the same period? */
export function isSamePeriod(
  a: Date | Nullish,
  b: Date | Nullish,
  period: CalendarPeriod,
): boolean {
  if (!(a && b)) return false
  return periodNumber(a, period) === periodNumber(b, period)
}

/**
 * Day-granular equality. A consumer's value may carry a time component that the Calendar
 * never strips (see ADR-0007).
 */
export function isSameDay(a: Date | Nullish, b: Date | Nullish): boolean {
  return isSamePeriod(a, b, 'date')
}

/** 0-3: which quarter of its year a date falls in. */
export function quarterIndexOf(date: Date): number {
  return periodNumber(date, 'quarter') % 4
}

/** The same day `amount` months later. 31 January plus one month is the last day of February. */
export function addMonths(date: Date, amount: number): Date {
  const month = periodNumber(date, 'month') + amount
  const lastDay = localDate(0, month + 1, 0).getDate()
  return localDate(0, month, Math.min(date.getDate(), lastDay))
}

/** Moves `date` onto the nearest bound when its day is outside the bounds. */
export function clampDate(date: Date, minDate?: Date, maxDate?: Date): Date {
  const day = periodNumber(date, 'date')
  if (minDate && day < periodNumber(minDate, 'date')) return minDate
  if (maxDate && day > periodNumber(maxDate, 'date')) return maxDate
  return date
}
// #endregion dates

// #region grids
/** The page of a view that holds `date`. Pages tile: every period is on exactly one page. */
export function pageNumber(date: Date, view: CalendarPeriod): number {
  return Math.floor(periodNumber(date, 'month') / PAGE_MONTHS[view])
}

/** The first and last period number of a page, without the Outside Days. */
export function pageBounds(page: number, view: CalendarPeriod): { first: number, last: number } {
  const startOfPage = (index: number) =>
    periodNumber(periodStart(index * PAGE_MONTHS[view], 'month'), view)
  return { first: startOfPage(page), last: startOfPage(page + 1) - 1 }
}

/** The weekday of a day number, 0 for Sunday. Day 0, 1 January 1970, was a Thursday. */
function weekday(day: number): number {
  return mod(day + 4, DAYS_IN_WEEK)
}

/** The column of a period in its view. A panel starts on a multiple of its column count. */
export function columnOf(number: number, view: CalendarPeriod, weekStartsOn: WeekStartsOn): number {
  return view === 'date'
    ? mod(weekday(number) - weekStartsOn, DAYS_IN_WEEK)
    : number % COLUMNS[view]
}

/**
 * The rows of a page, as period numbers. The day grid starts on `weekStartsOn` and ends with a
 * whole row, so the leading and trailing Outside Days are part of it.
 */
export function pageRows(page: number, view: CalendarPeriod, options: {
  weekStartsOn: WeekStartsOn
  fixedWeeks: boolean
}): number[][] {
  const { first, last } = pageBounds(page, view)
  const columns = COLUMNS[view]
  const start = first - columnOf(first, view, options.weekStartsOn)
  const rows = view === 'date' && options.fixedWeeks
    ? FIXED_WEEK_ROWS
    : Math.ceil((last - start + 1) / columns)

  return Array.from({ length: rows }, (_, row) =>
    Array.from({ length: columns }, (_, column) => start + row * columns + column))
}

/** The day grid of a month, as rows of 7 local-midnight Dates. */
export function buildMonthMatrix(options: {
  visibleMonth: Date
  weekStartsOn: WeekStartsOn
  fixedWeeks: boolean
}): Date[][] {
  return pageRows(pageNumber(options.visibleMonth, 'date'), 'date', options)
    .map(row => row.map(day => periodStart(day, 'date')))
}

/**
 * The ISO 8601 week number a displayed row belongs to, defined as the ISO week of the
 * Thursday inside it.
 *
 * This is the ISO rule itself — a week belongs to the year containing its Thursday — reused
 * to settle a question ISO does not answer: with `weekStartsOn: 0` a displayed row straddles
 * two ISO weeks, because ISO weeks run Monday–Sunday. Taking the Thursday picks the week
 * holding six of the row's seven days, and is correct unchanged for every `weekStartsOn`.
 */
export function weekNumberForRow(row: number[]): number {
  // A row is always seven consecutive days, so exactly one Thursday is guaranteed.
  const thursday = row.find(day => weekday(day) === 4)!
  const firstOfYear = periodNumber(startOfPeriod(periodStart(thursday, 'date'), 'year'), 'date')
  return Math.floor((thursday - firstOfYear) / DAYS_IN_WEEK) + 1
}
// #endregion grids
