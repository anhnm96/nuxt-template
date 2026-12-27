import type { CalendarWrapper } from '../../../../tests/utils/mountCalendar'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { countUpdates } from '../../../../tests/utils/countUpdates'
import { testI18n } from '../../../../tests/utils/i18n'
import { dayNamed, monthOf, mountCalendar, openMonthPanel, press, tabStopOf } from '../../../../tests/utils/mountCalendar'
import { isSameDay } from './utils'

const NOW = new Date(2026, 8, 26, 15, 42)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})

enableAutoUnmount(afterEach)

afterEach(() => {
  vi.useRealTimers()
})

/** A day of September 2026. */
const sep = (day: number) => new Date(2026, 8, day)

/** Mounts a Calendar whose parent writes back what the user picks. */
function mountRange(props: Record<string, any> = {}, options?: Parameters<typeof mountCalendar>[1]) {
  const wrapper: CalendarWrapper = mountCalendar({
    'mode': 'range',
    'modelValue': null,
    'onUpdate:modelValue': (modelValue: unknown) => wrapper.setProps({ modelValue }),
    ...props,
  }, options)
  return wrapper
}

const day = (wrapper: CalendarWrapper, number: number) => dayNamed(wrapper, `September ${number},`)

async function pick(wrapper: CalendarWrapper, ...days: number[]) {
  for (const number of days) {
    await day(wrapper, number).trigger('click')
    await flushPromises()
  }
}

/** What the cells draw, in short: `9 start, 10 middle, 11 end`. */
function drawn(wrapper: CalendarWrapper) {
  return wrapper.findAll('[data-range]')
    .map(cell => `${cell.text()} ${cell.attributes('data-range')}`)
    .join(', ')
}

const lastModel = (wrapper: CalendarWrapper) => wrapper.emitted('update:modelValue')?.at(-1)?.[0]

describe('picking a range', () => {
  it('changes the model once, when it has both ends', async () => {
    const wrapper = mountRange()
    await pick(wrapper, 9)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    expect(wrapper.emitted('update:pendingStart')).toEqual([[sep(9)]])

    await pick(wrapper, 12)
    expect(wrapper.emitted('update:modelValue')).toEqual([[[sep(9), sep(12)]]])
    expect(wrapper.emitted('update:pendingStart')!.at(-1)).toEqual([null])
    expect(drawn(wrapper)).toBe('9 start, 10 middle, 11 middle, 12 end')
  })

  it('takes a day before the start as a new start', async () => {
    const wrapper = mountRange()
    await pick(wrapper, 9, 4)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()

    await pick(wrapper, 9)
    expect(lastModel(wrapper)).toEqual([sep(4), sep(9)])
  })

  it('makes a range of one day with a second press on the start', async () => {
    const wrapper = mountRange()
    await pick(wrapper, 9, 9)
    expect(lastModel(wrapper)).toEqual([sep(9), sep(9)])
    expect(drawn(wrapper)).toBe('9 single')
  })

  it('starts a new range after a finished one, and keeps the old one in the model until then', async () => {
    const wrapper = mountRange({ modelValue: [sep(9), sep(12)] })
    await pick(wrapper, 10)
    expect(drawn(wrapper)).toBe('10 single')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()

    await pick(wrapper, 12)
    expect(lastModel(wrapper)).toEqual([sep(10), sep(12)])
  })

  it('emits select for the end only, also when the range is the same', async () => {
    const wrapper = mountRange({ modelValue: [new Date(2026, 8, 9, 14), sep(12)] })
    await pick(wrapper, 9)
    expect(wrapper.emitted('select')).toBeUndefined()

    await pick(wrapper, 12)
    expect(wrapper.emitted('select')).toEqual([[sep(12)]])
    // The parent gave a time with its date, and ADR-0007 does not let the Calendar remove it.
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('draws a model with its ends in the wrong order, and does not correct it', () => {
    const wrapper = mountRange({ modelValue: [sep(12), sep(10)] })
    expect(drawn(wrapper)).toBe('10 start, 11 middle, 12 end')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('draws a range with a sentinel for "no end date"', () => {
    const wrapper = mountRange({ modelValue: [sep(28), new Date(9999, 11, 31)] })
    expect(wrapper.findAll('[data-selected]')).toHaveLength(13)
  })

  it('stays on the month of the end, and does not page back to the start', async () => {
    const wrapper = mountRange()
    await pick(wrapper, 28)
    await wrapper.find('[aria-label="Next month"]').trigger('click')
    await dayNamed(wrapper, 'October 20,').trigger('click')
    await flushPromises()

    expect(lastModel(wrapper)).toEqual([sep(28), new Date(2026, 9, 20)])
    expect(monthOf(wrapper)).toBe('October 2026')
    expect(tabStopOf(wrapper)!.text()).toBe('20')
  })

  it('gives dates that the consumer can change', async () => {
    const wrapper = mountRange({ onSelect: (date: Date) => date.setFullYear(2000) })
    await pick(wrapper, 9, 12)
    expect(lastModel(wrapper)).toEqual([sep(9), sep(12)])
  })

  it('selects whole periods at a coarse period', async () => {
    const wrapper = mountRange({ period: 'quarter' })
    const cells = wrapper.findAll('.calendar-cell')
    await cells[1]!.trigger('click')
    await cells[3]!.trigger('click')
    expect(lastModel(wrapper)).toEqual([new Date(2026, 3, 1), new Date(2026, 9, 1)])
    expect(drawn(wrapper)).toBe('Q2 start, Q3 middle, Q4 end')
  })
})

describe('Escape', () => {
  it('drops the start before it reaches the wrapper', async () => {
    const wrapper = mountRange({ modelValue: [sep(9), sep(12)] })
    const outside = vi.fn()
    document.body.addEventListener('keydown', outside)
    await pick(wrapper, 20)

    await press(wrapper, 'Escape')
    expect(outside).not.toHaveBeenCalled()
    expect(drawn(wrapper)).toBe('9 start, 10 middle, 11 middle, 12 end')

    await press(wrapper, 'Escape')
    expect(outside).toHaveBeenCalledOnce()
    document.body.removeEventListener('keydown', outside)
  })

  it('leaves a month panel first, and keeps the start', async () => {
    const wrapper = mountRange()
    await pick(wrapper, 20)
    await openMonthPanel(wrapper)
    await press(wrapper, 'Escape')
    expect(drawn(wrapper)).toBe('20 single')
  })
})

describe('the preview', () => {
  const previewed = (wrapper: CalendarWrapper) => wrapper.findAll('[data-preview]').map(cell => cell.text()).join(' ')

  it('follows the pointer, and goes back to the keyboard when the pointer leaves', async () => {
    const wrapper = mountRange()
    await pick(wrapper, 9)
    await press(wrapper, 'ArrowRight')
    expect(previewed(wrapper)).toBe('9 10')

    await day(wrapper, 12).trigger('pointermove')
    expect(previewed(wrapper)).toBe('9 10 11 12')
    expect(drawn(wrapper)).toBe('9 start, 10 middle, 11 middle, 12 end')

    await wrapper.find('.calendar-body').trigger('pointerleave')
    expect(previewed(wrapper)).toBe('9 10')
  })

  it('goes with an arrow key while the pointer rests on another day', async () => {
    const wrapper = mountRange()
    await pick(wrapper, 9)
    await day(wrapper, 20).trigger('pointermove')
    await press(wrapper, 'ArrowRight')
    expect(previewed(wrapper)).toBe('9 10')
  })

  it('does not go to a pointer that rested on a day before there was a start', async () => {
    const wrapper = mountRange()
    await day(wrapper, 20).trigger('pointermove')
    await pick(wrapper, 9)
    expect(previewed(wrapper)).toBe('9')
  })

  it('does not go back to a resting pointer after Escape and a new start', async () => {
    const wrapper = mountRange()
    await pick(wrapper, 9)
    await day(wrapper, 20).trigger('pointermove')
    await press(wrapper, 'Escape')
    await pick(wrapper, 9)
    expect(previewed(wrapper)).toBe('9')
  })

  it('shows nothing for a day that a pick would not take as the end', async () => {
    const wrapper = mountRange({ maxDate: sep(20), isDateUnavailable: (date: Date) => date.getDate() === 12 })
    await pick(wrapper, 9)
    for (const number of [4, 12, 13, 25]) {
      await day(wrapper, number).trigger('pointermove')
      expect(previewed(wrapper), `day ${number}`).toBe('9')
    }
  })

  it('does not move the page, the model or the tab stop', async () => {
    const wrapper = mountRange()
    await pick(wrapper, 9)
    await day(wrapper, 12).trigger('pointermove')
    expect(tabStopOf(wrapper)!.text()).toBe('9')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    // `aria-selected` is what the user has, and not what a pick would give.
    expect(wrapper.findAll('[aria-selected="true"]')).toHaveLength(1)
  })

  it('renders only the cells that change, and asks the consumer nothing', async () => {
    const counter = countUpdates('CalendarCell')
    const isDateUnavailable = vi.fn(() => false)
    const describeDate = vi.fn(() => '$140')
    const wrapper = mountRange({ isDateUnavailable, describeDate }, { mixins: [counter.mixin] })
    await pick(wrapper, 9)
    await day(wrapper, 20).trigger('pointermove')

    counter.count = 0
    isDateUnavailable.mockClear()
    describeDate.mockClear()
    await day(wrapper, 21).trigger('pointermove')
    expect(counter.count).toBe(2)
    expect(isDateUnavailable).not.toHaveBeenCalled()
    expect(describeDate).not.toHaveBeenCalled()
  })

  it('renders nothing for the pointer when there is no start', async () => {
    const counter = countUpdates('CalendarCell')
    const wrapper = mountRange({}, { mixins: [counter.mixin] })
    await day(wrapper, 20).trigger('pointermove')
    expect(counter.count).toBe(0)
  })
})

describe('the page is not built again', () => {
  /** An inline `:model-value="[toDate(a), toDate(b)]"` gives other objects for each render of the parent. */
  it('for new dates of the same days', async () => {
    // Only a refused day depends on the selected range.
    const isDateUnavailable = vi.fn((date: Date) => date.getDate() === 20)
    const wrapper = mountRange({ isDateUnavailable, modelValue: [sep(9), sep(12)] })
    isDateUnavailable.mockClear()
    await wrapper.setProps({ modelValue: [sep(9), sep(12)] })
    expect(isDateUnavailable).not.toHaveBeenCalled()

    await wrapper.setProps({ modelValue: [sep(9), sep(13)] })
    expect(isDateUnavailable).toHaveBeenCalled()
  })

  it('for a pick, when there is no predicate to ask', async () => {
    // Each build of the page makes new dates.
    let date: Date | undefined
    const wrapper = mountRange({}, {
      slots: { day: ({ day }: any) => {
        if (day.dayOfMonth === 9 && !day.isOutside) date = day.date
        return day.dayOfMonth
      } },
    })
    const first = date
    await pick(wrapper, 9, 12)
    expect(lastModel(wrapper)).toEqual([sep(9), sep(12)])
    expect(date).toBe(first)
  })
})

describe('days that cannot be in a range', () => {
  const isSunday = (date: Date) => date.getDay() === 0
  /** The days of September that a press does nothing on. */
  const refused = (wrapper: CalendarWrapper) => wrapper.findAll('td button[aria-disabled]:not([data-outside])').map(cell => cell.text())

  it('does not cross an unavailable day', async () => {
    const wrapper = mountRange({ isDateUnavailable: isSunday })
    await pick(wrapper, 9, 14)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    // The 14th is free, so it is not struck through like the Sunday before it.
    expect(day(wrapper, 14).attributes('data-unavailable')).toBeUndefined()
    expect(day(wrapper, 13).attributes('data-unavailable')).toBeDefined()

    await pick(wrapper, 12)
    expect(lastModel(wrapper)).toEqual([sep(9), sep(12)])
  })

  it('crosses one with spanUnavailable, and still does not end on it', async () => {
    const wrapper = mountRange({ isDateUnavailable: isSunday, spanUnavailable: true })
    await pick(wrapper, 9, 13)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()

    expect(day(wrapper, 13).attributes('data-unavailable')).toBeDefined()

    await pick(wrapper, 14)
    expect(lastModel(wrapper)).toEqual([sep(9), sep(14)])
    // The Range can cross the 13th, so nothing is wrong there. It still cannot be a new start.
    expect(day(wrapper, 13).attributes('data-unavailable')).toBeUndefined()
    expect(day(wrapper, 13).attributes('aria-disabled')).toBe('true')
  })

  it('finds an unavailable day on a page that is not shown any more', async () => {
    const wrapper = mountRange({ isDateUnavailable: (date: Date) => isSameDay(date, sep(29)) })
    await pick(wrapper, 28)
    await wrapper.find('[aria-label="Next month"]').trigger('click')
    await wrapper.find('[aria-label="Next month"]').trigger('click')
    await dayNamed(wrapper, 'November 10,').trigger('click')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('gives the start to the predicate for the later days, for a shortest and a longest stay', async () => {
    const isDateUnavailable = (date: Date, start: Date | null) => {
      if (!start) return false
      const nights = date.getDate() - start.getDate()
      return nights < 2 || nights > 4
    }
    const wrapper = mountRange({ isDateUnavailable, maxDate: sep(30) })
    expect(refused(wrapper)).toEqual([])

    await pick(wrapper, 20)
    expect(refused(wrapper)).toEqual(['21', '25', '26', '27', '28', '29', '30'])
    await pick(wrapper, 21, 25)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    await pick(wrapper, 24)
    expect(lastModel(wrapper)).toEqual([sep(20), sep(24)])
  })

  it('drops the start with a second press on it, when a range of one day is not allowed', async () => {
    const wrapper = mountRange({ isDateUnavailable: isSameDay })
    await pick(wrapper, 9)
    expect(day(wrapper, 9).attributes('aria-disabled')).toBeUndefined()

    await pick(wrapper, 9)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    expect(drawn(wrapper)).toBe('')
  })

  describe('the day that the next guest arrives', () => {
    /** The night of the 12th is booked, so a stay can end on the 12th and cannot start there. */
    const isDateUnavailable = (date: Date, start: Date | null) => !start && date.getDate() === 12

    it('can be the end, and the day after it cannot', async () => {
      const wrapper = mountRange({ isDateUnavailable })
      expect(day(wrapper, 12).attributes('data-unavailable')).toBeDefined()

      await pick(wrapper, 9)
      expect(day(wrapper, 12).attributes('aria-disabled')).toBeUndefined()
      expect(day(wrapper, 13).attributes('aria-disabled')).toBe('true')
    })

    it('is not struck through as the end, and is not a new start', async () => {
      const wrapper = mountRange({ isDateUnavailable })
      await pick(wrapper, 9, 12)
      expect(lastModel(wrapper)).toEqual([sep(9), sep(12)])
      expect(day(wrapper, 12).attributes('data-unavailable')).toBeUndefined()
      expect(day(wrapper, 12).attributes('aria-disabled')).toBe('true')

      await pick(wrapper, 12)
      expect(wrapper.emitted('update:pendingStart')!.at(-1)).toEqual([null])
    })
  })

  /** ADR-0007: a value that is not valid any more is shown, and not corrected. */
  it('strikes through a day of the selected range that somebody else has now', async () => {
    const wrapper = mountRange({ modelValue: [sep(9), sep(12)] })
    await wrapper.setProps({ isDateUnavailable: (date: Date) => date.getDate() === 11 })
    expect(day(wrapper, 11).attributes()).toMatchObject({ 'data-selected': 'true', 'data-unavailable': 'true' })
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('strikes it through also with a predicate that gets the start', async () => {
    // A stay of two nights or more. It could end on the 11th, but this one goes on after it.
    const isDateUnavailable = (date: Date, start: Date | null) => start
      ? date.getDate() - start.getDate() < 2
      : date.getDate() === 11
    const wrapper = mountRange({ modelValue: [sep(9), sep(12)], isDateUnavailable })
    expect(day(wrapper, 11).attributes('data-unavailable')).toBeDefined()
    expect(day(wrapper, 12).attributes('data-unavailable')).toBeUndefined()
  })

  describe('the days between the ends of a stay of two nights or more, with spanUnavailable', () => {
    const struck = (wrapper: CalendarWrapper) => wrapper.findAll('[data-selected][data-unavailable]').map(cell => cell.text())
    /** As `pages/playground/stay-booking.vue`, with one booked night. */
    const withBooked = (night: number) => (date: Date, start: Date | null) => {
      const isFree = (first: number, last: number) => night < first || night >= last
      const number = date.getDate()
      return start
        ? number - start.getDate() < 2 || !isFree(start.getDate(), number)
        : !isFree(number, number + 2)
    }

    // No stay can start on the 11th, because its second night is booked. This one has only the first of them.
    it.each([9, 10])('are not struck through when the stay from the %sth is correct', (first) => {
      const wrapper = mountRange({ modelValue: [sep(first), sep(12)], isDateUnavailable: withBooked(12), spanUnavailable: true })
      expect(struck(wrapper)).toEqual([])
    })

    it('are struck through when somebody else has one of the nights now', async () => {
      const wrapper = mountRange({ modelValue: [sep(9), sep(13)], isDateUnavailable: withBooked(13), spanUnavailable: true })
      expect(struck(wrapper)).toEqual([])

      await wrapper.setProps({ isDateUnavailable: withBooked(11) })
      expect(struck(wrapper)).toEqual(['10', '11'])
    })
  })

  it('gives copies to the predicate, so that it can change them', async () => {
    const wrapper = mountRange({
      isDateUnavailable: (date: Date, start: Date | null) => {
        date.setDate(1)
        start?.setDate(1)
        return false
      },
    })
    await pick(wrapper, 9, 12)
    expect(lastModel(wrapper)).toEqual([sep(9), sep(12)])
  })
})

describe('a start that is not available any more', () => {
  /** The bookings arrive after the user picked the 9th. A stay can still end on that day. */
  async function loseStart(props: Record<string, any> = {}) {
    const wrapper = mountRange(props)
    await pick(wrapper, 9)
    await wrapper.setProps({ isDateUnavailable: (date: Date, start: Date | null) => !start && date.getDate() === 9 })
    return wrapper
  }

  it('is struck through, and says so', async () => {
    const wrapper = await loseStart()
    expect(day(wrapper, 9).attributes()).toMatchObject({ 'data-selected': 'true', 'data-unavailable': 'true' })
    expect(wrapper.findAll('[aria-live="polite"]').at(-1)!.text()).toBe('Wednesday, September 9, 2026, unavailable')
  })

  it.each([false, true])('holds no range, so the next pick is a new start (spanUnavailable: %s)', async (spanUnavailable) => {
    const wrapper = await loseStart({ spanUnavailable })
    await day(wrapper, 12).trigger('pointermove')
    expect(drawn(wrapper)).toBe('9 single')

    await pick(wrapper, 12)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    await pick(wrapper, 14)
    expect(lastModel(wrapper)).toEqual([sep(12), sep(14)])
  })

  it('goes away with a press on it', async () => {
    const wrapper = await loseStart({ modelValue: [sep(1), sep(2)] })
    await pick(wrapper, 9)
    expect(drawn(wrapper)).toBe('1 start, 2 end')
  })

  /** A trip that is under way: the departure is before today, and the user can still change the return. */
  it('is not one that is only out of bounds', async () => {
    const wrapper = mountRange({ pendingStart: sep(9), minDate: sep(15) })
    await pick(wrapper, 18)
    expect(lastModel(wrapper)).toEqual([sep(9), sep(18)])
  })
})

/** `new Date('')`, which a form with an empty date field gives. */
describe('an Invalid Date', () => {
  const invalid = new Date('')

  it.each([[[sep(9), invalid]], [[invalid, sep(9)]]])('as one end is no range', async (modelValue) => {
    const wrapper = mountRange({ modelValue })
    expect(monthOf(wrapper)).toBe('September 2026')
    expect(drawn(wrapper)).toBe('')
    // ADR-0007: only a pick changes the model.
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()

    await pick(wrapper, 9, 12)
    expect(lastModel(wrapper)).toEqual([sep(9), sep(12)])
  })

  it('as the start is no start', async () => {
    const wrapper = mountRange({ pendingStart: invalid })
    expect(drawn(wrapper)).toBe('')
    await pick(wrapper, 9, 12)
    expect(lastModel(wrapper)).toEqual([sep(9), sep(12)])
  })
})

describe('a start from the parent', () => {
  it('lets the user pick only the end', async () => {
    const wrapper = mountRange({ modelValue: [sep(9), sep(12)] })
    await wrapper.setProps({ pendingStart: sep(9) })
    await pick(wrapper, 18)
    expect(lastModel(wrapper)).toEqual([sep(9), sep(18)])
  })

  it('shows the end that the next pick replaces, until the preview moves', async () => {
    const wrapper = mountRange({ modelValue: [sep(9), sep(12)], pendingStart: sep(9) })
    expect(drawn(wrapper)).toBe('9 start, 10 middle, 11 middle, 12 end')
    expect(tabStopOf(wrapper)!.attributes('aria-label')).toBe('Saturday, September 12, 2026, end of the range')

    await press(wrapper, 'ArrowLeft')
    expect(drawn(wrapper)).toBe('9 start, 10 middle, 11 end')
    expect(day(wrapper, 12).attributes('aria-label')).toBe('Saturday, September 12, 2026, end of the range')
  })

  it('opens on the month of that end, unless both ends fit', () => {
    const modelValue = [sep(9), new Date(2026, 11, 4)]
    expect(monthOf(mountRange({ modelValue, pendingStart: sep(9) }))).toBe('December 2026')
    expect(monthOf(mountRange({ modelValue: [sep(9), new Date(2026, 9, 4)], pendingStart: sep(9), months: 2 }))).toBe('September 2026')
  })

  it('shows that end also when the start arrives later', async () => {
    const wrapper = mountRange({ modelValue: [sep(9), new Date(2026, 11, 4)] })
    await wrapper.setProps({ pendingStart: sep(9) })
    await flushPromises()
    expect(monthOf(wrapper)).toBe('December 2026')
    expect(tabStopOf(wrapper)!.text()).toBe('4')
  })

  /** An end field where the user types. The parent does not take the `null` of the Calendar. */
  it('stays for a parent that keeps it when only the end changes', async () => {
    const wrapper = mountRange({
      'modelValue': [sep(9), sep(12)],
      'pendingStart': sep(9),
      'onUpdate:pendingStart': () => {},
    })
    await wrapper.setProps({ modelValue: [sep(9), new Date(2026, 11, 4)] })
    await flushPromises()
    expect(monthOf(wrapper)).toBe('December 2026')
    expect(tabStopOf(wrapper)!.text()).toBe('4')
    await dayNamed(wrapper, 'December 7,').trigger('click')
    expect(lastModel(wrapper)).toEqual([sep(9), new Date(2026, 11, 7)])
  })

  it('draws only the start when the user picks the same one again', async () => {
    const wrapper = mountRange({ modelValue: [sep(9), sep(12)] })
    await pick(wrapper, 9)
    expect(drawn(wrapper)).toBe('9 single')
  })

  /** A form that has two date fields, and keeps the end when the user picks another start. */
  describe('that is a pick, and that the parent takes into its range at once', () => {
    const last = new Date(2027, 2, 4)

    function mountForm() {
      const wrapper = mountRange({
        'modelValue': [sep(9), last],
        'onUpdate:pendingStart': (start: Date | null) =>
          start && wrapper.setProps({ modelValue: [start, last], pendingStart: start }),
      })
      return wrapper
    }

    it.each([9, 11])('keeps the page and the tab stop, and draws the range up to the old end (%s)', async (number) => {
      const wrapper = mountForm()
      await pick(wrapper, number)
      expect(monthOf(wrapper)).toBe('September 2026')
      expect(tabStopOf(wrapper)!.text()).toBe(String(number))
      expect(drawn(wrapper)).toMatch(new RegExp(`^${number} start, .*, 30 middle`))

      // A pointer that still rests on the start does not move the preview.
      await day(wrapper, number).trigger('pointermove')
      expect(drawn(wrapper)).toMatch(/ 30 middle/)
      await day(wrapper, 20).trigger('pointermove')
      expect(drawn(wrapper)).toMatch(/ 20 end$/)
    })

    it.each([9, 11])('is not there for Escape to undo (%s)', async (number) => {
      const wrapper = mountForm()
      await pick(wrapper, number)
      const outside = vi.fn()
      wrapper.element.parentElement!.addEventListener('keydown', outside)
      const before = drawn(wrapper)
      await press(wrapper, 'Escape')
      expect(outside).toHaveBeenCalledOnce()
      // The wrapper shows the Calendar for a moment more while it closes.
      expect(drawn(wrapper)).toBe(before)
    })
  })

  it('is no pick when the parent gives a day that the user picked before', async () => {
    const wrapper = mountRange({
      'modelValue': [sep(9), sep(12)],
      'onUpdate:pendingStart': (pendingStart: Date | null) => wrapper.setProps({ pendingStart }),
    })
    await pick(wrapper, 9)
    await wrapper.setProps({ pendingStart: null })
    await wrapper.setProps({ pendingStart: sep(9) })
    expect(drawn(wrapper)).toBe('9 start, 10 middle, 11 middle, 12 end')
  })

  it('is no pick any more when the parent gives the same day after Escape', async () => {
    const wrapper = mountRange({
      'modelValue': [sep(9), sep(12)],
      'onUpdate:pendingStart': (start: Date | null) => wrapper.setProps({ pendingStart: start ?? sep(9) }),
    })
    await pick(wrapper, 9)
    expect(drawn(wrapper)).toBe('9 single')
    const outside = vi.fn()
    wrapper.element.parentElement!.addEventListener('keydown', outside)
    await press(wrapper, 'Escape')
    expect(outside).not.toHaveBeenCalled()
    await press(wrapper, 'Escape')
    expect(outside).toHaveBeenCalledOnce()
  })

  it('goes away with Escape, which then also reaches the wrapper', async () => {
    const wrapper = mountRange({ modelValue: [sep(9), sep(12)], pendingStart: sep(9) })
    const outside = vi.fn()
    document.body.addEventListener('keydown', outside)
    await press(wrapper, 'Escape')
    document.body.removeEventListener('keydown', outside)
    expect(wrapper.emitted('update:pendingStart')).toEqual([[null]])
    expect(outside).toHaveBeenCalledOnce()
  })

  it('shows its month and takes the tab stop', async () => {
    const wrapper = mountRange()
    await wrapper.setProps({ pendingStart: new Date(2026, 10, 5) })
    await flushPromises()
    expect(monthOf(wrapper)).toBe('November 2026')
    expect(tabStopOf(wrapper)!.text()).toBe('5')
  })

  it('opens on its month', () => {
    const wrapper = mountRange({ modelValue: [sep(9), sep(12)], pendingStart: new Date(2026, 10, 5) })
    expect(monthOf(wrapper)).toBe('November 2026')
  })

  it('does nothing in the other modes', async () => {
    const wrapper = mountCalendar({ pendingStart: new Date(2026, 10, 5), modelValue: sep(14) })
    expect(monthOf(wrapper)).toBe('September 2026')
    expect(wrapper.findAll('[data-selected]').map(cell => cell.text())).toEqual(['14'])
    await pick(wrapper, 20)
    expect(wrapper.emitted('update:modelValue')).toEqual([[sep(20)]])
  })
})

it('goes to the month of a date that the wrapper asks for, and not to an Invalid Date', async () => {
  const wrapper = mountRange({ modelValue: [sep(9), new Date(2026, 11, 4)] })
  ;(wrapper.vm as any).showDate(new Date(2026, 11, 4))
  await flushPromises()
  expect(monthOf(wrapper)).toBe('December 2026')
  expect(tabStopOf(wrapper)!.text()).toBe('4')
  ;(wrapper.vm as any).showDate(new Date(Number.NaN))
  await press(wrapper, 'ArrowRight')
  expect(monthOf(wrapper)).toBe('December 2026')
  expect(tabStopOf(wrapper)!.text()).toBe('5')
})

describe('a range from outside', () => {
  it('ends the one that the user is picking, and shows its month', async () => {
    const wrapper = mountRange()
    await pick(wrapper, 9)
    await wrapper.setProps({ modelValue: [new Date(2026, 9, 5), new Date(2026, 9, 7)] })
    await flushPromises()
    expect(drawn(wrapper)).toBe('5 start, 6 middle, 7 end')
    expect(wrapper.emitted('update:pendingStart')!.at(-1)).toEqual([null])
  })

  it('ends the one that the user is picking also when it is empty', async () => {
    const wrapper = mountRange({ modelValue: [sep(9), sep(12)] })
    await pick(wrapper, 20)
    await wrapper.setProps({ modelValue: null })
    await flushPromises()
    expect(drawn(wrapper)).toBe('')
  })

  it('does not count as one when the parent gives the same days again', async () => {
    const wrapper = mountRange({ modelValue: [sep(9), sep(12)] })
    await pick(wrapper, 20)
    await wrapper.setProps({ modelValue: [sep(9), sep(12)] })
    await flushPromises()
    expect(drawn(wrapper)).toBe('20 single')
  })

  it('leaves a start that the parent gives in the same change', async () => {
    const wrapper = mountRange({ modelValue: [sep(9), sep(12)] })
    await wrapper.setProps({ modelValue: [sep(1), sep(2)], pendingStart: sep(15) })
    await flushPromises()
    expect(drawn(wrapper)).toBe('15 single')
  })
})

describe('accessibility', () => {
  it('names the ends, and selects every day between them', async () => {
    const wrapper = mountRange({ modelValue: [sep(9), sep(11)] })
    expect(wrapper.find('[role="grid"]').attributes('aria-multiselectable')).toBe('true')
    expect(wrapper.findAll('td[aria-selected="true"] button').map(cell => cell.attributes('aria-label'))).toEqual([
      'Wednesday, September 9, 2026, selected, start of the range',
      'Thursday, September 10, 2026, selected',
      'Friday, September 11, 2026, selected, end of the range',
    ])
  })

  it('names the ends in a panel too', () => {
    const wrapper = mountRange({ period: 'month', modelValue: [sep(1), new Date(2026, 10, 1)] })
    expect(wrapper.findAll('[aria-selected="true"]').map(cell => cell.attributes('aria-label')))
      .toEqual(['September 2026, start of the range', 'October 2026', 'November 2026, end of the range'])
  })

  it('tells what comes next, and then the result', async () => {
    const wrapper = mountRange()
    const status = wrapper.findAll('[aria-live="polite"]').at(-1)!
    expect(status.text()).toBe('')

    await pick(wrapper, 9)
    expect(status.text()).toBe('Wednesday, September 9, 2026, choose the end of the range')
    // An arrow key moves the preview, which is not an end yet.
    await press(wrapper, 'ArrowRight')
    expect(day(wrapper, 10).attributes('aria-label')).toBe('Thursday, September 10, 2026')

    await pick(wrapper, 10)
    expect(status.text()).toBe('Wednesday, September 9, 2026 – Thursday, September 10, 2026')
  })

  it('translates its texts', async () => {
    const wrapper = mountRange({ locale: undefined, modelValue: [sep(9), sep(11)] }, { i18n: testI18n('ja') })
    await wrapper.findAll('td button').find(cell => cell.text() === '20')!.trigger('click')
    const texts = [
      ...wrapper.findAll('[aria-label]').map(element => element.attributes('aria-label')!),
      ...wrapper.findAll('[aria-live]').map(element => element.text()),
    ]
    expect(texts.filter(text => /[a-z]/i.test(text))).toEqual([])
  })
})

describe('describeDate', () => {
  it('adds its text to the name of a day, in every mode', () => {
    const describeDate = (date: Date) => date.getDate() === 9 ? '$140' : undefined
    const wrapper = mountCalendar({ modelValue: sep(9), describeDate })
    expect(day(wrapper, 9).attributes('aria-label')).toBe('Wednesday, September 9, 2026, selected, $140')
    expect(day(wrapper, 10).attributes('aria-label')).toBe('Thursday, September 10, 2026')
  })

  it('does not describe a panel that only navigates', async () => {
    const wrapper = mountCalendar({ describeDate: () => '$140' })
    await openMonthPanel(wrapper)
    expect(wrapper.find('.calendar-cell').attributes('aria-label')).toBe('January 2026')
  })
})
