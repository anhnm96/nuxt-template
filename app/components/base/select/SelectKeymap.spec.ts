import { mount } from '@vue/test-utils'
import { h } from 'vue'
import { isPressCancelled } from '../../../../tests/utils/isPressCancelled'
import { keydown } from '../../../../tests/utils/keydown'
import { mountGlobal } from '../../../../tests/utils/mountGlobal'
import { addPopoverHost } from '../../../../tests/utils/popoverHost'
import Select from './Select.vue'

/**
 * The movement half of Select's keymap, which nothing covered before `useSelect` moved onto
 * `useListNavigation`. Written against the pre-migration implementation so the swap had to
 * reproduce it, rather than define it.
 *
 * One test here is deliberately not characterisation: "walks same-letter Labels" asserts the
 * APG behaviour the shared composable brings and the old `useSelect` did not have. It is the
 * single intended behaviour change of that migration.
 */

interface Row { id: string, name: string, off?: boolean }

/** Fourteen rows, so `PageDown` (10) lands mid-list and has somewhere to clamp. */
const rows: Row[] = [
  'Alpha',
  'Bravo',
  'Charlie',
  'Chess',
  'Chrome',
  'Delta',
  'Echo',
  'Foxtrot',
  'Golf',
  'Hotel',
  'India',
  'Juliet',
  'Kilo',
  'Lima',
].map((name, i) => ({ id: `r${i}`, name }))

/** A disabled row at each end, so the edge keys have a run to step over. */
const edgeDisabled: Row[] = [
  { id: 'e0', name: 'First', off: true },
  { id: 'e1', name: 'Second' },
  { id: 'e2', name: 'Third' },
  { id: 'e3', name: 'Fourth', off: true },
  { id: 'e4', name: 'Fifth', off: true },
]

/**
 * Mounts attach to `document.body` and `active()` queries the whole document, so a mount
 * left behind is read by the next test instead of its own.
 */
const mounted: { unmount: () => void }[] = []

function mountSelect(items: Row[] = rows, props: Record<string, any> = {}, slots: Record<string, any> = {}) {
  addPopoverHost()
  const wrapper = mount(Select, {
    props: { items, itemLabel: 'name', itemValue: 'id', itemDisabled: 'off', ...props },
    slots,
    attachTo: document.body,
    global: mountGlobal(),
  })
  mounted.push(wrapper)
  return wrapper
}

type Wrapper = ReturnType<typeof mountSelect>

function trigger(wrapper: Wrapper) {
  return wrapper.get('[data-slot="select-trigger"]')
}

/**
 * The Active Option, read the way a screen reader would. The attribute sits on whichever
 * element holds DOM focus — the trigger normally, the search field when `searchable`.
 */
function active() {
  const owner = [...document.querySelectorAll('[aria-activedescendant]')]
    .find(el => el.getAttribute('aria-activedescendant'))
  const id = owner?.getAttribute('aria-activedescendant')
  return id ? document.getElementById(id)?.textContent?.trim() : undefined
}

function searchField() {
  return document.querySelector<HTMLInputElement>('[data-slot="select-search"] input')!
}

function isOpen() {
  return document.querySelector('[role="listbox"]') !== null
}

async function press(wrapper: Wrapper, key: string, init: Record<string, any> = {}) {
  await trigger(wrapper).trigger('keydown', { key, ...init })
  await nextTick()
}

/** Returns the event, which says whether the field still uses the key. */
async function pressInField(key: string, init: KeyboardEventInit = {}) {
  const event = keydown(searchField(), { key, ...init })
  await nextTick()
  return event
}

/** Opens the popup positioned the way `ArrowDown` does, then returns the wrapper. */
async function open(items?: Row[], props?: Record<string, any>, slots?: Record<string, any>) {
  const wrapper = mountSelect(items, props, slots)
  ;(trigger(wrapper).element as HTMLElement).focus()
  await press(wrapper, 'ArrowDown')
  return wrapper
}

afterEach(() => {
  while (mounted.length) mounted.pop()!.unmount()
  document.body.innerHTML = ''
})

describe('select — edge keys', () => {
  it('Home moves to the first option', async () => {
    const wrapper = await open()
    await press(wrapper, 'End')
    await press(wrapper, 'Home')
    expect(active()).toBe('Alpha')
  })

  it('End moves to the last option', async () => {
    const wrapper = await open()
    await press(wrapper, 'End')
    expect(active()).toBe('Lima')
  })

  it('Home steps over a disabled run at the start', async () => {
    const wrapper = await open(edgeDisabled)
    // The popup already opens on Second, so `Home` has to be asked to move off it —
    // otherwise this passes with no `Home` handling at all.
    await press(wrapper, 'End')
    expect(active()).toBe('Third')
    await press(wrapper, 'Home')
    expect(active()).toBe('Second')
  })

  it('End steps over a disabled run at the end', async () => {
    const wrapper = await open(edgeDisabled)
    await press(wrapper, 'End')
    expect(active()).toBe('Third')
  })
})

describe('select — Shift with an edge key', () => {
  it.each(['Home', 'End'])('leaves %s to the text of the search field', async (key) => {
    await open(rows, { searchable: true })
    await pressInField('ArrowDown')
    const event = await pressInField(key, { shiftKey: true })
    expect(event.defaultPrevented).toBe(false)
    expect(active()).toBe('Bravo')
  })
})

describe('select — page keys', () => {
  it('PageDown moves by ten', async () => {
    const wrapper = await open()
    expect(active()).toBe('Alpha')
    await press(wrapper, 'PageDown')
    expect(active()).toBe('India')
  })

  it('PageDown clamps at the end rather than wrapping', async () => {
    const wrapper = await open()
    await press(wrapper, 'PageDown')
    await press(wrapper, 'PageDown')
    expect(active()).toBe('Lima')
  })

  it('PageUp clamps at the start rather than wrapping', async () => {
    const wrapper = await open()
    await press(wrapper, 'End')
    await press(wrapper, 'PageUp')
    // Lima is index 13, so ten back is Chess at index 3.
    expect(active()).toBe('Chess')
    await press(wrapper, 'PageUp')
    expect(active()).toBe('Alpha')
  })
})

describe('select — arrows clamp, they do not wrap', () => {
  /** The opposite of Menu, deliberately. ADR-0009, and select/DESIGN.md — "Clamp, not wrap". */
  it('ArrowUp on the first option stays put', async () => {
    const wrapper = await open()
    expect(active()).toBe('Alpha')
    await press(wrapper, 'ArrowUp')
    expect(active()).toBe('Alpha')
  })

  it('ArrowDown on the last option stays put', async () => {
    const wrapper = await open()
    await press(wrapper, 'End')
    await press(wrapper, 'ArrowDown')
    expect(active()).toBe('Lima')
  })
})

describe('select — Alt arrows', () => {
  it('Alt+ArrowDown opens with nothing active', async () => {
    const wrapper = mountSelect()
    await press(wrapper, 'ArrowDown', { altKey: true })
    expect(isOpen()).toBe(true)
    expect(active()).toBeUndefined()
  })

  it('Alt+ArrowUp closes an open popup instead of moving', async () => {
    const wrapper = await open()
    await press(wrapper, 'ArrowDown')
    expect(active()).toBe('Bravo')
    await press(wrapper, 'ArrowUp', { altKey: true })
    expect(isOpen()).toBe(false)
  })

  it('Alt+ArrowUp selects the Active Option of a single Select', async () => {
    const wrapper = await open()
    await press(wrapper, 'ArrowDown')
    await press(wrapper, 'ArrowUp', { altKey: true })
    expect(wrapper.emitted('update:modelValue')).toEqual([['r1']])
  })

  it('Alt+ArrowUp selects nothing when there is no Active Option, or when `multiple`', async () => {
    const none = mountSelect()
    await press(none, 'ArrowDown', { altKey: true })
    await press(none, 'ArrowUp', { altKey: true })
    expect(none.emitted('update:modelValue')).toBeUndefined()

    const many = mountSelect(rows, { multiple: true })
    await press(many, 'ArrowDown')
    await press(many, 'ArrowUp', { altKey: true })
    expect(many.emitted('update:modelValue')).toBeUndefined()
  })
})

describe('select — a held key is one press', () => {
  it.each(['Enter', ' '])('opens on "%s", and a repeat chooses nothing', async (key) => {
    const wrapper = mountSelect()
    await press(wrapper, key)
    await press(wrapper, key, { repeat: true })
    expect(isOpen()).toBe(true)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('does not open again after a choice', async () => {
    const wrapper = await open()
    await press(wrapper, 'Enter')
    await press(wrapper, 'Enter', { repeat: true })
    expect(trigger(wrapper).attributes('aria-expanded')).toBe('false')
  })

  it('chooses nothing in the search field, which has the focus after the open', async () => {
    const wrapper = await open(rows, { searchable: true })
    const event = await pressInField('Enter', { repeat: true })
    expect(event.defaultPrevented).toBe(true)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })
})

describe('select — Tab in the search field', () => {
  /** The browser then moves the focus. `popover-tab.spec.ts` in `tests/playwright/e2e` shows where it goes. */
  it('leaves from the trigger, and chooses nothing', async () => {
    const wrapper = await open(rows, { searchable: true })
    await vi.waitFor(() => expect(document.activeElement).toBe(searchField()))
    const event = keydown(searchField(), { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(trigger(wrapper).element)
    expect(event.defaultPrevented).toBe(false)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('goes to another control in the `#search` slot first, which keeps its own keys', async () => {
    const wrapper = await open(rows, { searchable: true }, {
      search: () => [h('input'), h('button', { id: 'clear-search' })],
    })
    const button = document.getElementById('clear-search')!
    keydown(searchField(), { key: 'Tab' })
    await nextTick()
    expect(document.activeElement).toBe(searchField())
    expect(isOpen()).toBe(true)

    button.focus()
    expect(keydown(button, { key: 'Enter' }).defaultPrevented).toBe(false)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    keydown(button, { key: 'Tab' })
    expect(document.activeElement).toBe(trigger(wrapper).element)
    await nextTick()
    expect(trigger(wrapper).attributes('aria-expanded')).toBe('false')
  })
})

describe('select — a press in the popup keeps the focus', () => {
  const slot = (name: string) => document.querySelector(`[data-slot="${name}"]`)!

  it('on a Group label, the list and the box of the search field, but not on the field', async () => {
    await open(rows, { searchable: true, itemGroup: () => 'All' })
    expect(isPressCancelled(slot('group-label'))).toBe(true)
    expect(isPressCancelled(slot('listbox'))).toBe(true)
    expect(isPressCancelled(slot('select-search'))).toBe(true)
    expect(isPressCancelled(searchField())).toBe(false)
  })

  it('without a search field', async () => {
    await open()
    expect(isPressCancelled(slot('listbox'))).toBe(true)
  })
})

describe('select — typeahead', () => {
  it('jumps to the first Label starting with the character', async () => {
    const wrapper = await open()
    await press(wrapper, 'd')
    expect(active()).toBe('Delta')
  })

  /**
   * The search starts at the row *after* the cursor for a multi-character buffer too, so
   * `c` lands on Charlie and the `h` then looks past it and finds Chess. This is what APG's
   * select-only combobox does — it passes `activeIndex + 1` for every search, whatever the
   * buffer length. Radix and react-aria keep Charlie instead, by including the current row
   * once the buffer grows; that is a deliberate divergence from APG, not a fix.
   */
  it('searches from after the cursor, even for a multi-character buffer', async () => {
    const wrapper = await open()
    await press(wrapper, 'c')
    await press(wrapper, 'h')
    expect(active()).toBe('Chess')
  })

  /**
   * The one intended behaviour change of the `useListNavigation` migration. Repeating a
   * letter is how a user walks same-letter rows and APG requires it; the old `useSelect`
   * searched the buffer as typed, so `cc` matched nothing and the cursor stuck on Charlie.
   */
  it('walks same-letter Labels when the character repeats', async () => {
    const wrapper = await open()
    await press(wrapper, 'c')
    expect(active()).toBe('Charlie')
    await press(wrapper, 'c')
    expect(active()).toBe('Chess')
    await press(wrapper, 'c')
    expect(active()).toBe('Chrome')
  })

  it('takes Space inside a buffer as part of the typed text, and does not select', async () => {
    const twoWords = ['New Jersey', 'Newark', 'New York'].map((name, i) => ({ id: `n${i}`, name }))
    const wrapper = await open(twoWords)
    for (const key of 'new y') await press(wrapper, key)
    expect(active()).toBe('New York')
    expect(isOpen()).toBe(true)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('does not run while searchable — the character belongs to the query', async () => {
    const wrapper = await open(rows, { searchable: true })
    await press(wrapper, 'd')
    // Still on the first option: the keystroke went to the search field, not the cursor.
    expect(active()).toBe('Alpha')
  })
})

describe('select — Apple list keys', () => {
  beforeEach(() => {
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel')
  })

  it('jumps to the first and last enabled Option with ⌘+arrow', async () => {
    const wrapper = await open(edgeDisabled)
    await press(wrapper, 'ArrowDown', { metaKey: true })
    expect(active()).toBe('Third')
    await press(wrapper, 'ArrowUp', { metaKey: true })
    expect(active()).toBe('Second')
  })

  it.each([
    ['End', {}],
    ['ArrowDown', { metaKey: true }],
  ])('clears the Active Option on %s when every Option is disabled', async (key, init) => {
    // `End` and ⌘+`ArrowDown` name the same edge, so they must agree.
    const wrapper = await open()
    expect(active()).toBe('Alpha')
    await wrapper.setProps({ items: rows.map(row => ({ ...row, off: true })) })
    await press(wrapper, key, init)
    expect(active()).toBeUndefined()
  })
})

describe('select — IME composition in the search field', () => {
  const compose = (key: string) => pressInField(key, { isComposing: true })

  it('leaves Enter to the IME and does not select', async () => {
    const wrapper = await open(rows, { searchable: true })
    await compose('Enter')
    expect(isOpen()).toBe(true)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('leaves the arrows to the IME and does not move', async () => {
    await open(rows, { searchable: true })
    await compose('ArrowDown')
    expect(active()).toBe('Alpha')
  })

  it('leaves Escape to the IME and stays open', async () => {
    await open(rows, { searchable: true })
    await compose('Escape')
    expect(isOpen()).toBe(true)
  })

  it.each([['Windows', 'waits'], ['Android', 'does not wait']])('on %s, the search %s for the end of the composition', async (platform) => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(platform)
    const wrapper = await open(rows, { searchable: true })
    searchField().dispatchEvent(new Event('compositionstart'))
    searchField().value = 'zzz'
    searchField().dispatchEvent(new InputEvent('input', { isComposing: true, bubbles: true }))
    await nextTick()
    expect(wrapper.emitted('search')).toEqual(platform === 'Android' ? [['zzz']] : undefined)
    searchField().dispatchEvent(new Event('compositionend'))
    await nextTick()
    expect(wrapper.emitted('search')).toEqual([['zzz']])
  })

  it('drops a composition that ends after the popup closed', async () => {
    // The browser ends it when the search field leaves the document.
    const wrapper = await open(rows, { searchable: true })
    const field = searchField()
    field.dispatchEvent(new Event('compositionstart'))
    field.value = 'ech'
    field.dispatchEvent(new InputEvent('input', { isComposing: true, bubbles: true }))
    await nextTick()
    document.querySelector<HTMLElement>('[role="option"]')!.click()
    await nextTick()
    field.dispatchEvent(new Event('compositionend'))
    await nextTick()
    expect(wrapper.emitted('search') ?? []).toEqual([])
    await vi.waitFor(() => expect(isOpen()).toBe(false))
    await press(wrapper, 'ArrowDown')
    expect(searchField().value).toBe('')
    expect(document.querySelectorAll('[role="option"]')).toHaveLength(rows.length)
  })

  it('leaves Enter to the IME when Safari marks it only with key code 229', async () => {
    const wrapper = await open(rows, { searchable: true })
    const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    Object.defineProperty(event, 'keyCode', { value: 229 })
    searchField().dispatchEvent(event)
    await nextTick()
    expect(isOpen()).toBe(true)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })
})
