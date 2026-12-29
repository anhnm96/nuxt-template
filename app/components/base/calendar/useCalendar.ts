import type { Ref } from 'vue'
import type { CalendarPeriod, WeekStartsOn } from './utils'
import {
  addMonths,
  clampDate,
  columnOf,
  COLUMNS,
  DAYS_IN_WEEK,
  isSamePeriod,
  isValidDate,
  PAGE_MONTHS,
  pageBounds,
  pageNumber,
  pageRows,
  periodNumber,
  periodStart,
  quarterIndexOf,
  startOfPeriod,
  weekNumberForRow,
} from './utils'

export type CalendarMode = 'single' | 'multiple' | 'range'

/** The place of a cell in a Date Range. `single` is a Range of one period, or a start with no end yet. */
export type CalendarRangePosition = 'start' | 'middle' | 'end' | 'single'

/** Every user-facing string. The defaults come from vue-i18n. */
export interface CalendarLabels {
  previousMonth: string
  nextMonth: string
  previousYear: string
  nextYear: string
  previousYears: string
  nextYears: string
  chooseMonth: string
  chooseQuarter: string
  chooseYear: string
  weekColumn: string
  /** Quarter names, Q1–Q4. `Intl` has no quarter formatting to derive them from. */
  quarters: [string, string, string, string]
  /** Appended to a day's `aria-label`. */
  selected: string
  unavailable: string
  /** Appended to the `aria-label` of the two ends of a Date Range. */
  rangeStart: string
  rangeEnd: string
  /** Announced after the user picks the start of a Date Range. */
  chooseRangeEnd: string
}

/** One day cell, as the `#day` slot receives it. */
export interface CalendarDay {
  date: Date
  dayOfMonth: number
  /** Belongs to the previous or next month. Dimmed, but fully selectable. */
  isOutside: boolean
  isToday: boolean
  /** In range mode, also each day between the two ends. */
  isSelected: boolean
  /** The place in the Date Range that shows, or `undefined` outside it. */
  range?: CalendarRangePosition
  /** In a Date Range that has a start and no end yet. */
  isPreview: boolean
  /** Outside `minDate` and `maxDate`: native `disabled`, never focused. */
  isDisabled: boolean
  /** Navigable but not selectable: `aria-disabled`, struck through. */
  isUnavailable: boolean
  /**
   * Not Unavailable, but not for the next pick: it cannot end the Date Range that the user is picking, or it
   * is part of the selected one and cannot be a new start. `aria-disabled`, muted.
   */
  isOutOfReach: boolean
  /** The single `tabindex="0"` cell in the grid. */
  isTabbable: boolean
  /** Full date plus state, e.g. "Monday, 14 September 2026, selected". */
  label: string
}

/** Why the user cannot pick a period in bounds. See DESIGN.md, "Unavailable is the day, Out of Reach is the moment". */
export type CalendarRefusal = 'unavailable' | 'out-of-reach'

/**
 * One cell of any view. It has no selection and no tab stop: both change on each interaction,
 * and the page must not build again for them. `CalendarCell` compares its `key` instead.
 */
export interface CalendarGridCell {
  /** The period number. */
  key: number
  /** The first day of the period. */
  date: Date
  /** "14", "Sep", "Q3" or "2026". */
  text: string
  /** The accessible name: "Monday, 14 September 2026", "September 2026", "Q3 2026" or "2026". */
  name: string
  isOutside: boolean
  isToday: boolean
  isDisabled: boolean
  /** `null` when a pick is allowed. Always `null` out of bounds, where `isDisabled` is the reason. */
  refusal: MaybeNull<CalendarRefusal>
}

export interface CalendarGridRow {
  key: number
  /** ISO week of this row's Thursday. `null` when the column is hidden. */
  weekNumber: number | null
  /** `null` for an Outside Day, when there is another month beside this one. */
  cells: MaybeNull<CalendarGridCell>[]
}

export interface UseCalendarOptions {
  props: Readonly<{
    mode?: CalendarMode
    period: CalendarPeriod
    months: number
    weekStartsOn: WeekStartsOn
    fixedWeeks: boolean
    showWeekNumbers: boolean
    deselectable: boolean
    disabled: boolean
    visibleDate?: Date
    minDate?: Date
    maxDate?: Date
    isDateUnavailable?: (date: Date, start: MaybeNull<Date>) => boolean
    spanUnavailable: boolean
    describeDate?: (date: Date) => string | undefined
  }>
  model: Ref<MaybeNull<Date> | Date[] | undefined>
  pendingStart: Ref<MaybeNull<Date> | undefined>
  locale: Ref<string>
  labels: Ref<CalendarLabels>
  /** The element that holds the grid and not the header. Focus moves only inside it. */
  body: Readonly<Ref<HTMLElement | null>>
  /** Called when the Calendar moves the Visible Date. A parent that owns it decides. */
  onVisibleDateChange: (value: Date) => void
  /** Called for each pick that leaves its period selected. In range mode, only for the end. */
  onSelect: (value: Date) => void
}

export function useCalendar(options: UseCalendarOptions) {
  const { props, model, pendingStart, locale, labels, body, onVisibleDateChange, onSelect } = options

  /** A number, so the page builds again only when the day changes. */
  const today = useIntervalValue(() => periodNumber(new Date(), 'date'), 60_000)

  /**
   * The dates in the model. A Date Range has two, its ends. With an Invalid Date as one of them, it is
   * no Range.
   */
  const selectedDates = computed<Date[]>(() => {
    const value = model.value
    if (props.mode === 'range') return Array.isArray(value) && value.every(isValidDate) ? value : []
    if (props.mode === 'multiple') return Array.isArray(value) ? value : []
    return value ? [value as Date] : []
  })

  /** The dates in the model, as numbers of `period`. */
  const modelKeys = computed(() => selectedDates.value.map(date => periodNumber(date, props.period)))

  /** The Pending Start. The other modes and an Invalid Date have none. */
  const startDate = computed(() =>
    props.mode === 'range' && isValidDate(pendingStart.value) ? pendingStart.value : null)
  const startKey = computed(() => startDate.value ? periodNumber(startDate.value, props.period) : null)

  /** The Pending Start that the user picked here. Any other one comes from the parent. */
  const pickedKey = ref<MaybeNull<number>>(null)
  const isPicked = computed(() => startKey.value !== null && startKey.value === pickedKey.value)

  /**
   * The end that the next pick replaces, as a number of `period`. The parent gives the start of the
   * selected Date Range when the user changes only its end. A start that the user picks here begins
   * another Range and replaces no end, unless the parent takes it into its own Range. See DESIGN.md,
   * "A start from the parent is not a pick".
   */
  const replacedEnd = computed(() => {
    if (startKey.value === null) return null
    // Such a parent gives the same `Date` object in both models. The day alone does not tell this.
    if (isPicked.value && startDate.value !== selectedDates.value[0]) return null
    // With an empty model, the smallest number is `Infinity`.
    return Math.min(...modelKeys.value) === startKey.value ? Math.max(...modelKeys.value) : null
  })

  // #region page
  /** Named after the period that its cells show, so the Terminal View is the one named `period`. */
  const view = ref<CalendarPeriod>(props.period)
  const isTerminal = computed(() => view.value === props.period)

  /** The first day of a period of this view. Each call makes a new `Date`: a consumer can change its own. */
  const dateOf = (key: number) => periodStart(key, view.value)

  /**
   * The months side by side in the day grid. The other views show one page. At least one: a count that
   * the consumer derives from a measured width is 0 before the first layout.
   */
  const monthCount = computed(() => props.period === 'date' ? Math.max(1, Math.floor(props.months) || 1) : 1)

  /**
   * The first month to show, so that `date` is visible. It is the month of the date, or an earlier
   * one when the months beside it are all past `maxDate`.
   */
  function firstMonthFor(date: Date): Date {
    const month = periodNumber(date, 'month')
    const last = props.maxDate ? periodNumber(props.maxDate, 'month') : Infinity
    return periodStart(month <= last ? Math.min(month, last - monthCount.value + 1) : month, 'month')
  }

  /**
   * Starts in the month of the first selected date, also when the date is out of bounds (ADR-0007).
   * With no selection, it starts in the month in bounds that is nearest to today.
   */
  const localVisibleDate = ref(firstMonthFor(
    startDate.value ?? selectedDates.value[0] ?? clampDate(new Date(), props.minDate, props.maxDate),
  ))
  const visibleDate = computed(() => props.visibleDate ?? localVisibleDate.value)

  /** A number, so that another Visible Date in the same month does not build the page again. */
  const firstMonth = computed(() => pageNumber(visibleDate.value, 'date'))
  /** The pages of the months side by side, also while a panel shows. */
  const monthPages = computed(() =>
    Array.from({ length: monthCount.value }, (_, index) => firstMonth.value + index))

  /** The one source of the page is the Visible Date, in every view. */
  const page = computed(() => pageNumber(visibleDate.value, view.value))
  const pages = computed(() => view.value === 'date' ? monthPages.value : [page.value])
  const lastPage = computed(() => pages.value.at(-1)!)
  const pageRange = computed(() => ({
    first: pageBounds(page.value, view.value).first,
    last: pageBounds(lastPage.value, view.value).last,
  }))
  /** What the page draws. One month draws more than `pageRange`: it has Outside Days. */
  const drawnRange = computed(() => {
    if (pages.value.length > 1) return pageRange.value
    const rows = pageRows(page.value, view.value, props)
    return { first: rows[0]![0]!, last: rows.at(-1)!.at(-1)! }
  })

  /** An Invalid Date is no bound. A form with an empty date field gives one. */
  const boundNumber = (date: Date | undefined, open: number) =>
    isValidDate(date) ? periodNumber(date, view.value) : open
  // Numbers and not one object: a parent often gives a new `Date` for the same day.
  const min = computed(() => boundNumber(props.minDate, -Infinity))
  const max = computed(() => boundNumber(props.maxDate, Infinity))
  const todayKey = computed(() => periodNumber(periodStart(today.value, 'date'), view.value))

  const isInBounds = (key: number) => key >= min.value && key <= max.value
  const isOnPage = (key: number) => key >= pageRange.value.first && key <= pageRange.value.last
  const isDrawn = (key: number) => key >= drawnRange.value.first && key <= drawnRange.value.last

  /** The Visible Date names a month, or a year at a coarse period. */
  const visibleUnit = computed<CalendarPeriod>(() => props.period === 'date' ? 'month' : 'year')
  const isVisibleDate = (date: Date) => isSamePeriod(date, visibleDate.value, visibleUnit.value)
  /** Whether one of the months side by side holds the date. */
  function isVisible(date: Date) {
    const offset = periodNumber(date, visibleUnit.value) - periodNumber(visibleDate.value, visibleUnit.value)
    return offset >= 0 && offset < monthCount.value
  }

  function setVisibleDate(date: Date) {
    if (isVisibleDate(date)) return
    localVisibleDate.value = startOfPeriod(date, visibleUnit.value)
    onVisibleDateChange(new Date(localVisibleDate.value))
  }

  function pageTo(date: Date) {
    if (!isVisible(date)) setVisibleDate(firstMonthFor(date))
  }

  if (replacedEnd.value !== null) {
    const end = periodStart(replacedEnd.value, props.period)
    // Not `pageTo`, which reports a page by the user.
    if (!isVisible(end)) localVisibleDate.value = firstMonthFor(end)
  }
  // #endregion page

  // #region selection
  /**
   * The selection as period numbers, so a stored 15 August matches Q3 without a rewrite. Empty in
   * a Navigational Panel, which shows no selection. In range mode, only the ends: a Range without a
   * last day can be thousands of years long.
   */
  const selectedKeys = computed(() => {
    if (!isTerminal.value) return new Set<number>()
    if (startKey.value !== null) return new Set([startKey.value])
    return new Set(modelKeys.value)
  })

  /**
   * The selected Date Range, or only the Pending Start. A parent can give the ends in any order. Equal
   * ends give the previous object: the grids read this, and a parent often makes new dates for the same
   * days.
   */
  const selectedRange = computed<MaybeNull<{ first: number, last: number }>>((previous) => {
    if (props.mode !== 'range' || !selectedKeys.value.size) return null
    const keys = [...selectedKeys.value]
    const first = Math.min(...keys)
    const last = Math.max(...keys)
    return previous?.first === first && previous.last === last ? previous : { first, last }
  })

  function isSelected(key: number) {
    const range = selectedRange.value
    return range ? key >= range.first && key <= range.last : selectedKeys.value.has(key)
  }

  /** In a Navigational Panel, the period that holds the Visible Date. */
  const currentKey = computed(() => isTerminal.value
    ? null
    : periodNumber(visibleDate.value, view.value))
  // #endregion selection

  // #region focus
  /** The period of the last arrow key or pick. `null` gives the tab stop back to the selection. */
  const cursor = ref<MaybeNull<number>>(null)

  /** The period under the pointer, for the preview of a Date Range. */
  const hovered = ref<MaybeNull<number>>(null)

  /**
   * The period of a key whose page is not here yet, because the parent owns the Visible Date and
   * writes it back later. The tab stop stays on its cell until then, and the next key counts from
   * this period.
   */
  let awaited: MaybeNull<number> = null

  // `null` and not falsy: 1 January 1970 is day 0.
  function setCursor(key: MaybeNull<number>) {
    // The preview follows the last one that moved, so a pointer that only rests must not keep it.
    hovered.value = null
    awaited = key === null || isDrawn(key) ? null : key
    if (awaited === null) cursor.value = key
  }

  /**
   * The one cell with `tabindex="0"`, or `null` when the bounds leave no cell on this page. It is
   * derived and never stored, so a change of the model, the bounds or the page cannot leave it on
   * a cell that is gone or disabled. See DESIGN.md, "The tab stop is derived".
   */
  const tabStop = computed<number | null>(() => {
    if (props.disabled) return null

    // A pick in multiple mode does not page, so only the cursor can be on an Outside Day.
    const key = cursor.value
    if (key !== null && isInBounds(key) && isDrawn(key)) return key

    const first = Math.max(pageRange.value.first, min.value)
    const last = Math.min(pageRange.value.last, max.value)
    if (first > last) return null
    // A Navigational Panel has no selected keys, and its current period takes the place of today.
    const keys = [...selectedKeys.value, currentKey.value ?? todayKey.value]
    if (isTerminal.value && replacedEnd.value !== null) keys.unshift(replacedEnd.value)
    return keys.find(key => key >= first && key <= last) ?? first
  })

  // A new page starts on a day of its own, not on an Outside Day where the cursor was before.
  watch(page, () => {
    const key = awaited ?? cursor.value
    awaited = null
    cursor.value = key !== null && isOnPage(key) ? key : null
  })

  /** No cell can take the focus. A boolean, so an arrow key does not render the grid. */
  const isDeadPage = computed(() => !props.disabled && tabStop.value === null)

  function focusDrawnTabStop() {
    const element = body.value?.querySelector<HTMLElement>('[tabindex="0"]')
    // A second `focus()` on the same cell can scroll the page back to it.
    if (element !== document.activeElement) element?.focus()
  }

  /** Waits for the render, because a new page or view creates the cell that takes the focus. */
  async function focusTabStop() {
    await nextTick()
    focusDrawnTabStop()
  }
  // #endregion focus

  // #region cells
  const format = (parts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale.value, parts)
  // Separate, because each view uses only some of them.
  const monthAndYear = computed(() => format({ year: 'numeric', month: 'long' }))
  const shortMonth = computed(() => format({ month: 'short' }))
  const fullDate = computed(() => format({ weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }))

  function namesOf(date: Date): Pick<CalendarGridCell, 'text' | 'name'> {
    const year = String(date.getFullYear())
    switch (view.value) {
      case 'date': return { text: String(date.getDate()), name: fullDate.value.format(date) }
      case 'month': return { text: shortMonth.value.format(date), name: monthAndYear.value.format(date) }
      case 'quarter': {
        const quarter = labels.value.quarters[quarterIndexOf(date)]!
        return { text: quarter, name: `${quarter} ${year}` }
      }
      case 'year': return { text: year, name: year }
    }
  }

  /** Asks the consumer about one period. With a `start`, the question is if a Range can end there. */
  const isRefused = (key: number, start: MaybeNull<number>) =>
    !!props.isDateUnavailable?.(dateOf(key), start === null ? null : dateOf(start))

  /**
   * The Pending Start, or `null` when the predicate refuses it now, for example because the bookings
   * arrived after the pick. Such a start holds no Range, and the next pick is a new start. A start that
   * is only out of bounds still holds one: the return of a trip that is under way can change.
   */
  const openStart = computed(() =>
    startKey.value !== null && !isRefused(startKey.value, null) ? startKey.value : null)

  /** The first unavailable period after the Pending Start. A Range can end there but not cross it. */
  const barrier = computed(() => {
    if (openStart.value === null || props.spanUnavailable) return Infinity
    const last = Math.min(drawnRange.value.last, max.value)
    for (let key = openStart.value + 1; key <= last; key++) {
      if (isRefused(key, null)) return key
    }
    return Infinity
  })

  function refusalOf(key: number): MaybeNull<CalendarRefusal> {
    // First, so that a pick does not build the grids again when there is nothing to ask.
    if (!props.isDateUnavailable) return null

    const start = openStart.value
    if (start !== null && key > start) {
      if (key <= barrier.value && !isRefused(key, start)) return null
      return isRefused(key, null) ? 'unavailable' : 'out-of-reach'
    }

    if (!isRefused(key, null)) return null
    // The end of a stay is correct as an end, also when the next guest arrives on that day. The answer
    // for the end is also the one for the days before it, but only when the Range can cross them.
    const range = selectedRange.value
    const isPart = range && key > range.first && (props.spanUnavailable ? key <= range.last : key === range.last)
    return isPart && !isRefused(range.last, range.first) ? 'out-of-reach' : 'unavailable'
  }

  function toCell(key: number): CalendarGridCell {
    const date = dateOf(key)
    const isDisabled = props.disabled || !isInBounds(key)
    return {
      key,
      date,
      ...namesOf(date),
      isOutside: !isOnPage(key),
      isToday: isTerminal.value && key === todayKey.value,
      isDisabled,
      // The predicate describes the period that is selected, so a Navigational Panel ignores it.
      refusal: isDisabled || !isTerminal.value ? null : refusalOf(key),
    }
  }

  function rowsOf(gridPage: number): CalendarGridRow[] {
    const { first, last } = pageBounds(gridPage, view.value)
    // With another month beside it, an Outside Day would be on the screen two times.
    const isShown = (key: number) => pages.value.length === 1 || (key >= first && key <= last)
    return pageRows(gridPage, view.value, props)
      .filter(keys => keys.some(isShown))
      .map(keys => ({
        key: keys[0]!,
        weekNumber: view.value === 'date' && props.showWeekNumbers ? weekNumberForRow(keys) : null,
        cells: keys.map(key => isShown(key) ? toCell(key) : null),
      }))
  }

  /**
   * The rows of each grid on the page. This `computed` is the memo of `isDateUnavailable`, which the
   * consumer writes and which can be slow. It must not read the tab stop or the pointer, and it reads
   * the selection only in range mode, where the answer depends on it.
   */
  const grids = computed(() => pages.value.map(rowsOf))

  // The parent can replace or disable the cell that has the focus: it can change `period`, a
  // bound, or a Visible Date that it writes back late. Focus then goes to the tab stop. The rows
  // change each time that this happens, so no cause needs a name here.
  watch(grids, async () => {
    if (!isNodeInside(body.value, document.activeElement)) return
    await nextTick()
    // A cell that is gone leaves the focus on `<body>`. On any other element, the consumer put it
    // there, for example on the next field after a pick.
    const active = document.activeElement
    if (active === document.body || isNodeInside(body.value, active)) focusDrawnTabStop()
  })

  /** The rows of the longest month, also while a panel shows. The height of the body follows it. */
  const dayRowCount = computed(() =>
    Math.max(...monthPages.value.map(month => pageRows(month, 'date', props).length)))

  /** Weekday column headers, in `weekStartsOn` order. */
  const weekdays = computed(() => {
    const narrow = format({ weekday: 'narrow' })
    const short = format({ weekday: 'short' })
    const long = format({ weekday: 'long' })
    return Array.from({ length: DAYS_IN_WEEK }, (_, column) => {
      // 7 January 2024 is a Sunday.
      const date = new Date(2024, 0, 7 + (props.weekStartsOn + column) % DAYS_IN_WEEK)
      return { date, narrow: narrow.format(date), short: short.format(date), long: long.format(date) }
    })
  })

  /**
   * A heading as ordered parts. `Intl` gives the month and the year in the order of the locale:
   * "September 2026" in English, "2026年9月" in Japanese.
   */
  function headingOf(gridPage: number): { type: string, value: string }[] {
    const { first, last } = pageBounds(gridPage, view.value)
    if (view.value === 'date') return monthAndYear.value.formatToParts(periodStart(first, 'date'))
    if (view.value === 'year') return [{ type: 'literal', value: `${first} - ${last}` }]
    return [{ type: 'year', value: String(periodStart(first, view.value).getFullYear()) }]
  }
  /** One heading for each grid. */
  const headings = computed(() => pages.value.map((gridPage) => {
    const parts = headingOf(gridPage)
    return { parts, text: parts.map(part => part.value).join('') }
  }))
  /** Everything that shows: "September 2026", or "September – October 2026" for two months. */
  const title = computed(() => pages.value.length === 1
    ? headings.value[0]!.text
    : monthAndYear.value.formatRange(dateOf(pageRange.value.first), dateOf(pageRange.value.last)))

  /** The attributes of each grid. */
  const gridAttrs = computed(() => headings.value.map(({ text }) => ({
    'role': 'grid',
    'aria-label': {
      date: text,
      month: labels.value.chooseMonth,
      quarter: labels.value.chooseQuarter,
      year: labels.value.chooseYear,
    }[view.value],
    'aria-disabled': props.disabled || undefined,
    'aria-multiselectable':
      (isTerminal.value && (props.mode === 'multiple' || props.mode === 'range')) || undefined,
    // On a dead page the grid is the tab stop, so that the keys can leave the page.
    'tabindex': isDeadPage.value ? 0 : undefined,
  })))
  // #endregion cells

  // #region range preview
  /** The Range that shows: the selected one, or the one that a pick would make now. */
  const shownRange = computed(() => {
    const range = selectedRange.value
    if (!range || openStart.value === null) return range
    const key = hovered.value ?? cursor.value
    // A pick leaves the cursor on the start, and a click often moves the pointer a little. Neither one moves
    // the preview.
    const isAtRest = key === null || key === pickedKey.value
    if (isAtRest && replacedEnd.value !== null) return { first: range.first, last: replacedEnd.value }
    if (key === null || key <= range.first) return range
    const cell = grids.value.flat().flatMap(row => row.cells).find(cell => cell?.key === key)
    const canEnd = cell && !cell.isDisabled && !cell.refusal
    return canEnd ? { first: range.first, last: key } : range
  })

  /** Announced politely: what to do next, and then the result. */
  const rangeStatus = computed(() => {
    if (!selectedRange.value) return ''
    const { first, last } = selectedRange.value
    if (startKey.value !== null) {
      const next = openStart.value === null ? labels.value.unavailable : labels.value.chooseRangeEnd
      return `${namesOf(dateOf(first)).name}, ${next}`
    }
    return [...new Set([first, last])].map(key => namesOf(dateOf(key)).name).join(' – ')
  })
  // #endregion range preview

  // #region navigation
  /** Whether a date in bounds is on an earlier or a later page. */
  const canPageBack = computed(() => !props.disabled && min.value < pageRange.value.first)
  const canPageForward = computed(() => !props.disabled && max.value > pageRange.value.last)

  /** The paging by the user since the view opened. */
  let paging: { from: Date, to: Date } | null = null

  /**
   * Where `Escape` goes back to. The paging counts only while the Visible Date is on `to`. After a move
   * from outside it is over, so `Escape` does not hide the date that arrived.
   */
  const returnDate = () => paging && isVisibleDate(paging.to) ? paging.from : visibleDate.value

  /** Stops at the bound, so the user never arrives at a page with nothing to pick. */
  function moveVisibleDate(months: number) {
    const to = firstMonthFor(clampDate(addMonths(visibleDate.value, months), props.minDate, props.maxDate))
    paging = { from: returnDate(), to }
    setVisibleDate(to)
  }

  /** The header buttons: one page of the view, or a year in the day grid. */
  function pageBy(months: number) {
    if (months < 0 ? canPageBack.value : canPageForward.value) moveVisibleDate(months)
  }

  function setView(next: CalendarPeriod) {
    if (props.disabled) return
    paging = null
    view.value = next
    setCursor(null)
    focusTabStop()
  }

  const isRtl = () => getComputedStyle(body.value!).direction === 'rtl'

  /** The period that a key moves to, or `undefined` for a key that the grid does not use. */
  function targetOf(event: KeyboardEvent, from: number): number | undefined {
    const columns = COLUMNS[view.value]
    const column = columnOf(from, view.value, props.weekStartsOn)
    switch (event.key) {
      // A right-to-left page draws the next period on the left.
      case 'ArrowLeft': return from + (isRtl() ? 1 : -1)
      case 'ArrowRight': return from + (isRtl() ? -1 : 1)
      case 'ArrowUp': return from - columns
      case 'ArrowDown': return from + columns
      case 'Home': return from - column
      case 'End': return from - column + columns - 1
      case 'PageUp':
      case 'PageDown': {
        // `Shift` jumps a year in the day grid. A page of a panel is a year or more already, so
        // there the key moves nothing, but it also must not scroll the document.
        if (event.shiftKey && view.value !== 'date') return from
        const months = event.shiftKey ? 12 : PAGE_MONTHS[view.value]
        const target = addMonths(dateOf(from), event.key === 'PageUp' ? -months : months)
        return periodNumber(target, view.value)
      }
    }
  }

  /**
   * One keymap for every view, on the root. `Enter` and `Space` do not pick here: the cells are native
   * buttons. `Escape` works in the header too. It bubbles to the wrapper only when the user did nothing
   * here that it can undo: no start that they picked, and no panel to leave.
   */
  function handleKeydown(event: KeyboardEvent) {
    // Alt+ArrowLeft is "back" in the browser, and Ctrl or Command with a key is a shortcut.
    if (event.altKey || event.ctrlKey || event.metaKey) return
    if (event.key === 'Escape') {
      // The user has no pick to undo when the start came from the parent, or when the parent took it.
      const canUndo = isPicked.value && replacedEnd.value === null
      if (canUndo || !isTerminal.value) {
        // A `Popover` around the Calendar closes on Escape. One key must not do both.
        event.stopPropagation()
        event.preventDefault()
      }
      if (!isTerminal.value) {
        setVisibleDate(returnDate())
        setView(props.period)
      } else if (canUndo) {
        dropStart()
      } else if (startKey.value !== null) {
        // Not `dropStart`, which forgets the pick. The preview would then move while the wrapper closes.
        pendingStart.value = null
      }
      return
    }
    if (props.disabled || !isNodeInside(body.value, event.target)) return
    // A held `Enter` is one press. The `Enter` that picks the start would otherwise also pick the end.
    if (event.repeat && event.key === 'Enter') return event.preventDefault()

    const target = targetOf(event, awaited ?? tabStop.value ?? pageRange.value.first)
    if (target === undefined) return
    event.preventDefault()

    const key = clamp(target, min.value, max.value)
    // Whole pages, so a Navigational Panel keeps the month that the user came from.
    const keyPage = pageNumber(dateOf(key), view.value)
    const offset = keyPage - clamp(keyPage, page.value, lastPage.value)
    if (offset) moveVisibleDate(offset * PAGE_MONTHS[view.value])
    setCursor(key)
    focusTabStop()
  }
  // #endregion navigation

  // #region commit
  /** A parent can keep a start of its own. It is then no pick of the user. */
  function dropStart() {
    pickedKey.value = null
    pendingStart.value = null
  }

  /**
   * The only place that changes the model, and only for a pick by the user. An incoming value is
   * matched and never corrected. See ADR-0007 and ADR-0008.
   */
  function commit(key: number) {
    if (props.mode === 'range') {
      commitRange(key)
      return
    }
    const wasSelected = selectedKeys.value.has(key)

    if (props.mode === 'multiple') {
      const others = selectedDates.value.filter(selected => periodNumber(selected, props.period) !== key)
      model.value = (wasSelected ? others : [...others, dateOf(key)])
        .sort((a, b) => periodNumber(a, 'date') - periodNumber(b, 'date'))
      if (!wasSelected) onSelect(dateOf(key))
      return
    }

    if (wasSelected && props.deselectable) {
      model.value = null
      return
    }
    // A second pick of the Selected period writes nothing; a wrapper still closes on it.
    if (!wasSelected) model.value = dateOf(key)
    // An Outside Day brings its own month, so the new selection does not stay dimmed.
    pageTo(dateOf(key))
    onSelect(dateOf(key))
  }

  /**
   * The first pick is the start and the second one is the end. A pick before the start is a new
   * start. The model changes only when it has both ends. See DESIGN.md, "Range mode".
   */
  function commitRange(key: number) {
    const start = openStart.value
    if (start === null || key < start) {
      pickedKey.value = key
      pendingStart.value = dateOf(key)
      pageTo(dateOf(key))
      return
    }
    const [first, last] = selectedDates.value
    const isSameRange = isSamePeriod(first, dateOf(start), props.period) && isSamePeriod(last, dateOf(key), props.period)
    if (!isSameRange) model.value = [dateOf(start), dateOf(key)]
    dropStart()
    pageTo(dateOf(key))
    onSelect(dateOf(key))
  }

  /**
   * A press on a cell. The Terminal View commits and a panel above it goes one view down. The
   * tab stop moves too, so the arrows continue from the pressed cell. An Unavailable period takes
   * the tab stop and commits nothing.
   */
  function select({ key, isDisabled, refusal }: CalendarGridCell) {
    if (isDisabled) return
    setCursor(key)
    if (isTerminal.value) {
      // A second press drops a start that cannot be a Range of one period, or that is not available any
      // more. It is the way out for a user with no `Escape` key.
      if (key === startKey.value && (refusal || isRefused(key, key))) dropStart()
      else if (!refusal) commit(key)
      return
    }
    // From the start of one period to the start of the other, so a picked year keeps the month.
    const currentStart = startOfPeriod(visibleDate.value, view.value)
    moveVisibleDate(periodNumber(dateOf(key), 'month') - periodNumber(currentStart, 'month'))
    // Only a day has a step between the years and the Terminal View. Quarter is not that step:
    // nobody wants a four-step drill-down to pick a day.
    setView(view.value === 'year' && props.period === 'date' ? 'month' : props.period)
  }
  // #endregion commit

  /** The days of the model, as text for the same reason that the bounds are numbers. */
  const modelDays = computed(() => {
    // In multiple mode the user adds dates and pages on purpose, so nothing follows the model.
    const dates = props.mode === 'multiple' ? [] : selectedDates.value
    return dates.map(date => periodNumber(date, 'date')).join()
  })

  /**
   * Gives the tab stop and the page to dates from outside. After a pick, the cursor is on one of them
   * already.
   */
  function follow(dates: Date[]) {
    if (!dates.some(date => periodNumber(date, view.value) === cursor.value)) setCursor(null)
    paging = null
    // From the prop: a parent that owns the Visible Date also decides when it follows.
    if (props.visibleDate === undefined && !dates.some(isVisible)) pageTo(dates[0]!)
  }

  watch([modelDays, startKey], ([days, start], [lastDays, lastStart]) => {
    if (start !== pickedKey.value) pickedKey.value = null
    if (start !== null && start !== lastStart) {
      // After a pick, the page and the tab stop stay on the start.
      follow([periodStart(pickedKey.value ?? replacedEnd.value ?? start, props.period)])
    } else if (days !== lastDays) {
      // A Range from outside, such as a preset, ends the one that the user is picking.
      if (start !== null) dropStart()
      const end = replacedEnd.value
      if (days) follow(end === null ? selectedDates.value : [periodStart(end, props.period)])
    }
  })

  // The user must not stay in a view that no longer commits.
  watch(() => props.period, (next) => {
    view.value = next
    setCursor(null)
  })

  return {
    props,
    labels,
    view,
    isTerminal,
    monthCount,
    grids,
    dayRowCount,
    weekdays,
    headings,
    title,
    gridAttrs,
    isSelected,
    startKey,
    replacedEnd,
    shownRange,
    hovered,
    rangeStatus,
    currentKey,
    tabStop,
    canPageBack,
    canPageForward,
    select,
    setView,
    pageBy,
    handleKeydown,
    focusTabStop,
    follow,
  }
}

export type UseCalendarReturn = ReturnType<typeof useCalendar>
