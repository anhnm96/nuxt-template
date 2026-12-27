/**
 * `DatePicker` is `Popover` + `MaskedInput` + `Calendar`. These cover the seams — the mask
 * per period, and the text field agreeing with the grid. `DatePicker.quarter.spec.ts`
 * covers the quarter period, which carries history of its own.
 */
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { realClickOutside } from '../../../../tests/utils/clickOutside'
import { testI18n } from '../../../../tests/utils/i18n'
import { keydown } from '../../../../tests/utils/keydown'
import { addPopoverHost, removePopoverHosts } from '../../../../tests/utils/popoverHost'
import { trapFocus } from '../../../plugins/trapFocus'
import DatePicker from './DatePicker.vue'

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

function mountPicker(props: Record<string, any> = {}) {
  addPopoverHost()

  // Nuxt plugins do not run here, so the directive is registered by hand — without it
  // `v-trap-focus` resolves to nothing and the trap test would pass against no trap.
  return mount(DatePicker as any, {
    props,
    global: { plugins: [testI18n()], directives: { trapFocus } },
    attachTo: document.body,
  })
}

type Wrapper = ReturnType<typeof mountPicker>

const input = (wrapper: Wrapper) => wrapper.find('input')
const cells = () => Array.from(document.querySelectorAll('[role="gridcell"]'))

async function open(wrapper: Wrapper) {
  await input(wrapper).trigger('click')
  await nextTick()
  await nextTick()
}

/** `ArrowDown`/`ArrowUp` on the field: opens if shut, then moves focus into the grid. */
async function arrowInto(wrapper: Wrapper, key = 'ArrowDown') {
  await input(wrapper).trigger('keydown', { key })
  await nextTick()
  await nextTick()
  await nextTick()
}

/** Type into the masked field the way a user would, one value at a time. */
async function type(wrapper: Wrapper, text: string) {
  const el = input(wrapper).element
  el.value = text
  await input(wrapper).trigger('input')
  await nextTick()
}

describe('the mask matches the period', () => {
  it.each([
    ['date', new Date(2026, 8, 14), '2026.09.14'],
    ['month', new Date(2026, 8, 1), '2026.09'],
    ['quarter', new Date(2026, 6, 1), '2026.Q3'],
    ['year', new Date(2026, 0, 1), '2026'],
  ])('renders %s as %s', (period, modelValue, expected) => {
    const wrapper = mountPicker({ period, modelValue })
    expect(input(wrapper).element.value).toBe(expected)
  })

  it('reformats when the period changes', async () => {
    const wrapper = mountPicker({ period: 'date', modelValue: new Date(2026, 8, 14) })
    expect(input(wrapper).element.value).toBe('2026.09.14')

    await wrapper.setProps({ period: 'month' })
    await nextTick()
    await nextTick()
    expect(input(wrapper).element.value).toBe('2026.09')
  })

  /**
   * `DateRangeFilter` encodes "no end date" as the year 9999. A mask capped at 2099 clamps
   * it, and because `MaskedInput` writes the corrected value back, the model becomes 2099
   * and the unlimited flag stops recognising it on the next load.
   */
  it('round-trips the unlimited sentinel year', () => {
    const wrapper = mountPicker({ period: 'date', modelValue: new Date(9999, 11, 31) })
    expect(input(wrapper).element.value).toBe('9999.12.31')
  })

  /**
   * ADR-0007 keeps a value that has drifted outside the bounds and renders it
   * selected-and-disabled. The field has to show it in full: imask drops the last character
   * of an out-of-range value, so `minDate`/`maxDate` must not reach the mask.
   */
  it.each([
    ['date', new Date(2026, 0, 1), { minDate: new Date(2026, 5, 15) }, '2026.01.01'],
    ['date', new Date(9999, 11, 31), { maxDate: new Date(2030, 11, 31) }, '9999.12.31'],
    ['quarter', new Date(9999, 9, 1), { maxDate: new Date(2030, 11, 31) }, '9999.Q4'],
  ])('renders an out-of-range %s value in full', (period, modelValue, bounds, expected) => {
    const wrapper = mountPicker({ period, modelValue, ...bounds })
    expect(input(wrapper).element.value).toBe(expected)
  })

  it('still renders an in-range value when bounds are set', () => {
    const wrapper = mountPicker({
      period: 'date',
      modelValue: new Date(2026, 8, 14),
      minDate: new Date(2026, 0, 1),
      maxDate: new Date(2027, 0, 1),
    })
    expect(input(wrapper).element.value).toBe('2026.09.14')
  })
})

/**
 * The separator is a prop rather than a shared constant, so the component carries no
 * app-level date formatting. It is both the literal in the mask and the character `format`
 * writes, which is why the field remounts on a change: `MaskedInput` reads `maskOptions`
 * once.
 */
/**
 * The mask reads fixed-width blocks, so an unpadded year does not merely look wrong: the
 * four-character `Y` block swallows the separator and every later field shifts one place.
 * `new Date(500, 8, 14)` rendered as `5000.11.3_` while `format` used
 * `String(getFullYear())` — month 11, day 3, from a date in September.
 *
 * Padded, the year clamps to the block's own minimum and the rest of the value survives
 * intact. That the month and day still read 09 and 14 is the actual guard here.
 */
describe('a year below the mask minimum', () => {
  it.each([
    ['date', '1900.09.14'],
    ['month', '1900.09'],
    ['quarter', '1900.Q3'],
  ])('clamps the year and keeps the rest for %s', (period, expected) => {
    const wrapper = mountPicker({ period, modelValue: new Date(500, 8, 14) })
    expect(input(wrapper).element.value).toBe(expected)
  })

  it('clamps the year-only period', () => {
    const wrapper = mountPicker({ period: 'year', modelValue: new Date(500, 0, 1) })
    expect(input(wrapper).element.value).toBe('1900')
  })

  /** The high end round-trips untouched — the reason the block runs to 9999. */
  it('leaves the sentinel year alone', () => {
    const wrapper = mountPicker({ period: 'date', modelValue: new Date(9999, 11, 31) })
    expect(input(wrapper).element.value).toBe('9999.12.31')
  })
})

describe('the separator', () => {
  it('defaults to a dot', () => {
    const wrapper = mountPicker({ period: 'date', modelValue: new Date(2026, 8, 14) })
    expect(input(wrapper).element.value).toBe('2026.09.14')
  })

  it.each([
    ['/', '2026/09/14'],
    ['-', '2026-09-14'],
  ])('formats with %s', (separator, expected) => {
    const wrapper = mountPicker({ period: 'date', modelValue: new Date(2026, 8, 14), separator })
    expect(input(wrapper).element.value).toBe(expected)
  })

  it('reaches the quarter and month shapes too', () => {
    const q = mountPicker({ period: 'quarter', modelValue: new Date(2026, 6, 1), separator: '-' })
    expect(input(q).element.value).toBe('2026-Q3')

    const m = mountPicker({ period: 'month', modelValue: new Date(2026, 8, 1), separator: '-' })
    expect(input(m).element.value).toBe('2026-09')
  })

  it('rebuilds the mask when it changes', async () => {
    const wrapper = mountPicker({ period: 'date', modelValue: new Date(2026, 8, 14) })
    await wrapper.setProps({ separator: '/' })
    await nextTick()
    await nextTick()
    expect(input(wrapper).element.value).toBe('2026/09/14')
  })
})

describe('typing', () => {
  it('parses a full date', async () => {
    const wrapper = mountPicker({ period: 'date' })
    await type(wrapper, '2026.09.14')
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([new Date(2026, 8, 14)])
  })

  /** `new Date(2026, 1, 31)` rolls into March, so the parser has to reject it explicitly. */
  it('rejects a day that does not exist', async () => {
    const wrapper = mountPicker({ period: 'date' })
    await type(wrapper, '2026.02.31')
    const emitted = wrapper.emitted('update:modelValue')?.at(-1)?.[0]
    expect(emitted).toBeUndefined()
  })

  it('parses a year on its own', async () => {
    const wrapper = mountPicker({ period: 'year' })
    await type(wrapper, '2030')
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([new Date(2030, 0, 1)])
  })
})

describe('the popover', () => {
  it('opens onto the view matching the period', async () => {
    const day = mountPicker({ period: 'date' })
    await open(day)
    expect(document.querySelector('table[role="grid"]')).not.toBeNull()

    removePopoverHosts()

    const month = mountPicker({ period: 'month' })
    await open(month)
    expect(document.querySelector('table[role="grid"]')).toBeNull()
    expect(cells()).toHaveLength(12)
  })

  it('commits local midnight and closes', async () => {
    const wrapper = mountPicker({ period: 'date', modelValue: new Date(2026, 8, 1) })
    await open(wrapper)

    const day = Array.from(document.querySelectorAll('td button'))
      .find(b => b.textContent!.trim() === '14'
        && (b as HTMLElement).dataset.outside === undefined) as HTMLElement
    day.click()
    await nextTick()

    expect(wrapper.emitted('update:modelValue')!.at(-1)).toEqual([new Date(2026, 8, 14)])
    expect(input(wrapper).attributes('aria-expanded')).toBe('false')
  })

  /** A click in an open field puts the caret in the text; it must not close the popover. */
  it('stays open when the field is clicked again', async () => {
    const wrapper = mountPicker({ period: 'date' })
    await open(wrapper)
    await open(wrapper)

    expect(input(wrapper).attributes('aria-expanded')).toBe('true')
  })

  /** A second click on the Selected day means "that one"; the model does not change. */
  it('closes when the selected day is clicked again', async () => {
    const wrapper = mountPicker({ period: 'date', modelValue: new Date(2026, 8, 14) })
    await open(wrapper)

    const day = document.querySelector('td button[data-selected]') as HTMLElement
    day.click()
    await nextTick()

    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    expect(input(wrapper).attributes('aria-expanded')).toBe('false')
  })

  it('writes the picked value back into the field', async () => {
    const wrapper = mountPicker({ period: 'month', modelValue: new Date(2026, 8, 1) })
    await open(wrapper)

    const march = cells().find(c => c.textContent!.trim() === 'Mar') as HTMLElement
    march.click()
    await nextTick()
    await wrapper.setProps({ modelValue: new Date(2026, 2, 1) })
    await nextTick()

    expect(input(wrapper).element.value).toBe('2026.03')
  })

  it('stays shut while disabled', async () => {
    const wrapper = mountPicker({ period: 'date', disabled: true })
    await open(wrapper)
    expect(cells()).toHaveLength(0)
  })
})

/**
 * The ARIA half of the combobox contract. `aria-expanded` alone is not it: the attribute is
 * unsupported on the implicit `textbox` role, so without `role="combobox"` a screen reader
 * drops it and never announces the popup.
 */
describe('the field announces its popup', () => {
  it('is a combobox controlling the grid', async () => {
    const wrapper = mountPicker({ period: 'date', modelValue: new Date(2026, 8, 14) })
    const field = input(wrapper)

    expect(field.attributes('role')).toBe('combobox')
    // Not `Dropdown`'s blanket `aria-haspopup="true"`, which announces a menu.
    expect(field.attributes('aria-haspopup')).toBe('grid')
    expect(field.attributes('aria-expanded')).toBe('false')
    // No dangling reference while the popover, and so the id, does not exist.
    expect(field.attributes('aria-controls')).toBeUndefined()

    await open(wrapper)
    expect(field.attributes('aria-expanded')).toBe('true')

    const controls = field.attributes('aria-controls')!
    expect(document.getElementById(controls)?.querySelector('[role="grid"]')).toBeTruthy()
  })
})

describe('the attributes of the consumer', () => {
  it('go to the field, so the name and the error border show there', () => {
    const wrapper = mountPicker({ 'aria-label': 'Start date', 'class': 'invalid' })
    expect(input(wrapper).attributes('aria-label')).toBe('Start date')
    expect(input(wrapper).classes()).toEqual(expect.arrayContaining(['inputtext', 'invalid']))
    expect(wrapper.attributes('aria-label')).toBeUndefined()
    expect(wrapper.classes()).not.toContain('invalid')
  })

  it('cannot change the wiring of the field, and add their listeners to it', async () => {
    const onKeydown = vi.fn()
    const wrapper = mountPicker({ 'role': 'textbox', 'aria-expanded': 'true', onKeydown })
    expect(input(wrapper).attributes()).toMatchObject({ 'role': 'combobox', 'aria-expanded': 'false' })
    await arrowInto(wrapper)
    expect(onKeydown).toHaveBeenCalledOnce()
    expect(input(wrapper).attributes('aria-expanded')).toBe('true')
  })
})

describe('focus hand-off', () => {
  /**
   * Real timers: Vue's `patchEvent` skips ancestor invokers when `Date` is frozen, which
   * breaks the bubbling this path relies on. See `DatePicker.quarter.spec.ts` for it.
   */
  beforeEach(() => {
    vi.useRealTimers()
  })

  /**
   * The combobox contract: the popup is visible but DOM focus stays on the field, so the
   * mask keeps receiving keystrokes from someone who clicked in to type.
   */
  it('leaves focus on the field when the popover opens', async () => {
    const wrapper = mountPicker({ period: 'date', modelValue: new Date(2026, 8, 14) })
    input(wrapper).element.focus()
    await open(wrapper)
    await nextTick()

    expect(input(wrapper).attributes('aria-expanded')).toBe('true')
    expect(document.activeElement).toBe(input(wrapper).element)
  })

  /**
   * One keypress both opens and enters. A generic "focus the first focusable element"
   * would reach the header's « button, so the picker owns this hand-off itself.
   */
  it.each(['ArrowDown', 'ArrowUp'])('enters the grid on %s from a shut field', async (key) => {
    const wrapper = mountPicker({ period: 'date', modelValue: new Date(2026, 8, 14) })
    await arrowInto(wrapper, key)

    expect(input(wrapper).attributes('aria-expanded')).toBe('true')
    const active = document.activeElement
    expect(active?.closest('td[role="gridcell"]')).not.toBeNull()
    expect(active?.getAttribute('aria-label')).toContain('September 14')
  })

  it('enters the grid on ArrowDown when already open', async () => {
    const wrapper = mountPicker({ period: 'date', modelValue: new Date(2026, 8, 14) })
    await open(wrapper)
    await arrowInto(wrapper)

    expect(document.activeElement?.getAttribute('aria-label')).toContain('September 14')
  })

  it('lands on the terminal panel cell for a coarse period', async () => {
    const wrapper = mountPicker({ period: 'quarter', modelValue: new Date(2026, 6, 1) })
    await arrowInto(wrapper)

    expect(document.activeElement?.getAttribute('aria-label')).toBe('Q3 2026')
  })

  /**
   * The Popover owns `Escape` in every configuration, so it must survive the picker taking
   * the arrow keys — and with focus staying in the field this is the ordinary way the
   * Popover gets dismissed, not an edge case.
   */
  it('still closes on Escape from the field', async () => {
    const wrapper = mountPicker({ period: 'date', modelValue: new Date(2026, 8, 14) })
    input(wrapper).element.focus()
    await open(wrapper)
    expect(input(wrapper).attributes('aria-expanded')).toBe('true')

    input(wrapper).element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await nextTick()

    expect(input(wrapper).attributes('aria-expanded')).toBe('false')
  })

  /**
   * Focus is in the grid when the Popover closes, so the Popover returns it to the field. The
   * Calendar's trap does not (`.no-restore`). Without the Popover's restore, the unmount leaves
   * focus on `<body>`.
   */
  it('returns focus to the field on Escape from the grid', async () => {
    const wrapper = mountPicker({ period: 'date', modelValue: new Date(2026, 8, 14) })
    input(wrapper).element.focus()
    await arrowInto(wrapper)
    const roving = document.activeElement as HTMLElement
    expect(roving.closest('.calendar')).not.toBeNull()

    roving.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await nextTick()
    await new Promise(resolve => setTimeout(resolve, 10)) // the restore runs on a timer

    expect(input(wrapper).attributes('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(input(wrapper).element)
  })

  /**
   * A click on empty page space puts focus on `<body>` before click-outside closes the
   * Popover, so focus is not in the grid at close and stays where the click put it. The
   * Calendar's trap would otherwise restore it, which is why it carries `.no-restore`.
   */
  it('leaves focus on the page after a click on empty space', async () => {
    addPopoverHost()
    const wrapper = mount(DatePicker as any, {
      props: { period: 'date', modelValue: new Date(2026, 8, 14) },
      global: { plugins: [testI18n()], directives: { trapFocus, clickOutside: realClickOutside() } },
      attachTo: document.body,
    })
    input(wrapper).element.focus()
    await arrowInto(wrapper) // focus enters the grid, so the trap is armed
    await new Promise(resolve => requestAnimationFrame(resolve)) // click-outside attaches a frame later

    ;(document.activeElement as HTMLElement).blur()
    document.body.click()
    await nextTick()
    await new Promise(resolve => setTimeout(resolve, 10)) // the Popover's restore runs on a timer

    expect(input(wrapper).attributes('aria-expanded')).toBe('false')
    expect(document.activeElement).not.toBe(input(wrapper).element)
  })

  /**
   * Wiring check for `v-trap-focus`. The ring itself is specced in
   * `plugins/trapFocus.spec.ts`; this only proves the directive reaches the Calendar,
   * so `Tab` cannot walk onto the page behind an open popup.
   */
  it('keeps Tab inside the popover once focus is in the grid', async () => {
    const wrapper = mountPicker({ period: 'date', modelValue: new Date(2026, 8, 14) })
    await arrowInto(wrapper)
    const roving = document.activeElement as HTMLElement
    expect(roving.closest('.calendar')).not.toBeNull()

    keydown(roving, { key: 'Tab' })
    await nextTick()

    expect(document.activeElement?.closest('.calendar')).not.toBeNull()
    expect(document.activeElement).not.toBe(roving)
  })

  it('does not touch focus while the popover is shut', async () => {
    mountPicker({ period: 'quarter' })
    await nextTick()
    await nextTick()
    expect(document.activeElement).toBe(document.body)
  })

  it('ignores the arrow while disabled', async () => {
    const wrapper = mountPicker({ period: 'date', disabled: true })
    await arrowInto(wrapper)

    expect(cells()).toHaveLength(0)
  })
})

describe('bounds reach the grid', () => {
  it('disables days outside the range', async () => {
    const wrapper = mountPicker({
      period: 'date',
      modelValue: new Date(2026, 8, 15),
      minDate: new Date(2026, 8, 10),
    })
    await open(wrapper)

    const ninth = Array.from(document.querySelectorAll('td button'))
      .find(b => b.textContent!.trim() === '9'
        && (b as HTMLElement).dataset.outside === undefined) as HTMLButtonElement
    expect(ninth.disabled).toBe(true)
  })
})

describe('attributes of the consumer', () => {
  it('reach the input, and not the wrapper', async () => {
    const onFocus = vi.fn()
    const wrapper = mountPicker({ 'aria-label': 'Due date', 'class': 'invalid', 'name': 'due', onFocus })
    expect(input(wrapper).attributes()).toMatchObject({ 'aria-label': 'Due date', 'name': 'due', 'role': 'combobox' })
    expect(input(wrapper).classes()).toEqual(expect.arrayContaining(['inputtext', 'invalid']))
    expect(wrapper.element.outerHTML.match(/Due date/g)).toHaveLength(1)

    input(wrapper).element.focus()
    expect(onFocus).toHaveBeenCalledOnce()
  })

  it.each(['id', 'inputId'])('can name the input for a label with `%s`', (name) => {
    expect(input(mountPicker({ [name]: 'due' })).attributes('id')).toBe('due')
  })

  it('cannot change what the picker sets itself', async () => {
    const wrapper = mountPicker({ 'isOpen': true, 'calendar-id': 'other' })
    expect(input(wrapper).attributes('aria-expanded')).toBe('false')
    await open(wrapper)
    expect(document.getElementById(input(wrapper).attributes('aria-controls')!)).not.toBeNull()
  })
})

it('gives `undefined` for an empty field', async () => {
  const wrapper = mountPicker({ modelValue: new Date(2026, 8, 14) })
  await type(wrapper, '')
  expect(wrapper.emitted('update:modelValue')).toEqual([[undefined]])
})
