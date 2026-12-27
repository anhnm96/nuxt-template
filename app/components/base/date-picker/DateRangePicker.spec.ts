/**
 * The seams of `DateRangePicker`: which date a pick or a typed text changes, and what the two fields show
 * while a range has only a start. The Calendar has specs of its own for the range itself.
 */
import type { VueWrapper } from '@vue/test-utils'
import type { DateRange } from './DateRangePicker.vue'
import { DOMWrapper, enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { realClickOutside } from '../../../../tests/utils/clickOutside'
import { activeLabel } from '../../../../tests/utils/mountCalendar'
import { mountGlobal } from '../../../../tests/utils/mountGlobal'
import { addPopoverHost, removePopoverHosts } from '../../../../tests/utils/popoverHost'
import { endOfPeriod } from '../calendar/utils'
import DateRangePicker from './DateRangePicker.vue'

const NOW = new Date(2026, 8, 15, 15, 42)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})

enableAutoUnmount(afterEach)

afterEach(() => {
  vi.useRealTimers()
  removePopoverHosts()
  ;(document.activeElement as HTMLElement | null)?.blur?.()
})

/** A day of September 2026. */
const sep = (day: number) => new Date(2026, 8, day)

const endOfDay = (date?: Date) => date && endOfPeriod(date, 'date')

/** Mounts the picker with a parent that writes back what it gives, and rounds the end to its last instant. */
function mountPicker(props: Record<string, any> = {}) {
  addPopoverHost()
  const wrapper: VueWrapper<any> = mount(DateRangePicker as any, {
    props: {
      'modelValue': { start: sep(9), end: endOfDay(sep(12)) },
      'onUpdate:modelValue': ({ start, end }: DateRange) => wrapper.setProps({ modelValue: { start, end: endOfDay(end) } }),
      ...props,
    },
    global: mountGlobal(),
    attachTo: document.body,
  })
  return wrapper
}

/** Each range that the parent got. */
const changes = (wrapper: VueWrapper) => (wrapper.emitted('update:modelValue') ?? []).map(([range]) => range as DateRange)

const START = 0
const END = 1
const field = (wrapper: VueWrapper, index: number) => wrapper.findAll<HTMLInputElement>('input')[index]!
const texts = (wrapper: VueWrapper) => wrapper.findAll<HTMLInputElement>('input').map(input => input.element.value)
/** The index of the field that the next pick sets, or -1. */
const aim = (wrapper: VueWrapper) => wrapper.findAll('input').findIndex(input => input.attributes('data-active'))
const isOpen = (wrapper: VueWrapper) => field(wrapper, START).attributes('aria-expanded') === 'true'
const drawn = () => [...document.querySelectorAll('.calendar [data-range]')].map(cell => cell.textContent!.trim()).join(' ')
/** The month that the Calendar shows. */
const month = () => document.querySelector('.calendar [role="grid"]')!.getAttribute('aria-label')

/** A user who clicks in a field also gives it the focus. */
async function click(wrapper: VueWrapper, index: number) {
  field(wrapper, index).element.focus()
  await field(wrapper, index).trigger('click')
  await flushPromises()
}

async function pick(...days: number[]) {
  for (const day of days) {
    document.querySelector<HTMLElement>(`td button[aria-label*="September ${day},"]`)!.click()
    await flushPromises()
  }
}

async function type(wrapper: VueWrapper, index: number, text: string) {
  field(wrapper, index).element.value = text
  await field(wrapper, index).trigger('input')
  await flushPromises()
}

async function press(target: Element, key: string) {
  // Not `dispatchEvent`: Vue calls only the first handler of an event while the clock stands still.
  await new DOMWrapper(target).trigger('keydown', { key })
  await flushPromises()
}

describe('picking from the start field', () => {
  it('changes the start at once, and asks for the end', async () => {
    const wrapper = mountPicker()
    await click(wrapper, START)
    expect(aim(wrapper)).toBe(START)
    expect(drawn()).toBe('9 10 11 12')

    await pick(10)
    expect(changes(wrapper)).toEqual([{ start: sep(10), end: endOfDay(sep(12)) }])
    expect(texts(wrapper)).toEqual(['2026.09.10', '2026.09.12'])
    expect(aim(wrapper)).toBe(END)
    expect(drawn()).toBe('10 11 12')

    await pick(25)
    expect(changes(wrapper)[1]).toEqual({ start: sep(10), end: sep(25) })
    expect(isOpen(wrapper)).toBe(false)
  })

  it('changes nothing for the same start, and asks for the end', async () => {
    const wrapper = mountPicker()
    await click(wrapper, START)
    await pick(9)
    expect(changes(wrapper)).toEqual([])
    expect(aim(wrapper)).toBe(END)
    expect(drawn()).toBe('9 10 11 12')
  })

  it('keeps an end on the same day, also when its time is earlier', async () => {
    const wrapper = mountPicker({ modelValue: { start: new Date(2026, 8, 9, 15, 42), end: sep(9) } })
    await click(wrapper, START)
    await pick(9)
    expect(texts(wrapper)).toEqual(['2026.09.09', '2026.09.09'])
  })

  it('stays on the picked day, also when the end is in another month', async () => {
    const wrapper = mountPicker({ modelValue: { start: sep(9), end: new Date(2027, 2, 4) } })
    await click(wrapper, START)
    await pick(10)
    expect(month()).toBe('September 2026')
    expect(activeLabel()).toBe('Thursday, September 10, 2026, selected, start of the range')
  })

  it('shows the old end when the user then goes to the end field', async () => {
    const wrapper = mountPicker({ modelValue: { start: sep(9), end: new Date(2027, 2, 4) } })
    await click(wrapper, START)
    await pick(10)
    await click(wrapper, END)
    expect(month()).toBe('March 2027')
    await press(field(wrapper, END).element, 'ArrowDown')
    expect(activeLabel()).toBe('Thursday, March 4, 2027, end of the range')
  })

  it('completes a range that has only an end', async () => {
    const wrapper = mountPicker({ modelValue: { end: sep(12) } })
    await click(wrapper, START)
    await pick(9)
    expect(changes(wrapper)).toEqual([{ start: sep(9), end: sep(12) }])
  })

  it('waits for an end after a start that is later than the old one', async () => {
    const wrapper = mountPicker()
    await click(wrapper, START)
    await pick(20)
    expect(changes(wrapper)).toEqual([])
    expect(aim(wrapper)).toBe(END)
    expect(texts(wrapper)).toEqual(['2026.09.20', 'YYYY.MM.DD'])

    await pick(25)
    expect(changes(wrapper)).toEqual([{ start: sep(20), end: sep(25) }])
    expect(texts(wrapper)).toEqual(['2026.09.20', '2026.09.25'])
    expect(isOpen(wrapper)).toBe(false)
  })

  it('shows the old end again when the next pick is a start before it', async () => {
    const wrapper = mountPicker()
    await click(wrapper, START)
    await pick(20, 10)
    expect(changes(wrapper)).toEqual([{ start: sep(10), end: endOfDay(sep(12)) }])
    expect(texts(wrapper)).toEqual(['2026.09.10', '2026.09.12'])
    expect(aim(wrapper)).toBe(END)
  })

  it('gives the old dates back when the popover closes before there is an end', async () => {
    const wrapper = mountPicker()
    await click(wrapper, START)
    await pick(20)
    await press(field(wrapper, START).element, 'Escape')
    expect(isOpen(wrapper)).toBe(false)
    expect(texts(wrapper)).toEqual(['2026.09.09', '2026.09.12'])
    expect(changes(wrapper)).toEqual([])
  })

  it('asks for the start again when Escape drops a start with no end', async () => {
    const wrapper = mountPicker()
    await click(wrapper, START)
    await pick(20)
    await press(document.activeElement!, 'Escape')
    expect(texts(wrapper)).toEqual(['2026.09.09', '2026.09.12'])
    expect(aim(wrapper)).toBe(START)
    await press(document.activeElement!, 'Escape')
    expect(isOpen(wrapper)).toBe(false)
  })

  it('drops a start with no end also when the typed one is that day', async () => {
    const wrapper = mountPicker({ modelValue: { start: sep(20), end: sep(12) } })
    await click(wrapper, START)
    await pick(20)
    expect(texts(wrapper)).toEqual(['2026.09.20', 'YYYY.MM.DD'])
    await press(document.activeElement!, 'Escape')
    expect(texts(wrapper)).toEqual(['2026.09.20', '2026.09.12'])
    expect(isOpen(wrapper)).toBe(true)
  })

  it('closes also when the range is the same', async () => {
    const wrapper = mountPicker()
    await click(wrapper, START)
    await pick(9, 12)
    expect(changes(wrapper)).toEqual([])
    expect(isOpen(wrapper)).toBe(false)
  })
})

describe('picking from the end field', () => {
  it('keeps the start, and needs one pick', async () => {
    const wrapper = mountPicker()
    await click(wrapper, END)
    expect(aim(wrapper)).toBe(END)
    expect(texts(wrapper)).toEqual(['2026.09.09', '2026.09.12'])

    await pick(18)
    expect(changes(wrapper)).toEqual([{ start: sep(9), end: sep(18) }])
    expect(isOpen(wrapper)).toBe(false)
  })

  it('opens on the end, which stays marked', async () => {
    const wrapper = mountPicker({ modelValue: { start: new Date(2026, 2, 1), end: endOfDay(sep(12)) } })
    field(wrapper, END).element.focus()
    await press(field(wrapper, END).element, 'ArrowDown')
    expect(month()).toBe('September 2026')
    expect(activeLabel()).toBe('Saturday, September 12, 2026, end of the range')
    expect(drawn()).toMatch(/ 12$/)
  })

  it('closes with one Escape', async () => {
    const wrapper = mountPicker()
    field(wrapper, END).element.focus()
    await press(field(wrapper, END).element, 'ArrowDown')
    await press(document.activeElement!, 'Escape')
    expect(isOpen(wrapper)).toBe(false)
  })

  it('takes an earlier day as a new start, and asks for the end again', async () => {
    const wrapper = mountPicker()
    await click(wrapper, END)
    await pick(5)
    expect(changes(wrapper)).toEqual([{ start: sep(5), end: endOfDay(sep(12)) }])
    expect(texts(wrapper)).toEqual(['2026.09.05', '2026.09.12'])
    expect(aim(wrapper)).toBe(END)
    expect(drawn()).toBe('5 6 7 8 9 10 11 12')
    await press(document.activeElement!, 'Escape')
    expect(isOpen(wrapper)).toBe(false)
    expect(texts(wrapper)).toEqual(['2026.09.05', '2026.09.12'])
  })

  it('returns the focus to this field, also when the start field opened the popover', async () => {
    const wrapper = mountPicker()
    await click(wrapper, START)
    await click(wrapper, END)
    document.querySelector<HTMLElement>('td button[aria-label*="September 18,"]')!.focus()
    await pick(18)
    await sleep()
    expect(document.activeElement).toBe(field(wrapper, END).element)
  })

  it('asks for the start first when there is none', async () => {
    const wrapper = mountPicker({ modelValue: undefined })
    await click(wrapper, END)
    expect(aim(wrapper)).toBe(START)
    await pick(9, 12)
    expect(changes(wrapper)).toEqual([{ start: sep(9), end: sep(12) }])
  })

  it('keeps a start that the user has just picked', async () => {
    const wrapper = mountPicker()
    await click(wrapper, START)
    await pick(20)
    await click(wrapper, END)
    expect(texts(wrapper)).toEqual(['2026.09.20', 'YYYY.MM.DD'])
    await pick(25)
    expect(changes(wrapper)).toEqual([{ start: sep(20), end: sep(25) }])
  })
})

describe('going to the other field', () => {
  async function nextMonth() {
    document.querySelector<HTMLElement>('.calendar [aria-label="Next month"]')!.click()
    await flushPromises()
  }

  it('shows the date of that field, and gives it the tab stop', async () => {
    const wrapper = mountPicker({ modelValue: { start: sep(9), end: new Date(2027, 2, 4) } })
    await click(wrapper, END)
    expect(month()).toBe('March 2027')
    await click(wrapper, START)
    expect(month()).toBe('September 2026')
    await press(field(wrapper, START).element, 'ArrowDown')
    expect(activeLabel()).toBe('Wednesday, September 9, 2026, selected, start of the range')
  })

  it.each([
    ['start', START, ['2026.09.09', '2026.09.12'], 'September 2026'],
    ['end', END, ['2026.10.20', 'YYYY.MM.DD'], 'October 2026'],
  ])('shows what the %s field has after a new start with no end', async (_name, index, shown, shownMonth) => {
    const wrapper = mountPicker()
    await click(wrapper, START)
    await nextMonth()
    document.querySelector<HTMLElement>('td button[aria-label*="October 20,"]')!.click()
    await flushPromises()
    await click(wrapper, index)
    expect(texts(wrapper)).toEqual(shown)
    expect(month()).toBe(shownMonth)
  })

  it.each([START, END])('leaves the month that the user went to, when it is the same field (%i)', async (index) => {
    const wrapper = mountPicker()
    await click(wrapper, index)
    await nextMonth()
    field(wrapper, index).element.blur()
    await click(wrapper, index)
    expect(month()).toBe('October 2026')
  })

  it('leaves the month when that field is empty', async () => {
    const wrapper = mountPicker({ modelValue: { end: sep(12) } })
    await click(wrapper, END)
    await nextMonth()
    await click(wrapper, START)
    expect(month()).toBe('October 2026')
  })
})

/** So that a parent can tell which date is new, and the other one keeps its time. */
describe('a date that stays in its period', () => {
  it.each([
    ['start', END, [18]],
    ['end', START, [10, 12]],
  ] as const)('keeps the object of the %s', async (name, index, days) => {
    const modelValue = { start: new Date(2026, 8, 9, 15, 42), end: new Date(2026, 8, 12, 18) }
    const wrapper = mountPicker({ modelValue })
    await click(wrapper, index)
    await pick(...days)
    expect(changes(wrapper)).toHaveLength(1)
    expect(changes(wrapper)[0]![name]).toBe(modelValue[name])
  })
})

describe('typing', () => {
  it('changes one date, also while the popover is open', async () => {
    const wrapper = mountPicker()
    await click(wrapper, START)
    await type(wrapper, START, '2026.09.03')
    expect(changes(wrapper)).toEqual([{ start: sep(3), end: endOfDay(sep(12)) }])
    expect(drawn()).toBe('3 4 5 6 7 8 9 10 11 12')

    await type(wrapper, END, '2026.09.05')
    expect(changes(wrapper)[1]).toEqual({ start: sep(3), end: sep(5) })
  })

  it('keeps the object of the other date', async () => {
    const [start, end] = [sep(9), sep(12)]
    const wrapper = mountPicker({ 'modelValue': { start, end }, 'onUpdate:modelValue': undefined })
    await type(wrapper, START, '2026.09.03')
    expect(changes(wrapper)[0]!.end).toBe(end)
    await type(wrapper, END, '2026.09.14')
    expect(changes(wrapper)[1]!.start).toBe(start)
  })

  it('can remove a date', async () => {
    const wrapper = mountPicker()
    await type(wrapper, END, '')
    expect(changes(wrapper)).toEqual([{ start: sep(9), end: undefined }])
  })

  /** For the Calendar, a typed date is a change from outside, which drops its start. */
  it('leaves the next pick on the end field', async () => {
    const wrapper = mountPicker()
    await click(wrapper, END)
    await type(wrapper, END, '2026.09.14')
    expect(aim(wrapper)).toBe(END)
    await pick(18)
    expect(changes(wrapper).at(-1)).toEqual({ start: sep(9), end: sep(18) })
  })

  it('completes a start from the Calendar', async () => {
    const wrapper = mountPicker()
    await click(wrapper, START)
    await pick(20)
    await click(wrapper, END)
    await type(wrapper, END, '2026.09.25')
    expect(changes(wrapper)).toEqual([{ start: sep(20), end: sep(25) }])
    expect(texts(wrapper)).toEqual(['2026.09.20', '2026.09.25'])
    expect(aim(wrapper)).toBe(END)
  })
})

describe('a start with no end', () => {
  it('is not in the model, so nothing changes when the user removes it', async () => {
    const wrapper = mountPicker({ modelValue: {} })
    await click(wrapper, START)
    await pick(20)
    await type(wrapper, START, '')
    expect(changes(wrapper)).toEqual([])
  })

  it('shows in the Calendar while the user types it', async () => {
    const wrapper = mountPicker({ modelValue: {} })
    await click(wrapper, START)
    await type(wrapper, START, '2026.11.05')
    expect(month()).toBe('November 2026')
    expect(drawn()).toBe('5')
  })

  it('can become a range of one day', async () => {
    const wrapper = mountPicker({ modelValue: { start: sep(9) } })
    await click(wrapper, END)
    await pick(9)
    expect(changes(wrapper)).toEqual([{ start: sep(9), end: sep(9) }])
    expect(isOpen(wrapper)).toBe(false)
  })

  it('can change to another start', async () => {
    const wrapper = mountPicker({ modelValue: { start: sep(9) } })
    await click(wrapper, START)
    expect(drawn()).toBe('9')
    await pick(20, 25)
    expect(changes(wrapper)).toEqual([{ start: sep(20), end: sep(25) }])
  })
})

describe('the keyboard', () => {
  it('changes the date to pick when the focus goes to the other field', async () => {
    const wrapper = mountPicker()
    await click(wrapper, START)
    field(wrapper, END).element.focus()
    await flushPromises()
    expect(aim(wrapper)).toBe(END)
    field(wrapper, START).element.focus()
    await flushPromises()
    expect(aim(wrapper)).toBe(START)
  })

  it('does not open when a field only gets the focus', async () => {
    const wrapper = mountPicker()
    field(wrapper, END).element.focus()
    await flushPromises()
    expect(isOpen(wrapper)).toBe(false)
  })
})

describe('a fixed end', () => {
  const NO_END = new Date(9999, 11, 31)

  it('lets the user pick only the start', async () => {
    const wrapper = mountPicker({ modelValue: { start: sep(9), end: NO_END }, endFixed: true })
    expect(field(wrapper, END).element.disabled).toBe(true)
    expect(texts(wrapper)[END]).toBe('9999.12.31')

    await click(wrapper, START)
    await pick(20)
    expect(changes(wrapper)).toEqual([{ start: sep(20), end: NO_END }])
    expect(isOpen(wrapper)).toBe(false)
  })

  it.each([
    ['another start', 9],
    ['no start', undefined],
  ])('completes a start that waits for its end, when the model has %s', async (_name, day) => {
    // The parent makes its dates again for each change.
    const start = () => day && sep(day)
    const wrapper = mountPicker({ modelValue: { start: start(), end: sep(12) } })
    await click(wrapper, START)
    await pick(20)
    await wrapper.setProps({ endFixed: true, modelValue: { start: start(), end: NO_END } })
    await flushPromises()
    expect(changes(wrapper)).toEqual([{ start: sep(20), end: NO_END }])
    expect(texts(wrapper)).toEqual(['2026.09.20', '9999.12.31'])
    expect(isOpen(wrapper)).toBe(false)
  })

  /** For example a saved range that arrives while the user picks. */
  it('leaves a range that the parent gives with it', async () => {
    const wrapper = mountPicker()
    await click(wrapper, START)
    await pick(20)
    await wrapper.setProps({ endFixed: true, modelValue: { start: sep(1), end: NO_END } })
    await flushPromises()
    expect(changes(wrapper)).toEqual([])
    expect(texts(wrapper)).toEqual(['2026.09.01', '9999.12.31'])
    expect(isOpen(wrapper)).toBe(false)
  })
})

/** A control such as "no end date". A page can use any element, and not only one that stops its click. */
it('keeps a new start while the user clicks a control in the slot', async () => {
  addPopoverHost()
  const wrapper: VueWrapper<any> = mount(DateRangePicker as any, {
    props: { modelValue: { start: sep(9), end: sep(12) } },
    slots: { default: ({ start }: DateRange) => h('button', { id: 'no-end' }, String(start?.getDate())) },
    global: mountGlobal({ clickOutside: realClickOutside() }),
    attachTo: document.body,
  })
  await click(wrapper, START)
  await new Promise(resolve => requestAnimationFrame(resolve))
  await pick(20)
  const control = wrapper.find<HTMLElement>('#no-end')
  expect(control.text()).toBe('20')
  control.element.click()
  await flushPromises()
  expect(isOpen(wrapper)).toBe(true)
  expect(texts(wrapper)[START]).toBe('2026.09.20')
})

it('selects whole periods', async () => {
  const wrapper = mountPicker({ period: 'quarter', modelValue: { start: new Date(2026, 0, 1), end: new Date(2026, 2, 31) } })
  expect(texts(wrapper)).toEqual(['2026.Q1', '2026.Q1'])
  await click(wrapper, START)
  const quarters = document.querySelectorAll<HTMLElement>('.calendar-cell')
  quarters[1]!.click()
  await flushPromises()
  quarters[3]!.click()
  await flushPromises()
  expect(changes(wrapper)).toEqual([{ start: new Date(2026, 3, 1), end: new Date(2026, 9, 1) }])
})

it('keeps the range itself when the parent has no model', async () => {
  addPopoverHost()
  const wrapper = mount(DateRangePicker as any, { global: mountGlobal(), attachTo: document.body })
  await click(wrapper, START)
  await pick(9, 12)
  expect(texts(wrapper)).toEqual(['2026.09.09', '2026.09.12'])
})

it('keeps both corrections when the mask cannot show either date', async () => {
  const ancient = (month: number) => new Date(new Date(2026, month, 1).setFullYear(500))
  const range = ref<DateRange>({ start: ancient(0), end: ancient(5) })
  // Both fields write while the picker mounts, before the parent can render.
  const Page = defineComponent(() => () => h(DateRangePicker, {
    'modelValue': range.value,
    'onUpdate:modelValue': value => range.value = value,
  }))
  const wrapper = mount(Page, { global: mountGlobal() })
  await flushPromises()
  expect(texts(wrapper)).toEqual(['1900.01.01', '1900.06.01'])
  expect(range.value).toEqual({ start: new Date(1900, 0, 1), end: new Date(1900, 5, 1) })
})

it('names the two fields as one group', () => {
  const wrapper = mountPicker({ 'aria-label': 'Stay', 'class': 'mt-4' })
  const group = wrapper.find('[role="group"]')
  expect(group.attributes('aria-label')).toBe('Stay')
  expect(group.classes()).toContain('mt-4')
  expect(group.findAll('input')).toHaveLength(2)
  expect(wrapper.element.outerHTML.match(/Stay|mt-4/g)).toHaveLength(2)
})

it('shows an error on both fields', async () => {
  const wrapper = mountPicker({ invalid: true })
  const errors = () => wrapper.findAll('input').map(input => [input.classes('invalid'), input.attributes('aria-invalid')])
  expect(errors()).toEqual([[true, 'true'], [true, 'true']])
  await wrapper.setProps({ invalid: false })
  expect(errors()).toEqual([[false, undefined], [false, undefined]])
})

it('names both fields, and does not open while it is disabled', async () => {
  const wrapper = mountPicker({ disabled: true })
  expect(wrapper.findAll('input').map(input => input.attributes('aria-label'))).toEqual(['Start date', 'End date'])
  wrapper.findAllComponents({ name: 'DateInput' })[END]!.vm.$emit('open')
  await flushPromises()
  expect(isOpen(wrapper)).toBe(false)
})
