/**
 * DOM-focus regressions. The other specs assert `tabindex`, which was correct in every case
 * below while `document.activeElement` was `<body>` — so these assert real focus instead.
 */
import type { CalendarWrapper } from '../../../../tests/utils/mountCalendar'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { mountCalendar, openMonthPanel, openYearPanel, tabStopOf } from '../../../../tests/utils/mountCalendar'

const NOW = new Date(2026, 8, 26, 15, 42)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})

// These tests assert `document.activeElement`, so a component surviving into the next test
// keeps its focus and the next assertion reads the previous test's state.
enableAutoUnmount(afterEach)

afterEach(() => {
  vi.useRealTimers()
  ;(document.activeElement as HTMLElement | null)?.blur?.()
})

const activeLabel = () => document.activeElement?.getAttribute('aria-label') ?? ''
const grid = (wrapper: CalendarWrapper) => wrapper.find('table[role="grid"]')
/** The button of a day. End `name` with a comma: "October 1" is also the start of "October 10". */
const dayNamed = (wrapper: CalendarWrapper, name: string) => wrapper.find(`td button[aria-label*="${name}"]`)

/** Put real focus where the roving tabindex already points, as a real user's Tab would. */
function tabInto(wrapper: CalendarWrapper) {
  (tabStopOf(wrapper)!.element as HTMLElement).focus()
}

async function settle() {
  await nextTick()
  await nextTick()
}

/** Sends keys to the grid of any view, and waits for the focus after each one. */
async function press(wrapper: CalendarWrapper, ...keys: string[]) {
  for (const key of keys) {
    await wrapper.find('[role="grid"]').trigger('keydown', { key })
    await settle()
  }
}

/** Clicks a day in multiple mode, where a pick of an Outside Day does not page the grid. */
async function pickDay(name: string, modelValue: Date[] = []) {
  const wrapper = mountCalendar({
    'mode': 'multiple',
    modelValue,
    'onUpdate:modelValue': (value: Date[]) => wrapper.setProps({ modelValue: value }),
  })
  await dayNamed(wrapper, name).trigger('click')
  await settle()
  return wrapper
}

describe('DOM focus follows the roving tabindex', () => {
  it('does not steal focus on mount', async () => {
    mountCalendar()
    await settle()
    expect(document.activeElement).toBe(document.body)
  })

  it('moves with the arrows inside one month', async () => {
    const wrapper = mountCalendar()
    tabInto(wrapper)
    await press(wrapper, 'ArrowRight')
    expect(activeLabel()).toContain('September 27')
  })

  /** The target cell is not drawn in September's grid, so it mounts only after the request. */
  it('reaches a cell that did not exist when the request was made', async () => {
    const wrapper = mountCalendar({ modelValue: new Date(2026, 8, 15) })
    tabInto(wrapper)
    await press(wrapper, 'PageDown')
    expect(activeLabel()).toContain('October 15')
  })

  /** `v-if` re-creates every cell, so all of them mount after the request. */
  it('returns focus to the grid on Escape out of a panel', async () => {
    const wrapper = mountCalendar()
    await openMonthPanel(wrapper)
    await settle()
    await press(wrapper, 'Escape')
    expect(activeLabel()).toContain('September')
  })

  /** Mouse paging must not drag focus off the button being clicked. */
  it('leaves focus alone when the month is paged with the mouse', async () => {
    const wrapper = mountCalendar()
    tabInto(wrapper)
    await press(wrapper, 'ArrowRight')

    const next = wrapper.find('[aria-label="Next month"]')
    ;(next.element as HTMLElement).focus()
    await next.trigger('click')
    await settle()

    expect(document.activeElement).toBe(next.element)
  })
})

describe('a terminal panel is still just a panel', () => {
  /** A panel can be the first view, and an inline Calendar must not take the focus of the page. */
  it.each(['month', 'quarter', 'year'])('does not steal focus on mount at period=%s', async (period) => {
    mountCalendar({ period })
    await settle()
    expect(document.activeElement).toBe(document.body)
  })

  it('still takes focus when the user drills into it', async () => {
    const wrapper = mountCalendar({ period: 'quarter' })
    await settle()

    await openYearPanel(wrapper)
    await settle()

    expect(activeLabel()).toBe('2026')
  })

  /**
   * The panel's single `tabindex="0"` must not land on a natively disabled button: that
   * button cannot take focus, and the grid-level fallback only fires when *every* cell is
   * disabled, so the panel would be unreachable by keyboard entirely.
   */
  it.each([
    ['quarter', new Date(2026, 6, 1), 'Q3'],
    ['month', new Date(2026, 10, 1), 'Nov'],
  ])('seeds the initial %s tab stop inside the bounds', async (period, minDate, expected) => {
    const wrapper = mountCalendar({ period, minDate })
    await settle()

    const tabbable = wrapper.findAll('[role="gridcell"][tabindex="0"]')
    expect(tabbable).toHaveLength(1)
    expect(tabbable[0]!.attributes('disabled')).toBeUndefined()
    expect(tabbable[0]!.text()).toBe(expected)
  })

  it('goes to a cell in bounds when period changes underneath', async () => {
    const wrapper = mountCalendar({ period: 'date', minDate: new Date(2026, 6, 1) })
    await settle()

    await wrapper.setProps({ period: 'quarter' })
    await settle()

    const tabbable = wrapper.findAll('[role="gridcell"][tabindex="0"]')
    expect(tabbable[0]!.attributes('disabled')).toBeUndefined()
    expect(tabbable[0]!.text()).toBe('Q3')
  })

  /** The parent changed `period`; the user did not ask to enter the grid. */
  it('does not take focus when period changes underneath', async () => {
    const wrapper = mountCalendar()
    await settle()

    await wrapper.setProps({ period: 'month' })
    await settle()

    expect(document.activeElement).toBe(document.body)
  })

  it('leaves focus on a year paging button', async () => {
    const wrapper = mountCalendar({ period: 'year' })
    const next = wrapper.find('[aria-label="Next years"]')
    ;(next.element as HTMLElement).focus()
    await next.trigger('click')
    await settle()

    expect(document.activeElement).toBe(next.element)
  })

  it('moves the roving cell off a month that the new year puts out of bounds', async () => {
    const wrapper = mountCalendar({
      period: 'month',
      modelValue: new Date(2027, 2, 1),
      minDate: new Date(2026, 5, 1),
    })
    tabInto(wrapper)

    await press(wrapper, 'PageUp')

    expect(activeLabel()).toBe('June 2026')
  })

  /** A controlled Visible Date arrives only after the parent writes it back. */
  it('moves the roving cell off an out-of-bounds month with a controlled visibleDate', async () => {
    const wrapper = mountCalendar({
      'period': 'month',
      'visibleDate': new Date(2027, 2, 1),
      'minDate': new Date(2026, 5, 1),
      'onUpdate:visibleDate': (value: Date) => wrapper.setProps({ visibleDate: value }),
    })
    tabInto(wrapper)
    expect(activeLabel()).toBe('January 2027')

    await press(wrapper, 'PageUp')

    expect(tabStopOf(wrapper)!.attributes('aria-label')).toBe('June 2026')
    expect(activeLabel()).toBe('June 2026')
  })

  /** No keyboard and no `pageBy`: the parent alone moves the Visible Date. */
  it('moves the roving cell off an out-of-bounds month when the parent sets visibleDate', async () => {
    const wrapper = mountCalendar({
      period: 'month',
      visibleDate: new Date(2027, 2, 1),
      minDate: new Date(2026, 9, 1),
    })

    await wrapper.setProps({ visibleDate: new Date(2026, 2, 1) })
    await settle()

    expect(tabStopOf(wrapper)!.attributes('aria-label')).toBe('October 2026')
    // The parent made the change, so focus does not move into the grid.
    expect(document.activeElement).toBe(document.body)
  })

  it('continues from a clicked cell, not from the cell the keyboard was on', async () => {
    const wrapper = mountCalendar({ period: 'month' })
    const march = wrapper.findAll('[role="gridcell"]').find(cell => cell.text() === 'Mar')!
    await march.trigger('click')
    await settle()

    await press(wrapper, 'ArrowRight')

    expect(activeLabel()).toBe('April 2026')
  })
})

describe('there is always a way in', () => {
  /** The Calendar shows a value that is out of bounds (ADR-0007), so its month can be dead. */
  const DEAD = { modelValue: new Date(2026, 8, 14), minDate: new Date(2027, 0, 5) }

  it('makes the grid itself the tab stop when the bounds leave no day in the month', async () => {
    const wrapper = mountCalendar(DEAD)
    expect(wrapper.findAll('td button[tabindex="0"]')).toHaveLength(0)
    expect(grid(wrapper).attributes('tabindex')).toBe('0')

    ;(wrapper.vm as any).focus()
    await settle()
    expect(document.activeElement).toBe(grid(wrapper).element)
  })

  it.each(['ArrowRight', 'PageDown', 'Home'])('and %s goes from there into the range', async (key) => {
    const wrapper = mountCalendar(DEAD)
    ;(grid(wrapper).element as HTMLElement).focus()
    await press(wrapper, key)
    expect(activeLabel()).toContain('January 5, 2027')
  })

  /** Bookings from tomorrow. Today is the preferred tab stop, but it is out of bounds. */
  it('starts on the first day in bounds when today is not in bounds', async () => {
    const wrapper = mountCalendar({ minDate: new Date(2026, 8, 27) })
    expect(tabStopOf(wrapper)!.attributes('aria-label')).toContain('September 27')

    ;(wrapper.vm as any).focus()
    await settle()
    expect(activeLabel()).toContain('September 27')
  })

  it.each([
    ['a birth date', { maxDate: new Date(2008, 8, 15) }, 'September 2008'],
    ['a season next year', { minDate: new Date(2027, 5, 10) }, 'June 2027'],
  ])('opens on the nearest month in bounds for %s', async (_name, props, month) => {
    const wrapper = mountCalendar(props)
    expect(grid(wrapper).attributes('aria-label')).toBe(month)
    expect(tabStopOf(wrapper)).toBeDefined()
  })

  /** A form with an empty date gives `new Date('')`. */
  it.each(['minDate', 'maxDate'])('ignores a %s that is not a date', (bound) => {
    const wrapper = mountCalendar({ [bound]: new Date('') })
    expect(wrapper.findAll('td button[disabled]')).toHaveLength(0)
    expect(tabStopOf(wrapper)!.attributes('aria-label')).toContain('September 26')
  })

  it('still skips the whole calendar when disabled', () => {
    const wrapper = mountCalendar({ disabled: true })
    expect(grid(wrapper).attributes('tabindex')).toBeUndefined()
  })

  it('never puts the month panel tab stop on a disabled cell', async () => {
    // Visible month is September; nothing before December is in range.
    const wrapper = mountCalendar({ minDate: new Date(2026, 11, 1) })
    await openMonthPanel(wrapper)
    await settle()

    const tabbable = wrapper.findAll('[role="gridcell"][tabindex="0"]')
    expect(tabbable).toHaveLength(1)
    expect(tabbable[0]!.attributes('disabled')).toBeUndefined()
    expect(tabbable[0]!.text()).toBe('Dec')
  })

  it('never puts the year panel tab stop on a disabled cell', async () => {
    // The 2016–2027 page opens with its first four years before minDate.
    const wrapper = mountCalendar({ minDate: new Date(2026, 0, 1) })
    await openYearPanel(wrapper)
    await settle()

    const tabbable = wrapper.findAll('[role="gridcell"][tabindex="0"]')
    expect(tabbable).toHaveLength(1)
    expect(tabbable[0]!.attributes('disabled')).toBeUndefined()
    expect(tabbable[0]!.text()).toBe('2026')
  })
})

describe('paging reaches a range that is pages away', () => {
  it('goes to the page that holds the range, and shows its years', async () => {
    const wrapper = mountCalendar({
      modelValue: new Date(2026, 8, 1),
      minDate: new Date(2030, 0, 1),
      maxDate: new Date(2035, 11, 31),
    })
    await openYearPanel(wrapper)
    await settle()
    expect(wrapper.findAll('[role="gridcell"]')[0]!.text()).toBe('2016')

    await wrapper.find('[aria-label="Next years"]').trigger('click')
    await settle()

    const cells = wrapper.findAll('[role="gridcell"]')
    expect(cells[0]!.text()).toBe('2028')
    expect(cells.filter(c => c.attributes('disabled') === undefined).map(c => c.text()))
      .toEqual(['2030', '2031', '2032', '2033', '2034', '2035'])
  })

  it('jumps over the empty pages before a distant range', async () => {
    const wrapper = mountCalendar({ modelValue: new Date(2026, 8, 1), minDate: new Date(2060, 0, 1) })
    await openYearPanel(wrapper)
    await settle()
    await wrapper.find('[aria-label="Next years"]').trigger('click')
    await settle()
    expect(tabStopOf(wrapper)!.text()).toBe('2060')
  })

  it('still stops paging past the range', async () => {
    const wrapper = mountCalendar({ maxDate: new Date(2027, 11, 31) })
    await openYearPanel(wrapper)
    await settle()
    // The 2016-2027 page already reaches maxDate.
    const next = wrapper.find('[aria-label="Next years"]')
    expect(next.attributes('aria-disabled')).toBe('true')
    await next.trigger('click')
    expect(wrapper.findAll('[role="gridcell"]')[0]!.text()).toBe('2016')
  })
})

describe('the tab stop is derived', () => {
  /** A user types another day of the same month while the `DatePicker` is open. */
  it('goes to a new model value in the same month', async () => {
    const wrapper = mountCalendar({ modelValue: new Date(2026, 8, 14) })
    await wrapper.setProps({ modelValue: new Date(2026, 8, 20) })
    expect(tabStopOf(wrapper)!.attributes('aria-label')).toContain('September 20')
  })

  it('leaves a day that a new bound disables', async () => {
    const wrapper = mountCalendar()
    await wrapper.setProps({ maxDate: new Date(2026, 8, 10) })
    expect(tabStopOf(wrapper)!.attributes('aria-label')).toContain('September 1,')
  })

  /** `:model-value="toDate(form.date)"` gives another object for each render of the parent. */
  it('stays on the page and the day of the last key when the parent gives the same day again', async () => {
    const wrapper = mountCalendar({ modelValue: new Date(2026, 8, 14) })
    await press(wrapper, 'PageDown')
    await wrapper.setProps({ modelValue: new Date(2026, 8, 14, 9) })
    expect(tabStopOf(wrapper)!.attributes('aria-label')).toContain('October 14')
  })

  it('stays on a day that the user added in multiple mode', async () => {
    const wrapper = await pickDay('September 20', [new Date(2026, 8, 5)])
    expect(tabStopOf(wrapper)!.attributes('aria-label')).toContain('September 20')
  })
})

/** In multiple mode the grid stays, so the picked day is still an Outside Day after the pick. */
describe('the tab stop on an Outside Day', () => {
  it('is the picked day, and the arrows continue from it', async () => {
    const wrapper = await pickDay('October 1,')
    expect(grid(wrapper).attributes('aria-label')).toBe('September 2026')
    expect(tabStopOf(wrapper)!.attributes('aria-label')).toContain('October 1,')

    await press(wrapper, 'ArrowRight')
    expect(activeLabel()).toContain('October 2,')
    expect(grid(wrapper).attributes('aria-label')).toBe('October 2026')
  })

  /** The sixth row, which holds October 8, is gone without `fixedWeeks`. */
  it('goes back into the month when the grid no longer draws that day', async () => {
    const wrapper = await pickDay('October 8,')
    expect(tabStopOf(wrapper)!.attributes('aria-label')).toContain('October 8,')
    await wrapper.setProps({ fixedWeeks: false })
    expect(tabStopOf(wrapper)!.attributes('aria-label')).toContain('September 26,')
  })

  /** August draws September 1, but a page that the user opens starts on a day of its own. */
  it('does not go to an Outside Day of a page that the user opens', async () => {
    const wrapper = mountCalendar({ modelValue: new Date(2026, 8, 1) })
    await tabStopOf(wrapper)!.trigger('click')
    await wrapper.find('[aria-label="Previous month"]').trigger('click')
    expect(tabStopOf(wrapper)!.attributes('aria-label')).toContain('August 1,')
  })
})

describe('focus stays in the grid when its cell goes away', () => {
  it('goes to the new view when the parent changes period', async () => {
    const wrapper = mountCalendar()
    tabInto(wrapper)
    await wrapper.setProps({ period: 'month' })
    await settle()
    expect(activeLabel()).toBe('September 2026')
  })

  it('leaves a cell that a new bound disables', async () => {
    const wrapper = mountCalendar()
    tabInto(wrapper)
    await wrapper.setProps({ maxDate: new Date(2026, 8, 10) })
    await settle()
    expect(activeLabel()).toContain('September 1,')
  })

  it('goes to the same day when a new week start replaces the rows', async () => {
    const wrapper = mountCalendar()
    tabInto(wrapper)
    await wrapper.setProps({ weekStartsOn: 1 })
    await settle()
    expect(activeLabel()).toContain('September 26,')
  })

  /** The sixth row, which holds October 8, is gone without `fixedWeeks`. */
  it('goes back into the month when the row of its day goes away', async () => {
    const wrapper = await pickDay('October 8,')
    expect(activeLabel()).toContain('October 8,')
    await wrapper.setProps({ fixedWeeks: false })
    await settle()
    expect(activeLabel()).toContain('September 26,')
  })
})

/** The parent stores the Visible Date in the route, for example, so it comes back after a while. */
describe('a page that the parent has not shown yet', () => {
  /** The 14th is selected, and the keyboard goes to the 21st. */
  async function mountOn21() {
    const wrapper = mountCalendar({ modelValue: new Date(2026, 8, 14), visibleDate: new Date(2026, 8, 1) })
    tabInto(wrapper)
    await press(wrapper, 'ArrowDown')
    return wrapper
  }
  async function showAskedPage(wrapper: CalendarWrapper) {
    await wrapper.setProps({ visibleDate: wrapper.emitted('update:visibleDate')!.at(-1)![0] })
    await settle()
  }

  it('leaves the focus on its day, and does not move it to the selected day', async () => {
    const wrapper = await mountOn21()
    await press(wrapper, 'PageDown')
    expect(activeLabel()).toContain('September 21')
    expect(tabStopOf(wrapper)!.element).toBe(document.activeElement)
  })

  it('counts the next key from the day that the key before it asked for', async () => {
    const wrapper = await mountOn21()
    await press(wrapper, 'PageDown', 'PageDown')
    await showAskedPage(wrapper)
    expect(activeLabel()).toContain('November 21')
  })

  /** October also draws September 30, so the old cell stays and keeps the focus. */
  it('takes the focus to the asked day when the page still draws the old day', async () => {
    const wrapper = mountCalendar({ modelValue: new Date(2026, 8, 30), visibleDate: new Date(2026, 8, 1) })
    tabInto(wrapper)
    await press(wrapper, 'PageDown')
    await showAskedPage(wrapper)
    expect(activeLabel()).toContain('October 30')
  })

  it('counts the next key from an Outside Day that the user picked', async () => {
    const wrapper = await mountOn21()
    await dayNamed(wrapper, 'October 6,').trigger('click')
    await press(wrapper, 'ArrowRight')
    expect(activeLabel()).toContain('October 7')
  })

  it('is forgotten when the user clicks a day', async () => {
    const wrapper = await mountOn21()
    await press(wrapper, 'PageDown')
    await dayNamed(wrapper, 'September 8,').trigger('click')
    await press(wrapper, 'ArrowRight')
    expect(activeLabel()).toContain('September 9')
  })
})

/** An inline `isDateUnavailable` is another function for each render, so a pick builds the rows again. */
it('leaves the focus in a field that the consumer goes to after a pick', async () => {
  const field = document.body.appendChild(document.createElement('input'))
  const wrapper = mountCalendar({
    'isDateUnavailable': () => false,
    'onUpdate:modelValue': (value: Date) => wrapper.setProps({ modelValue: value, isDateUnavailable: () => false }),
    'onSelect': async () => {
      await nextTick()
      field.focus()
    },
  })
  await tabStopOf(wrapper)!.trigger('click')
  await flushPromises()
  expect(document.activeElement).toBe(field)
  field.remove()
})

describe('escape', () => {
  it('steps back from the header of a panel, not only from its cells', async () => {
    const wrapper = mountCalendar()
    await openMonthPanel(wrapper)
    await settle()
    const next = wrapper.find('[aria-label="Next year"]')
    ;(next.element as HTMLElement).focus()

    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    const outer = vi.fn()
    document.body.addEventListener('keydown', outer, { once: true })
    next.element.dispatchEvent(event)
    await settle()
    document.body.removeEventListener('keydown', outer)

    expect(outer).not.toHaveBeenCalled()
    expect(activeLabel()).toContain('September 26')
  })
})

describe('a panel with nothing selectable is still escapable', () => {
  it('makes the year panel itself the tab stop, and Escape still works there', async () => {
    const wrapper = mountCalendar({ modelValue: new Date(2026, 8, 1), minDate: new Date(2060, 0, 1) })
    await openYearPanel(wrapper)
    await settle()

    const panel = wrapper.find('[role="grid"]')
    expect(wrapper.findAll('[role="gridcell"]:not([disabled])')).toHaveLength(0)
    expect(document.activeElement).toBe(panel.element)

    await press(wrapper, 'Escape')
    expect(wrapper.find('table[role="grid"]').exists()).toBe(true)
  })

  it('does not add a tab stop when the panel has usable cells', async () => {
    const wrapper = mountCalendar()
    await openMonthPanel(wrapper)
    await settle()
    expect(wrapper.find('[role="grid"]').attributes('tabindex')).toBeUndefined()
  })
})

describe('the month panel header tracks the Visible Date', () => {
  it('updates when its own paging buttons are used', async () => {
    const wrapper = mountCalendar()
    await openMonthPanel(wrapper)
    await settle()
    expect(wrapper.find('[aria-label$="Choose year"]').text()).toBe('2026')

    await wrapper.find('[aria-label="Next year"]').trigger('click')
    await settle()

    expect(wrapper.emitted('update:visibleDate')!.at(-1)![0]).toEqual(new Date(2027, 8, 1))
    expect(wrapper.find('[aria-label$="Choose year"]').text()).toBe('2027')
  })

  it('reflects a year paged in the day view before the panel was opened', async () => {
    const wrapper = mountCalendar()
    await wrapper.find('[aria-label="Next year"]').trigger('click')
    await settle()
    await openMonthPanel(wrapper)
    await settle()

    expect(wrapper.find('[aria-label$="Choose year"]').text()).toBe('2027')
  })
})

describe('every dimension derives from --calendar-cell', () => {
  const classesOf = (wrapper: CalendarWrapper, selector: string) =>
    wrapper.find(selector).attributes('class')!.split(/\s+/)

  /**
   * A hardcoded size overflows its own column the moment the token is narrowed to fit a
   * container, which is exactly what the token is documented for. Fitting the schedule
   * sidebar turned up three of these at once.
   */
  it('sizes the day button from the token, not a utility', () => {
    const classes = classesOf(mountCalendar(), '.calendar-cell')
    expect(classes.filter(c => c.startsWith('size-') || c.startsWith('m-'))).toEqual([])
    expect(classes.filter(c => c.startsWith('text-'))).toEqual([])
  })

  it('sizes the header nav buttons from the token too', () => {
    const classes = classesOf(mountCalendar(), '.calendar-nav')
    expect(classes.filter(c => c.startsWith('size-'))).toEqual([])
  })

  /** Type lives on the root as a token, so a scoped rule cannot outrank a consumer class. */
  it('does not pin a font size on the root with a utility', () => {
    const classes = classesOf(mountCalendar(), '.calendar')
    expect(classes.filter(c => /^text-(?:xs|sm|base|lg)$/.test(c))).toEqual([])
  })

  it('keeps the pinned box a function of the token', () => {
    const wrapper = mountCalendar()
    expect((wrapper.find('.calendar-body').element as HTMLElement).style.minHeight)
      .toBe('calc(6 * var(--calendar-cell) + 1.25rem)')
  })
})

describe('the #weekday slot stays presentational', () => {
  it('announces the long name once, not the override as well', () => {
    // A bare text node — the shape README documents, and the one that defeats `Slot`.
    const wrapper = mountCalendar({}, { slots: { weekday: '{{ params.short }}' } })

    const header = wrapper.findAll('thead th')[0]!
    expect(header.text()).toContain('Sun')
    const hidden = header.find('[aria-hidden="true"]')
    expect(hidden.exists()).toBe(true)
    expect(hidden.text()).toBe('Sun')
    // The long name is the only thing left for a screen reader to read.
    expect(header.find('.sr-only').text()).toBe('Sunday')
  })

  it('hides the default narrow name too', () => {
    const wrapper = mountCalendar()
    const header = wrapper.findAll('thead th')[0]!
    expect(header.find('[aria-hidden="true"]').text()).toBe('S')
    expect(header.find('.sr-only').text()).toBe('Sunday')
  })
})
