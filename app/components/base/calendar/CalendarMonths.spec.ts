import type { CalendarWrapper } from '../../../../tests/utils/mountCalendar'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { activeLabel, mountCalendar, press, tabStopOf } from '../../../../tests/utils/mountCalendar'

const NOW = new Date(2026, 8, 26, 15, 42)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})

enableAutoUnmount(afterEach)

afterEach(() => {
  vi.useRealTimers()
})

const shownMonths = (wrapper: CalendarWrapper) => wrapper.findAll('table').map(table => table.attributes('aria-label'))

describe('two months', () => {
  it('names each grid, and announces both months', () => {
    const wrapper = mountCalendar({ months: 2 })
    expect(shownMonths(wrapper)).toEqual(['September 2026', 'October 2026'])
    // `Intl` puts thin spaces around its dash.
    expect(wrapper.find('[aria-live="polite"]').text().replace(/\s/g, ' ')).toBe('September – October 2026')
  })

  it('shows each day once', () => {
    const wrapper = mountCalendar({ months: 2 })
    const names = wrapper.findAll('td button').map(cell => cell.attributes('aria-label'))
    expect(names).toHaveLength(30 + 31)
    expect(new Set(names).size).toBe(names.length)
    expect(wrapper.findAll('[data-outside]')).toHaveLength(0)
  })

  it('draws no empty row, and keeps the height of the longest month', () => {
    const rows = (wrapper: CalendarWrapper) => wrapper.findAll('table').map(table => table.findAll('tbody tr').length)
    const height = (wrapper: CalendarWrapper) => (wrapper.find('.calendar-body').element as HTMLElement).style.minHeight

    // July 2026 has 5 natural rows, and August has 6.
    const props = { months: 2, modelValue: new Date(2026, 6, 3) }
    expect(rows(mountCalendar(props))).toEqual([5, 6])
    expect(height(mountCalendar({ ...props, fixedWeeks: false }))).toContain('calc(6 *')
    expect(height(mountCalendar({ months: 2, fixedWeeks: false }))).toContain('calc(5 *')
  })

  it('has one tab stop, and the arrows go from one month to the other without a new page', async () => {
    const wrapper = mountCalendar({ months: 2, modelValue: new Date(2026, 8, 30) })
    expect(wrapper.findAll('[tabindex="0"]')).toHaveLength(1)

    await press(wrapper, 'ArrowRight')
    expect(activeLabel()).toBe('Thursday, October 1, 2026')
    expect(wrapper.findAll('[tabindex="0"]')).toHaveLength(1)
    await press(wrapper, 'PageUp')
    expect(activeLabel()).toBe('Tuesday, September 1, 2026')
    expect(wrapper.emitted('update:visibleDate')).toBeUndefined()
  })

  it('pages only as far as a key needs', async () => {
    const wrapper = mountCalendar({ months: 2, modelValue: new Date(2026, 8, 30) })
    await press(wrapper, 'PageDown', 'PageDown')
    expect(shownMonths(wrapper)).toEqual(['October 2026', 'November 2026'])
    expect(activeLabel()).toBe('Monday, November 30, 2026')

    await press(wrapper, 'PageUp', 'PageUp')
    expect(shownMonths(wrapper)).toEqual(['September 2026', 'October 2026'])
  })

  it('moves one month with a paging button, and stops when the bound is on the page', async () => {
    const wrapper = mountCalendar({ months: 2, minDate: new Date(2026, 8, 10), maxDate: new Date(2026, 10, 10) })
    const next = wrapper.find('[aria-label="Next month"]')
    expect(wrapper.find('[aria-label="Previous month"]').attributes('aria-disabled')).toBe('true')

    await next.trigger('click')
    expect(shownMonths(wrapper)).toEqual(['October 2026', 'November 2026'])
    expect(next.attributes('aria-disabled')).toBe('true')
    await next.trigger('click')
    expect(shownMonths(wrapper)).toEqual(['October 2026', 'November 2026'])
  })

  it('puts the last month beside the one before it when a year button would go past the bound', async () => {
    const wrapper = mountCalendar({ months: 2, maxDate: new Date(2027, 2, 10) })
    await wrapper.find('[aria-label="Next year"]').trigger('click')
    expect(shownMonths(wrapper)).toEqual(['February 2027', 'March 2027'])
  })

  /** A report on the past ends today. A next month with nothing to pick would waste half of the space. */
  it('opens with the month before today when nothing after today can be picked', () => {
    expect(shownMonths(mountCalendar({ months: 2, maxDate: NOW }))).toEqual(['August 2026', 'September 2026'])
    const props = { months: 2, maxDate: NOW, mode: 'range', modelValue: [new Date(2026, 8, 1), NOW] }
    expect(shownMonths(mountCalendar(props))).toEqual(['August 2026', 'September 2026'])
  })

  it('still shows a selection after the bound', () => {
    const wrapper = mountCalendar({ months: 2, maxDate: NOW, modelValue: new Date(2027, 0, 5) })
    expect(shownMonths(wrapper)).toEqual(['January 2027', 'February 2027'])
  })

  it('stays when a value from outside is on the page, and follows it when it is not', async () => {
    const wrapper = mountCalendar({ months: 2, modelValue: new Date(2026, 8, 30) })
    await wrapper.setProps({ modelValue: new Date(2026, 9, 14) })
    await flushPromises()
    expect(shownMonths(wrapper)).toEqual(['September 2026', 'October 2026'])
    expect(tabStopOf(wrapper)!.text()).toBe('14')

    await wrapper.setProps({ modelValue: new Date(2026, 10, 14) })
    await flushPromises()
    expect(shownMonths(wrapper)).toEqual(['November 2026', 'December 2026'])
  })

  it('has text for its headings, and no way into a panel', () => {
    expect(mountCalendar({ months: 2 }).findAll('.calendar-heading')).toHaveLength(0)
  })

  it('numbers the weeks of each month', () => {
    const wrapper = mountCalendar({ months: 2, showWeekNumbers: true })
    const weeks = wrapper.findAll('table').map(table => table.findAll('tbody th').map(th => th.text()))
    expect(weeks).toEqual([['36', '37', '38', '39', '40'], ['40', '41', '42', '43', '44']])
  })

  it('is one panel at a coarse period', () => {
    const wrapper = mountCalendar({ months: 2, period: 'month' })
    expect(wrapper.findAll('[role="grid"]')).toHaveLength(1)
    expect(wrapper.findAll('.calendar-cell')).toHaveLength(12)
  })

  /** `Math.floor(width / 320)` is 0 on the first render, before the element has a width. */
  it.each([0, -1, Number.NaN, 1.5])('is one month for a count of %s', (months) => {
    const wrapper = mountCalendar({ months })
    expect(shownMonths(wrapper)).toEqual(['September 2026'])
    expect(wrapper.findAll('.calendar-heading')).toHaveLength(2)
  })

  it('goes back to one month with its panels when the screen gets narrow', async () => {
    const wrapper = mountCalendar({ months: 2, modelValue: new Date(2026, 9, 14) })
    await wrapper.setProps({ months: 1 })
    expect(shownMonths(wrapper)).toEqual(['October 2026'])
    expect(wrapper.findAll('.calendar-heading')).toHaveLength(2)
    expect(wrapper.findAll('[tabindex="0"]')).toHaveLength(1)
  })
})
