import type { CalendarWrapper } from '../../../../tests/utils/mountCalendar'
import type { CalendarPeriod } from './utils'
import dayjs from 'dayjs/esm'
import isoWeek from 'dayjs/esm/plugin/isoWeek'
import quarterOfYear from 'dayjs/esm/plugin/quarterOfYear'
import { countUpdates } from '../../../../tests/utils/countUpdates'
import { testI18n } from '../../../../tests/utils/i18n'
import { monthOf, mountCalendar, openMonthPanel } from '../../../../tests/utils/mountCalendar'
import { addMonths, buildMonthMatrix, endOfPeriod, pageBounds, pageNumber, pageRows, periodNumber, periodStart, startOfPeriod, weekNumberForRow } from './utils'

dayjs.extend(isoWeek)
dayjs.extend(quarterOfYear)

/** Pinned so the Today marker and the seeded Visible Date are deterministic. */
const NOW = new Date(2026, 8, 26, 15, 42)

beforeEach(() => {
  // Only `Date` — faking `setTimeout`/`queueMicrotask` too would stall Nuxt's async
  // bootstrap and Vue's `nextTick`, and the whole file times out.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})

afterEach(() => {
  vi.useRealTimers()
})

function dayButtons(wrapper: CalendarWrapper) {
  return wrapper.findAll('td[role="gridcell"] button')
}

/** The button for a day of the current Visible Date, ignoring Outside Days. */
function findDay(wrapper: CalendarWrapper, dayOfMonth: number) {
  return dayButtons(wrapper).find(button =>
    button.text() === String(dayOfMonth) && button.attributes('data-outside') === undefined)!
}

describe('grid shape', () => {
  it('draws 6 rows by default, even for a month that needs 5', () => {
    // September 2026 starts on a Tuesday: 2 leading + 30 days + 3 trailing = 35 cells.
    const wrapper = mountCalendar()
    expect(wrapper.findAll('tbody tr')).toHaveLength(6)
    expect(dayButtons(wrapper)).toHaveLength(42)
  })

  it('falls back to natural rows when fixedWeeks is off', () => {
    const wrapper = mountCalendar({ fixedWeeks: false })
    expect(wrapper.findAll('tbody tr')).toHaveLength(5)
  })

  it('starts the week on Sunday by default and honours weekStartsOn', () => {
    expect(mountCalendar().findAll('thead th').map(th => th.text()))
      .toEqual(['SSunday', 'MMonday', 'TTuesday', 'WWednesday', 'TThursday', 'FFriday', 'SSaturday'])

    const monday = mountCalendar({ weekStartsOn: 1 })
    expect(monday.findAll('thead th')[0]!.text()).toContain('Monday')
  })

  it('marks leading and trailing days as Outside, and leaves them selectable', () => {
    const wrapper = mountCalendar()
    const outside = dayButtons(wrapper).filter(b => b.attributes('data-outside') !== undefined)

    // 2 leading (Aug 30–31) + 3 trailing (Oct 1–3) + a whole padding row of 7.
    expect(outside).toHaveLength(12)
    expect(outside.every(b => b.attributes('disabled') === undefined)).toBe(true)
  })

  it('renders weekday names and the heading in the given locale', () => {
    const wrapper = mountCalendar({ locale: 'ja-JP' })
    expect(wrapper.findAll('thead th')[0]!.text()).toContain('日')
    // Japanese puts the year first; the header parts must follow.
    expect(wrapper.find('.calendar').text()).toContain('2026')
  })
})

describe('body height', () => {
  function minHeight(wrapper: CalendarWrapper) {
    return (wrapper.find('.calendar-body').element as HTMLElement).style.minHeight || null
  }

  it('pins to the day grid so a panel swap does not change the height', () => {
    expect(minHeight(mountCalendar())).toBe('calc(6 * var(--calendar-cell) + 1.25rem)')
  })

  /**
   * The pin follows the grid rather than assuming 6 rows. Without this, turning off
   * `fixedWeeks` leaves the panels taller than the day view they replaced.
   */
  it('follows the natural row count when fixedWeeks is off', () => {
    // September 2026 needs 5 rows.
    expect(minHeight(mountCalendar({ fixedWeeks: false })))
      .toBe('calc(5 * var(--calendar-cell) + 1.25rem)')
  })

  it('drops the pin entirely under autoHeight', () => {
    expect(minHeight(mountCalendar({ autoHeight: true }))).toBeNull()
    expect(minHeight(mountCalendar({ autoHeight: true, fixedWeeks: false }))).toBeNull()
  })
})

describe('week numbers', () => {
  it('is hidden unless asked for', () => {
    expect(mountCalendar().find('th[scope="row"]').exists()).toBe(false)
  })

  it('labels a row by the ISO week of its Thursday, not its first cell', () => {
    // Sun Aug 30 2026 is ISO W35, but the row's other six days are W36.
    const wrapper = mountCalendar({ showWeekNumbers: true })
    const rowHeaders = wrapper.findAll('th[scope="row"]')
    expect(rowHeaders[0]!.text()).toBe('36')
    expect(rowHeaders[0]!.attributes('role')).toBe('rowheader')
  })

  it('is not clickable', () => {
    const wrapper = mountCalendar({ showWeekNumbers: true })
    expect(wrapper.find('th[scope="row"] button').exists()).toBe(false)
  })
})

describe('single mode', () => {
  it('emits local midnight, discarding any time component', async () => {
    const wrapper = mountCalendar()
    await findDay(wrapper, 14).trigger('click')

    const [emitted] = wrapper.emitted('update:modelValue')!.at(-1) as [Date]
    expect(emitted).toEqual(new Date(2026, 8, 14, 0, 0, 0, 0))
  })

  it('does nothing when the selected day is clicked again', async () => {
    const wrapper = mountCalendar({ modelValue: new Date(2026, 8, 14) })
    await findDay(wrapper, 14).trigger('click')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  /** A wrapper closes on `select`, so it must fire also when the model does not change. */
  it('emits select for every pick, and not for an unavailable day', async () => {
    const wrapper = mountCalendar({
      modelValue: new Date(2026, 8, 14),
      isDateUnavailable: (date: Date) => date.getDate() === 15,
    })

    await findDay(wrapper, 14).trigger('click')
    await findDay(wrapper, 15).trigger('click')
    await findDay(wrapper, 16).trigger('click')

    expect(wrapper.emitted('select')).toEqual([[new Date(2026, 8, 14)], [new Date(2026, 8, 16)]])
  })

  it('does not emit select for a click that removes a value', async () => {
    const cleared = mountCalendar({ modelValue: new Date(2026, 8, 14), deselectable: true })
    await findDay(cleared, 14).trigger('click')
    expect(cleared.emitted('select')).toBeUndefined()

    const multiple = mountCalendar({ mode: 'multiple', modelValue: [new Date(2026, 8, 14)] })
    await findDay(multiple, 14).trigger('click')
    await findDay(multiple, 16).trigger('click')
    expect(multiple.emitted('select')).toEqual([[new Date(2026, 8, 16)]])
  })

  it.each([
    ['month', new Date(2026, 8, 1), 'Sep'],
    ['quarter', new Date(2026, 6, 1), 'Q3'],
    ['year', new Date(2026, 0, 1), '2026'],
  ])('emits select from the %s panel for a second click on the selected cell', async (period, value, text) => {
    const wrapper = mountCalendar({ period, modelValue: value })
    const cell = wrapper.findAll('[role="gridcell"]').find(c => c.text() === text)!
    await cell.trigger('click')

    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    expect(wrapper.emitted('select')).toEqual([[value]])
  })

  it('clears to null on re-click when deselectable', async () => {
    const wrapper = mountCalendar({ modelValue: new Date(2026, 8, 14), deselectable: true })
    await findDay(wrapper, 14).trigger('click')
    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual([null])
  })

  it('matches a model value at day granularity, ignoring its time', () => {
    const wrapper = mountCalendar({ modelValue: new Date(2026, 8, 14, 13, 0) })
    expect(findDay(wrapper, 14).attributes('data-selected')).toBe('true')
  })
})

describe('multiple mode', () => {
  it('accumulates and always emits chronological order', async () => {
    const wrapper = mountCalendar({ mode: 'multiple', modelValue: [new Date(2026, 8, 20)] })
    await findDay(wrapper, 5).trigger('click')

    const [emitted] = wrapper.emitted('update:modelValue')!.at(-1) as [Date[]]
    expect(emitted.map(d => d.getDate())).toEqual([5, 20])
  })

  it('toggles a selected date off', async () => {
    const wrapper = mountCalendar({ mode: 'multiple', modelValue: [new Date(2026, 8, 20)] })
    await findDay(wrapper, 20).trigger('click')
    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual([[]])
  })
})

/** Each `Date` that leaves the Calendar is a new one, so a consumer can change it in place. */
describe('a date that the consumer changes in place', () => {
  it('changes no other event and no later pick', async () => {
    const wrapper = mountCalendar({ onSelect: (date: Date) => date.setDate(date.getDate() + 7) })
    for (const day of [14, 20, 14]) await findDay(wrapper, day).trigger('click')
    expect(wrapper.emitted('update:modelValue')).toEqual([14, 20, 14].map(day => [new Date(2026, 8, day)]))
  })

  it('does not move the page', async () => {
    const wrapper = mountCalendar({ 'onUpdate:visibleDate': (date: Date) => date.setMonth(0) })
    await wrapper.find('[aria-label="Next month"]').trigger('click')
    expect(monthOf(wrapper)).toBe('October 2026')
  })

  it('does not reach the #day slot from the predicate', () => {
    const wrapper = mountCalendar(
      { isDateUnavailable: (date: Date) => date.setDate(1) < 0 },
      { slots: { day: '{{ params.day.dayOfMonth }}' } },
    )
    expect(findDay(wrapper, 14).attributes('aria-label')).toContain('September 14')
  })
})

describe('validity', () => {
  it('disables dates outside the bounds, inclusively and at day granularity', () => {
    // maxDate carries a time; today must still be selectable.
    const wrapper = mountCalendar({ maxDate: NOW })
    expect(findDay(wrapper, 26).attributes('disabled')).toBeUndefined()
    expect(findDay(wrapper, 27).attributes('disabled')).toBeDefined()
  })

  it('renders isDateUnavailable days as focusable and struck through', () => {
    const wrapper = mountCalendar({
      isDateUnavailable: (date: Date) => date.getDate() === 15,
    })
    const cell = findDay(wrapper, 15)
    expect(cell.attributes('disabled')).toBeUndefined()
    expect(cell.attributes('aria-disabled')).toBe('true')
    expect(cell.attributes('data-unavailable')).toBe('true')
  })

  it('lets a bound win over isDateUnavailable', () => {
    const wrapper = mountCalendar({
      maxDate: new Date(2026, 8, 14),
      isDateUnavailable: (date: Date) => date.getDate() === 15,
    })
    const cell = findDay(wrapper, 15)
    expect(cell.attributes('disabled')).toBeDefined()
    expect(cell.attributes('data-unavailable')).toBeUndefined()
  })

  it('refuses to select an unavailable day', async () => {
    const wrapper = mountCalendar({ isDateUnavailable: (date: Date) => date.getDate() === 15 })
    await findDay(wrapper, 15).trigger('click')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  /**
   * ADR-0007. The old QuarterPicker clamped its model when the bounds moved; Calendar
   * must not — a parent that derives minDate from modelValue would otherwise loop.
   */
  it('never rewrites a model value that falls out of bounds', async () => {
    const wrapper = mountCalendar({ modelValue: new Date(2026, 8, 14) })
    await wrapper.setProps({ minDate: new Date(2026, 8, 20) })

    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    const cell = findDay(wrapper, 14)
    expect(cell.attributes('data-selected')).toBe('true')
    expect(cell.attributes('disabled')).toBeDefined()
  })
})

describe('paging buttons and the bounds', () => {
  const isDead = (wrapper: CalendarWrapper, label: string) =>
    wrapper.find(`[aria-label="${label}"]`).attributes('aria-disabled') === 'true'

  /** A controlled Visible Date need not be the first day of its month. */
  it('allows the next month when part of it is in bounds', () => {
    const wrapper = mountCalendar({
      visibleDate: new Date(2026, 8, 20),
      maxDate: new Date(2026, 9, 10),
    })
    expect(isDead(wrapper, 'Next month')).toBe(false)
  })

  it('stops at the month that holds the bound', () => {
    const wrapper = mountCalendar({
      visibleDate: new Date(2026, 8, 20),
      minDate: new Date(2026, 8, 5),
      maxDate: new Date(2026, 8, 25),
    })
    expect(isDead(wrapper, 'Previous month')).toBe(true)
    expect(isDead(wrapper, 'Next month')).toBe(true)
  })

  it('still pages back into the range from a month after maxDate', () => {
    const wrapper = mountCalendar({
      visibleDate: new Date(2030, 0, 1),
      maxDate: new Date(2026, 8, 25),
    })
    expect(isDead(wrapper, 'Previous month')).toBe(false)
    expect(isDead(wrapper, 'Previous year')).toBe(false)
    expect(isDead(wrapper, 'Next month')).toBe(true)
  })
})

describe('disabled', () => {
  it('skips the whole calendar in the tab order', () => {
    const wrapper = mountCalendar({ disabled: true })
    expect(dayButtons(wrapper).every(b => b.attributes('tabindex') === '-1')).toBe(true)
    expect(wrapper.findAll('button:not([disabled])')).toHaveLength(0)
  })

  it('freezes the Visible Date', async () => {
    const wrapper = mountCalendar({ disabled: true })
    await wrapper.find('[aria-label="Next month"]').trigger('click')
    expect(wrapper.emitted('update:visibleDate')).toBeUndefined()
  })
})

describe('accessibility', () => {
  it('names the grid and every cell in full', () => {
    const wrapper = mountCalendar({ modelValue: new Date(2026, 8, 14) })
    expect(wrapper.find('table[role="grid"]').attributes('aria-label')).toBe('September 2026')

    const cell = findDay(wrapper, 14)
    expect(cell.attributes('aria-label')).toBe('Monday, September 14, 2026, selected')
    expect(cell.element.closest('td')!.getAttribute('aria-selected')).toBe('true')
  })

  it('keeps exactly one tabbable cell', () => {
    const wrapper = mountCalendar()
    expect(dayButtons(wrapper).filter(b => b.attributes('tabindex') === '0')).toHaveLength(1)
  })
})

describe('accessibility of the header and the states', () => {
  /** WCAG 2.5.3: speech input finds a button by the text that it shows. */
  it('names the heading buttons with the text that they show', () => {
    const buttons = mountCalendar().findAll('.calendar-heading')
    expect(buttons.map(button => [button.text(), button.attributes('aria-label')])).toEqual([
      ['September', 'September, Choose month'],
      ['2026', '2026, Choose year'],
    ])
  })

  /** Focus stays on the paging button, so nothing else tells what the button did. */
  it('announces the page', async () => {
    const wrapper = mountCalendar()
    const live = wrapper.find('[aria-live="polite"]')
    expect(live.text()).toBe('September 2026')

    await wrapper.find('[aria-label="Next month"]').trigger('click')
    expect(live.text()).toBe('October 2026')
  })

  it('marks today, in the day grid and in a terminal panel', () => {
    const day = mountCalendar().findAll('[aria-current="date"]')
    expect(day.map(cell => cell.text())).toEqual(['26'])

    const month = mountCalendar({ period: 'month' }).findAll('[aria-current="date"]')
    expect(month.map(cell => cell.text())).toEqual(['Sep'])
  })

  it('tells that several dates can be selected', async () => {
    expect(mountCalendar().find('[role="grid"]').attributes('aria-multiselectable')).toBeUndefined()

    const wrapper = mountCalendar({ mode: 'multiple' })
    expect(wrapper.find('[role="grid"]').attributes('aria-multiselectable')).toBe('true')

    // A month panel that only navigates takes one month.
    await openMonthPanel(wrapper)
    expect(wrapper.find('[role="grid"]').attributes('aria-multiselectable')).toBeUndefined()
  })

  /** No consumer passed `labels`, so a Japanese page had English names. */
  it('translates every name', async () => {
    const wrapper = mountCalendar({
      locale: undefined,
      modelValue: new Date(2026, 8, 14),
      isDateUnavailable: (date: Date) => date.getDate() === 15,
    }, { i18n: testI18n('ja') })
    const names = () => wrapper.findAll('[aria-label]').map(element => element.attributes('aria-label')!)
    expect(names().filter(name => /[a-z]/i.test(name))).toEqual([])
    expect(findDay(wrapper, 14).attributes('aria-label')).toBe('2026年9月14日月曜日, 選択済み')

    await wrapper.find('[aria-label$="月を選択"]').trigger('click')
    expect(names().filter(name => /[a-z]/i.test(name))).toEqual([])
    // The locale puts the year first.
    expect(names()).toContain('2026年9月')
  })
})

describe('today', () => {
  /** The schedule page shows a Calendar all day, beside a week view with a live clock. */
  it('moves at midnight without a new mount', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    vi.setSystemTime(new Date(2026, 8, 26, 23, 59, 30))
    const wrapper = mountCalendar()
    expect(wrapper.find('[data-today]').text()).toBe('26')

    vi.advanceTimersByTime(60_000)
    await nextTick()
    expect(wrapper.find('[data-today]').text()).toBe('27')
  })
})

describe('rendering', () => {
  it('renders two cells for an arrow key', async () => {
    const counter = countUpdates('CalendarCell')
    const wrapper = mountCalendar({}, { mixins: [counter.mixin] })
    counter.count = 0
    await wrapper.find('[role="grid"]').trigger('keydown', { key: 'ArrowLeft' })
    await nextTick()
    expect(counter.count).toBe(2)
  })

  it('does not ask the predicate again for a pick', async () => {
    const isDateUnavailable = vi.fn(() => false)
    const wrapper = mountCalendar({ isDateUnavailable, modelValue: new Date(2026, 8, 14) })
    isDateUnavailable.mockClear()
    await findDay(wrapper, 20).trigger('click')
    expect(isDateUnavailable).not.toHaveBeenCalled()
  })

  /** An inline `:max-date="new Date()"` gives another object for each render of the parent. */
  it('does not build the page again for a new Date of the same day', async () => {
    const isDateUnavailable = vi.fn(() => false)
    const wrapper = mountCalendar({ isDateUnavailable, maxDate: new Date(2026, 8, 28, 10) })
    isDateUnavailable.mockClear()

    await wrapper.setProps({ maxDate: new Date(2026, 8, 28, 11) })
    expect(isDateUnavailable).not.toHaveBeenCalled()

    await wrapper.setProps({ maxDate: new Date(2026, 8, 27) })
    expect(isDateUnavailable).toHaveBeenCalled()
  })

  it('does not build the page again for another visibleDate in the same month', async () => {
    const isDateUnavailable = vi.fn(() => false)
    const wrapper = mountCalendar({ isDateUnavailable, visibleDate: new Date(2026, 8, 1) })
    isDateUnavailable.mockClear()

    await wrapper.setProps({ visibleDate: new Date(2026, 8, 20) })
    expect(isDateUnavailable).not.toHaveBeenCalled()
  })
})

/**
 * dayjs is the oracle here. The Calendar itself does not use it. The specs compare days and not
 * hours, because they must also pass in a time zone that changes its clock at midnight, where dayjs
 * ends a day one hour early.
 */
describe('pure date maths', () => {
  const UNITS = { date: 'day', month: 'month', quarter: 'quarter', year: 'year' } as const
  const PERIODS = Object.keys(UNITS) as CalendarPeriod[]
  /** A prime step, so that the days fall on every weekday and in every month. */
  const days = Array.from({ length: 2000 }, (_, index) => new Date(1950, 0, 1 + index * 37, 13, 30))

  it.each(PERIODS)('agrees with dayjs about the start and the last day of a %s', (period) => {
    for (const day of days) {
      expect(startOfPeriod(day, period)).toEqual(dayjs(day).startOf(UNITS[period]).toDate())
      expect(endOfPeriod(day, period).toDateString()).toBe(dayjs(day).endOf(UNITS[period]).toDate().toDateString())
    }
  })

  it.each(PERIODS)('gives consecutive numbers to consecutive %ss', (period) => {
    for (const day of days) {
      const number = periodNumber(day, period)
      expect(periodNumber(endOfPeriod(day, period), period)).toBe(number)
      expect(periodStart(number + 1, period)).toEqual(new Date(endOfPeriod(day, period).getTime() + 1))
    }
  })

  /** `new Date(50, 0, 1)` is in 1950. */
  it('keeps a year below 100', () => {
    const date = new Date(2000, 0, 1)
    date.setFullYear(50, 5, 15)
    for (const period of PERIODS) expect(startOfPeriod(date, period).getFullYear()).toBe(50)
  })

  it('agrees with dayjs about months, and keeps the day where it can', () => {
    for (const day of days) {
      for (const amount of [-13, -1, 1, 12]) {
        expect(addMonths(day, amount).toDateString()).toBe(dayjs(day).add(amount, 'month').toDate().toDateString())
      }
    }
    expect(addMonths(new Date(2024, 0, 31), 1)).toEqual(new Date(2024, 1, 29))
  })

  it('tiles year pages on multiples of 12, with every year on exactly one page', () => {
    const pageOf = (year: number) => pageBounds(pageNumber(new Date(year, 5, 1), 'year'), 'year')
    expect(pageOf(2016)).toEqual({ first: 2016, last: 2027 })
    expect(pageOf(2027)).toEqual({ first: 2016, last: 2027 })
    expect(pageOf(2028)).toEqual({ first: 2028, last: 2039 })
  })

  it('labels a row with the ISO week of its Thursday, whatever the week start', () => {
    for (const weekStartsOn of [0, 1, 2, 3, 4, 5, 6] as const) {
      for (let month = 0; month < 240; month++) {
        const page = pageNumber(new Date(2015, month, 1), 'date')
        for (const row of pageRows(page, 'date', { weekStartsOn, fixedWeeks: true })) {
          const dates = row.map(day => periodStart(day, 'date'))
          expect(dates[0]!.getDay()).toBe(weekStartsOn)
          expect(weekNumberForRow(row)).toBe(dayjs(dates.find(date => date.getDay() === 4)).isoWeek())
        }
      }
    }
  })

  it('produces whole rows of 7 for every month of a leap year', () => {
    for (let month = 0; month < 12; month++) {
      const matrix = buildMonthMatrix({
        visibleMonth: new Date(2024, month, 1),
        weekStartsOn: 0,
        fixedWeeks: false,
      })
      expect(matrix.every(row => row.length === 7)).toBe(true)
      expect(matrix.length).toBeGreaterThanOrEqual(4)
      expect(matrix.length).toBeLessThanOrEqual(6)
    }
  })
})
