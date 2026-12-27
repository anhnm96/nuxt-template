/**
 * What a page gets from `DateRangeFilter`: the two dates, rounded to the period, and one `update`.
 * `DateRangePicker.spec.ts` covers the two fields and the Calendar that they share.
 */
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { mountGlobal } from '../../tests/utils/mountGlobal'
import { addPopoverHost, removePopoverHosts } from '../../tests/utils/popoverHost'
import DateRangeFilter from './DateRangeFilter.vue'

const NOW = new Date(2026, 8, 15, 15, 42)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})

enableAutoUnmount(afterEach)

afterEach(() => {
  vi.useRealTimers()
  removePopoverHosts()
})

const startOf = (year: number, month: number, day: number) => new Date(year, month - 1, day)
const endOf = (year: number, month: number, day: number) => new Date(year, month - 1, day, 23, 59, 59, 999)

type Wrapper = ReturnType<typeof mount>

/** Mounts the filter with a parent that writes both dates back. */
function mountFilter(props: Record<string, any> = {}): Wrapper {
  addPopoverHost()
  const wrapper: Wrapper = mount(DateRangeFilter as any, {
    props: {
      'startDate': startOf(2026, 9, 9),
      'endDate': endOf(2026, 9, 15),
      'onUpdate:startDate': (startDate?: Date) => wrapper.setProps({ startDate }),
      'onUpdate:endDate': (endDate?: Date) => wrapper.setProps({ endDate }),
      ...props,
    },
    global: mountGlobal(),
    attachTo: document.body,
  })
  return wrapper
}

const fields = (wrapper: Wrapper) => wrapper.findAll<HTMLInputElement>('input[aria-haspopup="grid"]')
const texts = (wrapper: Wrapper) => fields(wrapper).map(field => field.element.value)
const last = (wrapper: Wrapper, event: string) => wrapper.emitted(event)?.at(-1)?.[0]

async function type(wrapper: Wrapper, index: number, text: string) {
  const field = fields(wrapper)[index]!
  field.element.value = text
  await field.trigger('input')
  await flushPromises()
}

async function clickButton(wrapper: Wrapper, text: string) {
  await wrapper.findAll('button').find(button => button.text() === text)!.trigger('click')
  await flushPromises()
}

async function choosePeriod(wrapper: Wrapper, period: string) {
  wrapper.findComponent({ name: 'Select' }).vm.$emit('update:modelValue', period)
  await flushPromises()
}

describe('typing', () => {
  it('changes one date, and rounds it to the start or the end of the day', async () => {
    const wrapper = mountFilter()
    expect(texts(wrapper)).toEqual(['2026.09.09', '2026.09.15'])
    expect((wrapper.vm as any).validate()).toBe(true)

    await type(wrapper, 0, '2026.09.02')
    expect(wrapper.emitted('update:startDate')).toEqual([[startOf(2026, 9, 2)]])
    expect(wrapper.emitted('update:endDate')).toBeUndefined()
    expect(last(wrapper, 'update')).toMatchObject({ startDate: startOf(2026, 9, 2), endDate: endOf(2026, 9, 15) })

    await type(wrapper, 1, '2026.09.20')
    expect(wrapper.emitted('update:endDate')).toEqual([[endOf(2026, 9, 20)]])
    expect(last(wrapper, 'update')).toMatchObject({ startDate: startOf(2026, 9, 2), endDate: endOf(2026, 9, 20) })
  })

  it('does not round the date that did not change', async () => {
    const endDate = new Date(2026, 8, 15, 12, 30)
    const wrapper = mountFilter({ endDate })
    await type(wrapper, 0, '2026.09.02')
    expect(wrapper.emitted('update:endDate')).toBeUndefined()
    expect(wrapper.emitted('update')).toEqual([[{ startDate: startOf(2026, 9, 2), endDate, isUnlimited: false }]])
  })

  it.each([[0, 'update:startDate'], [1, 'update:endDate']])('can remove the date of field %i', async (index, event) => {
    const wrapper = mountFilter()
    await type(wrapper, index, '')
    expect(wrapper.emitted(event)).toEqual([[undefined]])
    expect(wrapper.emitted('update')).toBeUndefined()
    expect((wrapper.vm as any).validate()).toBe(false)
  })

  it('keeps the dates as they are without autoProcessDate', async () => {
    const wrapper = mountFilter({ autoProcessDate: false })
    await type(wrapper, 1, '2026.09.20')
    expect(last(wrapper, 'update:endDate')).toEqual(startOf(2026, 9, 20))
  })

  it.each([
    [0, '2026.09.30', 'START_DATE'],
    [1, '2026.09.01', 'END_DATE'],
  ])('reports field %i when the start is after the end', async (index, text, type_) => {
    const wrapper = mountFilter()
    await type(wrapper, index, text)
    expect(last(wrapper, 'invalid')).toEqual({ type: type_, isEndDate: index === 1 })
    expect((wrapper.vm as any).validate()).toBe(false)
  })
})

describe('presets', () => {
  it('sets both dates, and says so one time', async () => {
    const wrapper = mountFilter({ startDate: startOf(2020, 1, 1), endDate: endOf(2020, 1, 31) })
    await clickButton(wrapper, '30 days')
    expect(texts(wrapper)).toEqual(['2026.08.17', '2026.09.15'])
    expect(wrapper.emitted('update')).toEqual([[
      { startDate: startOf(2026, 8, 17), endDate: endOf(2026, 9, 15), isUnlimited: false },
    ]])
    // The new start is after the old end, which is not a mistake of the user.
    expect(wrapper.emitted('invalid')).toBeUndefined()
  })

  it.each([
    ['month', ['2026.09', '2026.09'], startOf(2026, 9, 1), endOf(2026, 9, 30)],
    ['quarter', ['2026.Q3', '2026.Q3'], startOf(2026, 7, 1), endOf(2026, 9, 30)],
    ['year', ['2026', '2026'], startOf(2026, 1, 1), endOf(2026, 12, 31)],
  ])('a new period "%s" starts with the current one', async (period, shown, startDate, endDate) => {
    const wrapper = mountFilter()
    await choosePeriod(wrapper, period)
    expect(texts(wrapper)).toEqual(shown)
    expect(wrapper.emitted('update')).toEqual([[{ startDate, endDate, isUnlimited: false }]])
  })
})

it('gives whole days for the period "date", also without autoProcessDate', async () => {
  const wrapper = mountFilter({ autoProcessDate: false })
  await choosePeriod(wrapper, 'date')
  expect(last(wrapper, 'update')).toMatchObject({ startDate: startOf(2026, 9, 9), endDate: endOf(2026, 9, 15) })
})

describe('no end date', () => {
  const checkbox = (wrapper: Wrapper) => wrapper.find<HTMLInputElement>('input[type="checkbox"]')

  it('fixes the end at the year 9999, and gives the old end back', async () => {
    const wrapper = mountFilter({ showUnlimitedCheckbox: true })
    await checkbox(wrapper).setValue(true)
    await flushPromises()
    expect(wrapper.emitted('update:isUnlimited')).toEqual([[true]])
    expect(texts(wrapper)[1]).toBe('9999.12.31')
    expect(fields(wrapper).map(field => field.element.disabled)).toEqual([false, true])

    await checkbox(wrapper).setValue(false)
    await flushPromises()
    expect(texts(wrapper)[1]).toBe('2026.09.15')
    expect(fields(wrapper)[1]!.element.disabled).toBe(false)
  })

  it('follows an end date from the page', async () => {
    const wrapper = mountFilter({ showUnlimitedCheckbox: true })
    await wrapper.setProps({ endDate: endOf(9999, 12, 31) })
    expect(checkbox(wrapper).element.checked).toBe(true)
    expect(fields(wrapper)[1]!.element.disabled).toBe(true)

    await type(wrapper, 0, '2026.09.02')
    expect(last(wrapper, 'update')).toMatchObject({ endDate: endOf(9999, 12, 31), isUnlimited: true })

    await wrapper.setProps({ endDate: endOf(2026, 9, 20) })
    expect(checkbox(wrapper).element.checked).toBe(false)
    expect(fields(wrapper)[1]!.element.disabled).toBe(false)
    // The page knows what it changed.
    expect(wrapper.emitted('update:isUnlimited')).toBeUndefined()
  })

  it.each([
    ['today', startOf(2026, 9, 9), '2026.09.15'],
    ['the start, when that is later', startOf(2026, 10, 5), '2026.10.05'],
  ])('ends %s when the first end date of the page was 9999', async (_name, startDate, shown) => {
    const wrapper = mountFilter({ showUnlimitedCheckbox: true, startDate, endDate: endOf(9999, 12, 31) })
    expect(checkbox(wrapper).element.checked).toBe(true)
    await checkbox(wrapper).setValue(false)
    await flushPromises()
    expect(texts(wrapper)[1]).toBe(shown)
    expect(last(wrapper, 'update')).toMatchObject({ isUnlimited: false })
    expect(checkbox(wrapper).element.checked).toBe(false)
  })

  it('is also a typed end in the year 9999', async () => {
    const wrapper = mountFilter({ showUnlimitedCheckbox: true })
    await type(wrapper, 1, '9999.12.31')
    expect(checkbox(wrapper).element.checked).toBe(true)
    expect(wrapper.emitted('update:isUnlimited')).toEqual([[true]])
    expect(last(wrapper, 'update')).toMatchObject({ isUnlimited: true })

    await checkbox(wrapper).setValue(false)
    await flushPromises()
    expect(texts(wrapper)[1]).toBe('2026.09.15')
  })

  /** The mask keeps the rest of the old date, so each digit gives a date of its own. */
  it('gives the end back from before the user typed 9999 digit by digit', async () => {
    const wrapper = mountFilter({ showUnlimitedCheckbox: true })
    await wrapper.setProps({ endDate: endOf(2026, 9, 20) })
    fields(wrapper)[1]!.element.focus()
    for (const text of ['9026.09.20', '9926.09.20', '9996.09.20', '9999.09.20']) await type(wrapper, 1, text)
    expect(checkbox(wrapper).element.checked).toBe(true)

    checkbox(wrapper).element.focus()
    await checkbox(wrapper).setValue(false)
    await flushPromises()
    expect(texts(wrapper)[1]).toBe('2026.09.20')
  })

  it('gives a typed end back, also when the checkbox does not get the focus', async () => {
    const wrapper = mountFilter({ showUnlimitedCheckbox: true })
    fields(wrapper)[1]!.element.focus()
    await type(wrapper, 1, '2026.09.20')
    // Safari does not focus a checkbox on a click.
    await checkbox(wrapper).setValue(true)
    await checkbox(wrapper).setValue(false)
    await flushPromises()
    expect(texts(wrapper)[1]).toBe('2026.09.20')
  })

  it('takes a new start with it, in one update', async () => {
    const wrapper = mountFilter({ showUnlimitedCheckbox: true })
    await fields(wrapper)[0]!.trigger('click')
    await flushPromises()
    document.querySelector<HTMLElement>('td button[aria-label*="September 20,"]')!.click()
    await flushPromises()
    await checkbox(wrapper).setValue(true)
    await flushPromises()
    expect(wrapper.emitted('update')).toEqual([[
      { startDate: startOf(2026, 9, 20), endDate: endOf(9999, 12, 31), isUnlimited: true },
    ]])
    expect(texts(wrapper)).toEqual(['2026.09.20', '9999.12.31'])
  })

  it('goes away with a typed end, where there is no checkbox', async () => {
    const wrapper = mountFilter({ endDate: endOf(9999, 12, 31) })
    await type(wrapper, 1, '2026.09.20')
    expect(wrapper.emitted('update:isUnlimited')).toEqual([[false]])
    expect(last(wrapper, 'update')).toMatchObject({ endDate: endOf(2026, 9, 20), isUnlimited: false })
  })

  it.each([
    ['a preset', (wrapper: Wrapper) => clickButton(wrapper, '30 days'), ['2026.08.17', '2026.09.15']],
    ['a new period', (wrapper: Wrapper) => choosePeriod(wrapper, 'month'), ['2026.09', '2026.09']],
  ])('goes away with %s, which has an end date', async (_name, change, shown) => {
    const wrapper = mountFilter({ showUnlimitedCheckbox: true })
    await checkbox(wrapper).setValue(true)
    await change(wrapper)
    expect(texts(wrapper)).toEqual(shown)
    expect(checkbox(wrapper).element.checked).toBe(false)
    expect(fields(wrapper)[1]!.element.disabled).toBe(false)
    expect(last(wrapper, 'update:isUnlimited')).toBe(false)
    expect(last(wrapper, 'update')).toMatchObject({ isUnlimited: false })
  })
})

it('disables both fields', () => {
  expect(fields(mountFilter({ disabled: true })).map(field => field.element.disabled)).toEqual([true, true])
})
