import type { CalendarWrapper } from '../../../../tests/utils/mountCalendar'
import { keydown } from '../../../../tests/utils/keydown'
import { mountCalendar, tabStopOf } from '../../../../tests/utils/mountCalendar'

const NOW = new Date(2026, 8, 26, 15, 42)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})

afterEach(() => {
  vi.useRealTimers()
})

async function press(wrapper: CalendarWrapper, key: string, modifiers: Record<string, boolean> = {}) {
  await wrapper.find('table[role="grid"]').trigger('keydown', { key, ...modifiers })
}

describe('roving tabindex', () => {
  it('seeds on the selection, else today, else the first usable day', async () => {
    expect(tabStopOf(mountCalendar())!.attributes('aria-label')).toContain('September 26')

    expect(tabStopOf(mountCalendar({ modelValue: new Date(2026, 8, 3) }))!.attributes('aria-label'))
      .toContain('September 3')

    // Neither the selection nor today is in view: fall back to the first usable day.
    const elsewhere = mountCalendar({ visibleDate: new Date(2026, 0, 1) })
    expect(tabStopOf(elsewhere)!.attributes('aria-label')).toContain('January 1')
  })

  it('keeps exactly one tabbable cell after moving', async () => {
    const wrapper = mountCalendar()
    await press(wrapper, 'ArrowRight')
    expect(wrapper.findAll('button[tabindex="0"]')).toHaveLength(1)
  })
})

describe('movement', () => {
  it('moves by a day and by a week', async () => {
    const wrapper = mountCalendar()
    await press(wrapper, 'ArrowRight')
    expect(tabStopOf(wrapper)!.attributes('aria-label')).toContain('September 27')

    await press(wrapper, 'ArrowDown')
    expect(tabStopOf(wrapper)!.attributes('aria-label')).toContain('October 4')
  })

  it('pages the Visible Date when an arrow leaves it', async () => {
    const wrapper = mountCalendar({ modelValue: new Date(2026, 8, 30) })
    await press(wrapper, 'ArrowRight')

    expect(wrapper.emitted('update:visibleDate')!.at(-1)![0]).toEqual(new Date(2026, 9, 1))
    expect(tabStopOf(wrapper)!.attributes('aria-label')).toContain('October 1')
  })

  it('takes Home and End to the ends of the displayed row, not the month', async () => {
    const wrapper = mountCalendar()
    await press(wrapper, 'Home')
    // The row holding Sep 26 (a Saturday) starts on Sunday Sep 20.
    expect(tabStopOf(wrapper)!.attributes('aria-label')).toContain('September 20')

    await press(wrapper, 'End')
    expect(tabStopOf(wrapper)!.attributes('aria-label')).toContain('September 26')
  })

  /** The row that holds a bound starts or ends outside the range. */
  it('takes Home and End to the first and last usable day of a row that holds a bound', async () => {
    // The row is Sun Aug 30 to Sat Sep 5.
    const atMin = mountCalendar({ modelValue: new Date(2026, 8, 4), minDate: new Date(2026, 8, 2) })
    await press(atMin, 'Home')
    expect(tabStopOf(atMin)!.attributes('aria-label')).toContain('September 2')

    // The row is Sun Sep 27 to Sat Oct 3.
    const atMax = mountCalendar({ modelValue: new Date(2026, 8, 28), maxDate: new Date(2026, 8, 29) })
    await press(atMax, 'End')
    expect(tabStopOf(atMax)!.attributes('aria-label')).toContain('September 29')
  })

  it('continues from a clicked day, not from the day the keyboard was on', async () => {
    const wrapper = mountCalendar()
    const tenth = wrapper.findAll('td[role="gridcell"] button')
      .find(button => button.attributes('aria-label')!.includes('September 10'))!
    await tenth.trigger('click')
    expect(tabStopOf(wrapper)!.attributes('aria-label')).toContain('September 10')

    await press(wrapper, 'ArrowRight')
    expect(tabStopOf(wrapper)!.attributes('aria-label')).toContain('September 11')
  })

  it('pages a month with PageUp/PageDown and a year with Shift', async () => {
    const wrapper = mountCalendar()
    await press(wrapper, 'PageUp')
    expect(tabStopOf(wrapper)!.attributes('aria-label')).toContain('August 26')

    await press(wrapper, 'PageDown', { shiftKey: true })
    expect(tabStopOf(wrapper)!.attributes('aria-label')).toContain('August 26, 2027')
  })
})

describe('a right-to-left page', () => {
  it('moves with the arrows to the day on that side', async () => {
    const wrapper = mountCalendar()
    ;(wrapper.find('.calendar-body').element as HTMLElement).style.direction = 'rtl'
    await press(wrapper, 'ArrowLeft')
    expect(tabStopOf(wrapper)!.attributes('aria-label')).toContain('September 27')
    await press(wrapper, 'ArrowRight')
    await press(wrapper, 'ArrowRight')
    expect(tabStopOf(wrapper)!.attributes('aria-label')).toContain('September 25')
    // Up is up in both directions.
    await press(wrapper, 'ArrowUp')
    expect(tabStopOf(wrapper)!.attributes('aria-label')).toContain('September 18')
  })
})

/** `Enter` and `Space` are the native keys of a button, so `calendar.spec.ts` in `e2e/` has them. */
describe('the bounds', () => {
  const bounds = { modelValue: new Date(2026, 8, 15), minDate: new Date(2026, 7, 20), maxDate: new Date(2026, 9, 10) }

  /** The month on the other side has days to pick, so the key must not do nothing. */
  it.each([
    ['PageDown', 'October 10'],
    ['PageUp', 'August 20'],
  ])('stops %s on the bound when the same day is past it', async (key, expected) => {
    const wrapper = mountCalendar(bounds)
    await press(wrapper, key)
    expect(tabStopOf(wrapper)!.attributes('aria-label')).toContain(expected)
  })

  it('stops an arrow on the bound', async () => {
    const wrapper = mountCalendar({ ...bounds, maxDate: new Date(2026, 8, 20) })
    await press(wrapper, 'ArrowDown')
    expect(tabStopOf(wrapper)!.attributes('aria-label')).toContain('September 20')
  })

  it('does not move past maxDate', async () => {
    const wrapper = mountCalendar({ maxDate: new Date(2026, 8, 26) })
    await press(wrapper, 'ArrowRight')
    expect(tabStopOf(wrapper)!.attributes('aria-label')).toContain('September 26')
    expect(wrapper.emitted('update:visibleDate')).toBeUndefined()
  })
})

describe('keys that the grid does not own', () => {
  /** Alt+ArrowLeft is "back" in the browser. */
  it.each(['altKey', 'ctrlKey', 'metaKey'])('leaves an arrow with %s to the browser', async (modifier) => {
    const wrapper = mountCalendar()
    const event = new KeyboardEvent('keydown', { key: 'ArrowLeft', [modifier]: true, bubbles: true, cancelable: true })
    wrapper.find('[role="grid"]').element.dispatchEvent(event)
    await nextTick()
    expect(event.defaultPrevented).toBe(false)
    expect(tabStopOf(wrapper)!.attributes('aria-label')).toContain('September 26')
  })

  it('does not move the tab stop for an arrow in the header', async () => {
    const wrapper = mountCalendar()
    await wrapper.find('[aria-label="Next month"]').trigger('keydown', { key: 'ArrowRight' })
    expect(tabStopOf(wrapper)!.attributes('aria-label')).toContain('September 26')
  })
})

/** The browser clicks a button again for each repeat of `Enter`. `calendar-examples.spec.ts` in `tests/playwright/e2e` shows it. */
describe('a held Enter', () => {
  it.each(['date', 'month'] as const)('presses a cell of the %s view one time', (view) => {
    const cell = tabStopOf(mountCalendar({ view }))!.element
    expect(keydown(cell, { key: 'Enter' }).defaultPrevented).toBe(false)
    expect(keydown(cell, { key: 'Enter', repeat: true }).defaultPrevented).toBe(true)
  })

  it('still pages with a button of the header', () => {
    const next = mountCalendar().get('[aria-label="Next month"]').element
    expect(keydown(next, { key: 'Enter', repeat: true }).defaultPrevented).toBe(false)
  })
})

describe('unavailable days', () => {
  it('takes the tab stop to an unavailable day, which a press does not select', async () => {
    const wrapper = mountCalendar({ isDateUnavailable: (d: Date) => d.getDate() === 27 })
    await press(wrapper, 'ArrowRight')
    expect(tabStopOf(wrapper)!.attributes('aria-label')).toBe('Sunday, September 27, 2026, unavailable')
    await tabStopOf(wrapper)!.trigger('click')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  /** The consumer's predicate can be slow, and the page build calls it for each day. */
  it('asks the predicate again only for another page', async () => {
    const isDateUnavailable = vi.fn(() => false)
    const wrapper = mountCalendar({ isDateUnavailable })
    isDateUnavailable.mockClear()

    await press(wrapper, 'ArrowLeft')
    await press(wrapper, 'ArrowUp')
    expect(tabStopOf(wrapper)!.attributes('aria-label')).toContain('September 18')
    expect(isDateUnavailable).not.toHaveBeenCalled()

    await press(wrapper, 'PageDown')
    expect(tabStopOf(wrapper)!.attributes('aria-label')).toContain('October 18')
    expect(isDateUnavailable).toHaveBeenCalled()
  })
})
