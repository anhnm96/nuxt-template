import type { CalendarWrapper } from '../../../../tests/utils/mountCalendar'
import { mountCalendar, openMonthPanel, openYearPanel } from '../../../../tests/utils/mountCalendar'

const NOW = new Date(2026, 8, 26, 15, 42)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})

afterEach(() => {
  vi.useRealTimers()
})

const panelCells = (w: CalendarWrapper) => w.findAll('[role="gridcell"]')
const escape = (w: CalendarWrapper) => w.find('[role="grid"]').trigger('keydown', { key: 'Escape' })
/** The name of the day grid, such as "September 2026". */
const month = (w: CalendarWrapper) => w.find('table[role="grid"]').attributes('aria-label')

describe('the header', () => {
  it('renders month and year as separate buttons in locale order', () => {
    const en = mountCalendar()
    expect(en.find('.calendar').text()).toContain('September')

    // Japanese puts the year first — the buttons follow Intl.formatToParts.
    const ja = mountCalendar({ locale: 'ja-JP' })
    const text = ja.find('.calendar').text()
    expect(text.indexOf('2026')).toBeLessThan(text.indexOf('9'))
  })
})

describe('views swap in place', () => {
  it('replaces the day grid rather than layering over it', async () => {
    const wrapper = mountCalendar()
    await openMonthPanel(wrapper)

    expect(wrapper.find('table[role="grid"]').exists()).toBe(false)
    expect(panelCells(wrapper)).toHaveLength(12)
    // The header swaps too: month view offers only year paging and the way up.
    expect(wrapper.find('[aria-label="Previous month"]').exists()).toBe(false)
    expect(wrapper.find('[aria-label$="Choose year"]').exists()).toBe(true)
  })

  it('returns to the day grid on Escape without changing the selection', async () => {
    const wrapper = mountCalendar()
    await openMonthPanel(wrapper)
    await escape(wrapper)

    expect(wrapper.find('table[role="grid"]').exists()).toBe(true)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })
})

describe('panels navigate, never commit', () => {
  it('moves the Visible Date when a month is picked, and leaves the model alone', async () => {
    const wrapper = mountCalendar()
    await openMonthPanel(wrapper)
    await panelCells(wrapper)[1]!.trigger('click')

    expect(wrapper.emitted('update:visibleDate')!.at(-1)![0]).toEqual(new Date(2026, 1, 1))
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    expect(wrapper.find('table[role="grid"]').exists()).toBe(true)
  })

  it('drills year to month, not straight to the day grid', async () => {
    const wrapper = mountCalendar()
    await openYearPanel(wrapper)
    expect(panelCells(wrapper)[0]!.text()).toBe('2016')

    await panelCells(wrapper)[0]!.trigger('click')

    // Month panel, not the day grid.
    expect(wrapper.find('table[role="grid"]').exists()).toBe(false)
    expect(panelCells(wrapper)[0]!.text()).toBe('Jan')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })
})

describe('the year panel shows the page of the Visible Date', () => {
  const years = (wrapper: CalendarWrapper) => panelCells(wrapper).map(cell => cell.text())

  it('follows a new model value', async () => {
    const wrapper = mountCalendar({ period: 'year', modelValue: new Date(2026, 0, 1) })
    await wrapper.setProps({ modelValue: new Date(2040, 0, 1) })
    expect(years(wrapper)[0]).toBe('2040')
    expect(wrapper.find('[data-selected]').text()).toBe('2040')
  })

  it('follows a controlled visibleDate, and reports its own paging', async () => {
    const wrapper = mountCalendar({ period: 'year', visibleDate: new Date(2026, 0, 1) })
    await wrapper.find('[aria-label="Next years"]').trigger('click')
    expect(wrapper.emitted('update:visibleDate')).toEqual([[new Date(2038, 0, 1)]])
    expect(years(wrapper)[0]).toBe('2016')

    await wrapper.setProps({ visibleDate: new Date(2038, 0, 1) })
    expect(years(wrapper)[0]).toBe('2028')
  })

  it('keeps the month when the user pages years with the keys', async () => {
    const wrapper = mountCalendar()
    await openYearPanel(wrapper)
    await wrapper.find('[role="grid"]').trigger('keydown', { key: 'PageDown' })
    expect(wrapper.emitted('update:visibleDate')!.at(-1)![0]).toEqual(new Date(2038, 8, 1))
  })
})

describe('escape drops the paging of a panel', () => {
  it.each(['Choose month', 'Choose year'])('returns to the month that the user left (%s)', async (panel) => {
    const wrapper = mountCalendar()
    await wrapper.find(`[aria-label$="${panel}"]`).trigger('click')
    await wrapper.find('[role="grid"]').trigger('keydown', { key: 'PageDown' })
    await escape(wrapper)
    expect(month(wrapper)).toBe('September 2026')
  })

  it('keeps a year that the user picked', async () => {
    const wrapper = mountCalendar()
    await openYearPanel(wrapper)
    await panelCells(wrapper)[4]!.trigger('click') // 2020, which opens the months
    await escape(wrapper)
    expect(month(wrapper)).toBe('September 2020')
  })
})

/** Only the user's own paging is undone. A date that arrives from outside must stay visible. */
describe('escape keeps a page that arrives while a panel is open', () => {
  /** A user types a date in the field of a `DatePicker`. */
  it('of a new model value', async () => {
    const wrapper = mountCalendar()
    await openMonthPanel(wrapper)
    await wrapper.setProps({ modelValue: new Date(2027, 2, 10) })
    await escape(wrapper)
    expect(month(wrapper)).toBe('March 2027')
  })

  /** The user pages to 2027 and then types a day of the same month there. */
  it('also when the user paged to that month before', async () => {
    const wrapper = mountCalendar()
    await openMonthPanel(wrapper)
    await wrapper.find('[aria-label="Next year"]').trigger('click')
    await wrapper.setProps({ modelValue: new Date(2027, 8, 10) })
    await escape(wrapper)
    expect(month(wrapper)).toBe('September 2027')
  })

  it('of a controlled visibleDate, and asks for nothing', async () => {
    const wrapper = mountCalendar({ visibleDate: new Date(2026, 8, 1) })
    await openMonthPanel(wrapper)
    await wrapper.setProps({ visibleDate: new Date(2027, 2, 1) })
    await escape(wrapper)
    expect(month(wrapper)).toBe('March 2027')
    expect(wrapper.emitted('update:visibleDate')).toBeUndefined()
  })

  /** The parent does the same as `v-model:visibleDate`. */
  function mountControlled() {
    const wrapper = mountCalendar({
      'visibleDate': new Date(2026, 8, 1),
      'onUpdate:visibleDate': (value: Date) => wrapper.setProps({ visibleDate: value }),
    })
    return wrapper
  }

  it('and of a new model value in the month that the user paged to, with a controlled visibleDate', async () => {
    const wrapper = mountControlled()
    await openMonthPanel(wrapper)
    await wrapper.find('[aria-label="Next year"]').trigger('click')
    await wrapper.setProps({ modelValue: new Date(2027, 8, 10) })
    await escape(wrapper)
    expect(month(wrapper)).toBe('September 2027')
  })

  it('and drops only the paging after it', async () => {
    const wrapper = mountControlled()
    await openMonthPanel(wrapper)
    await wrapper.find('[aria-label="Next year"]').trigger('click')
    await wrapper.setProps({ visibleDate: new Date(2030, 2, 1) })
    await wrapper.find('[aria-label="Next year"]').trigger('click')
    await escape(wrapper)
    expect(month(wrapper)).toBe('March 2030')
  })
})

describe('year pages tile on 12', () => {
  it('shows the page containing the visible year', async () => {
    const wrapper = mountCalendar()
    await openYearPanel(wrapper)

    const years = panelCells(wrapper).map(cell => cell.text())
    expect(years[0]).toBe('2016')
    expect(years.at(-1)).toBe('2027')
    expect(wrapper.find('.calendar').text()).toContain('2016 - 2027')
  })

  it('pages without overlap, and reversibly', async () => {
    const wrapper = mountCalendar()
    await openYearPanel(wrapper)
    await wrapper.find('[aria-label="Next years"]').trigger('click')
    expect(panelCells(wrapper)[0]!.text()).toBe('2028')

    await wrapper.find('[aria-label="Previous years"]').trigger('click')
    expect(panelCells(wrapper)[0]!.text()).toBe('2016')
  })
})

describe('bounds reach the panels and the nav', () => {
  it('disables months entirely outside the range', async () => {
    const wrapper = mountCalendar({ minDate: new Date(2026, 5, 15) })
    await openMonthPanel(wrapper)

    const cells = panelCells(wrapper)
    expect(cells[4]!.attributes('disabled')).toBeDefined() // May: fully before minDate
    expect(cells[5]!.attributes('disabled')).toBeUndefined() // June: partly in range
  })

  it('disables years outside the range', async () => {
    const wrapper = mountCalendar({ minDate: new Date(2020, 0, 1) })
    await openYearPanel(wrapper)

    expect(panelCells(wrapper)[0]!.attributes('disabled')).toBeDefined() // 2016
    expect(panelCells(wrapper)[4]!.attributes('disabled')).toBeUndefined() // 2020
  })

  it('disables a nav button when everything it would reach is out of bounds', () => {
    const wrapper = mountCalendar({ minDate: new Date(2026, 8, 1) })
    expect(wrapper.find('[aria-label="Previous month"]').attributes('aria-disabled')).toBe('true')
    expect(wrapper.find('[aria-label="Next month"]').attributes('aria-disabled')).toBeUndefined()
  })

  /** March 2025 is before the bound, so no day there can be picked. */
  it('stops a year jump at the bound, not on a month with nothing to pick', async () => {
    const wrapper = mountCalendar({ modelValue: new Date(2026, 2, 10), minDate: new Date(2025, 11, 15) })
    await wrapper.find('[aria-label="Previous year"]').trigger('click')
    expect(wrapper.emitted('update:visibleDate')!.at(-1)![0]).toEqual(new Date(2025, 11, 1))
  })
})

describe('the Visible Date and the model', () => {
  it('follows a value set from outside when it is not already in view', async () => {
    const wrapper = mountCalendar({ modelValue: new Date(2026, 8, 14) })
    await wrapper.setProps({ modelValue: new Date(2026, 11, 3) })

    expect(wrapper.emitted('update:visibleDate')!.at(-1)![0]).toEqual(new Date(2026, 11, 1))
  })

  it('stays put when the new value is already in the Visible Date', async () => {
    const wrapper = mountCalendar({ modelValue: new Date(2026, 8, 14) })
    await wrapper.setProps({ modelValue: new Date(2026, 8, 20) })

    expect(wrapper.emitted('update:visibleDate')).toBeUndefined()
  })

  it('never follows in multiple mode — the user is paging deliberately', async () => {
    const wrapper = mountCalendar({ mode: 'multiple', modelValue: [new Date(2026, 8, 14)] })
    await wrapper.setProps({ modelValue: [new Date(2026, 8, 14), new Date(2026, 11, 3)] })

    expect(wrapper.emitted('update:visibleDate')).toBeUndefined()
  })

  it('does not follow when the parent owns the Visible Date', async () => {
    const wrapper = mountCalendar({
      modelValue: new Date(2026, 8, 14),
      visibleDate: new Date(2026, 8, 1),
    })
    await wrapper.setProps({ modelValue: new Date(2027, 2, 3) })

    expect(wrapper.emitted('update:visibleDate')).toBeUndefined()
  })

  /** The parent owns the Visible Date, but it can know what the user wants only from the event. */
  it('asks a parent that owns the Visible Date to show a picked Outside Day', async () => {
    const wrapper = mountCalendar({ visibleDate: new Date(2026, 8, 1) })
    await wrapper.findAll('[data-outside]').at(-1)!.trigger('click')
    expect(wrapper.emitted('update:visibleDate')).toEqual([[new Date(2026, 9, 1)]])
  })

  /** Selecting an Outside Day pages to its own month, so it stops rendering dimmed. */
  it('follows an Outside Day into its month', async () => {
    const wrapper = mountCalendar()
    // September 2026's trailing row starts at October 1st.
    const outside = wrapper.findAll('td[role="gridcell"] button')
      .find(b => b.attributes('data-outside') !== undefined && b.text() === '1')!
    await outside.trigger('click')

    expect(wrapper.emitted('update:visibleDate')!.at(-1)![0]).toEqual(new Date(2026, 9, 1))
  })
})
