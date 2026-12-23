import { mount } from '@vue/test-utils'
import { mountGlobal } from '../../../../tests/utils/mountGlobal'
import { addPopoverHost, removePopoverHosts } from '../../../../tests/utils/popoverHost'
import Autocomplete from './Autocomplete.vue'

/**
 * The keymap, and the three places it diverges from Select on purpose: `Home`/`End` are caret
 * keys, `Delete`/`Backspace` edit text, and `Escape` is two-stage. See ADR-0012.
 */

interface Game { gameId: string, gameName: string, retired?: boolean }

const games: Game[] = [
  { gameId: 'g1', gameName: 'Alpha Strike' },
  { gameId: 'g2', gameName: 'Battle Chasm' },
  { gameId: 'g3', gameName: 'Cobalt Drift', retired: true },
  { gameId: 'g4', gameName: 'Dune Racer' },
  { gameId: 'g5', gameName: 'Echo Valley' },
]

/** Everything mounted in this file, so `afterEach` can take it back out of the document. */
const mounted: { unmount: () => void }[] = []

function mountAutocomplete(props: Record<string, any> = {}) {
  addPopoverHost()
  const wrapper = mount(Autocomplete, {
    props: {
      items: games,
      itemLabel: 'gameName',
      itemValue: 'gameId',
      itemDisabled: 'retired',
      ...props,
    },
    attachTo: document.body,
    global: mountGlobal(),
  })
  mounted.push(wrapper)
  return wrapper
}

type Wrapper = ReturnType<typeof mountAutocomplete>

function input(wrapper: Wrapper) {
  return wrapper.get('[data-slot="autocomplete-input"]')
}

function text(wrapper: Wrapper) {
  return (input(wrapper).element as HTMLInputElement).value
}

function isOpen(wrapper: Wrapper) {
  return input(wrapper).attributes('aria-expanded') === 'true'
}

function activeLabel(wrapper: Wrapper) {
  const id = input(wrapper).attributes('aria-activedescendant')
  return id ? document.getElementById(id)?.textContent?.trim() : undefined
}

async function key(wrapper: Wrapper, name: string, init: KeyboardEventInit = {}) {
  await input(wrapper).trigger('keydown', { key: name, ...init })
}

async function type(wrapper: Wrapper, value: string) {
  const field = input(wrapper)
  ;(field.element as HTMLInputElement).value = value
  await field.trigger('input')
}

function lastValue(wrapper: Wrapper) {
  return wrapper.emitted('update:modelValue')?.at(-1)?.[0]
}

afterEach(() => {
  // Each mount attaches to `document.body` and stays there until it is unmounted, and the
  // popover teleports to whichever `.popovers` host it finds. Leaving either behind lets one
  // test's options and comboboxes answer the next test's document-wide queries.
  mounted.forEach(w => w.unmount())
  mounted.length = 0
  removePopoverHosts()
})

describe('autocomplete keymap — closed', () => {
  it('opens on ArrowDown with the first enabled Option Active', async () => {
    const wrapper = mountAutocomplete()
    await key(wrapper, 'ArrowDown')
    expect(isOpen(wrapper)).toBe(true)
    expect(activeLabel(wrapper)).toBe('Alpha Strike')
  })

  it('opens on ArrowUp with the last enabled Option Active', async () => {
    const wrapper = mountAutocomplete()
    await key(wrapper, 'ArrowUp')
    expect(activeLabel(wrapper)).toBe('Echo Valley')
  })

  it('opens on Alt+ArrowDown with nothing Active', async () => {
    const wrapper = mountAutocomplete()
    await key(wrapper, 'ArrowDown', { altKey: true })
    expect(isOpen(wrapper)).toBe(true)
    expect(activeLabel(wrapper)).toBeUndefined()
  })

  it('opens on the Selected Option when one is set', async () => {
    const wrapper = mountAutocomplete({ modelValue: 'g4' })
    await key(wrapper, 'ArrowDown')
    expect(activeLabel(wrapper)).toBe('Dune Racer')
  })

  it('opens by typing, through the input event rather than a seeded keystroke', async () => {
    const wrapper = mountAutocomplete()
    await type(wrapper, 'b')
    expect(isOpen(wrapper)).toBe(true)
    expect(text(wrapper)).toBe('b')
  })
})

describe('autocomplete keymap — open', () => {
  it('steps and clamps at the ends', async () => {
    const wrapper = mountAutocomplete()
    await key(wrapper, 'ArrowDown')
    await key(wrapper, 'ArrowUp')
    expect(activeLabel(wrapper)).toBe('Alpha Strike')
  })

  it('skips a disabled Option', async () => {
    const wrapper = mountAutocomplete()
    await key(wrapper, 'ArrowDown')
    await key(wrapper, 'ArrowDown')
    await key(wrapper, 'ArrowDown')
    expect(activeLabel(wrapper)).toBe('Dune Racer')
  })

  it('jumps with PageDown, which is the only key that jumps the list', async () => {
    const wrapper = mountAutocomplete()
    await key(wrapper, 'ArrowDown')
    await key(wrapper, 'PageDown')
    expect(activeLabel(wrapper)).toBe('Echo Valley')
  })

  it('commits the Active Option on Enter and closes', async () => {
    const wrapper = mountAutocomplete()
    await key(wrapper, 'ArrowDown')
    await key(wrapper, 'Enter')
    expect(lastValue(wrapper)).toBe('g1')
    expect(text(wrapper)).toBe('Alpha Strike')
    expect(isOpen(wrapper)).toBe(false)
  })

  it('closes on Alt+ArrowUp without committing', async () => {
    const wrapper = mountAutocomplete()
    await key(wrapper, 'ArrowDown')
    await key(wrapper, 'ArrowUp', { altKey: true })
    expect(isOpen(wrapper)).toBe(false)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('closes on Tab without committing', async () => {
    const wrapper = mountAutocomplete()
    await key(wrapper, 'ArrowDown')
    await key(wrapper, 'Tab')
    expect(isOpen(wrapper)).toBe(false)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })
})

describe('autocomplete keymap — Home and End are caret keys', () => {
  it('does not move the Active Option on Home', async () => {
    const wrapper = mountAutocomplete()
    await key(wrapper, 'ArrowDown')
    await key(wrapper, 'ArrowDown')
    expect(activeLabel(wrapper)).toBe('Battle Chasm')
    await key(wrapper, 'Home')
    expect(activeLabel(wrapper)).toBe('Battle Chasm')
  })

  it('does not move the Active Option on End', async () => {
    const wrapper = mountAutocomplete()
    await key(wrapper, 'ArrowDown')
    await key(wrapper, 'End')
    expect(activeLabel(wrapper)).toBe('Alpha Strike')
  })

  it('leaves Home for the browser to handle', async () => {
    const wrapper = mountAutocomplete()
    await key(wrapper, 'ArrowDown')
    const event = new KeyboardEvent('keydown', { key: 'Home', cancelable: true, bubbles: true })
    input(wrapper).element.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
  })
})

describe('autocomplete keymap — Enter with no Active Option', () => {
  it('passes the key through so a form can submit', async () => {
    const wrapper = mountAutocomplete({ freeform: true })
    await type(wrapper, 'anything')
    expect(activeLabel(wrapper)).toBeUndefined()
    const event = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true, bubbles: true })
    input(wrapper).element.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
  })

  it('commits nothing', async () => {
    const wrapper = mountAutocomplete({ freeform: true })
    await type(wrapper, 'anything')
    await key(wrapper, 'Enter')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    expect(text(wrapper)).toBe('anything')
  })

  async function pressEnter(wrapper: Wrapper) {
    const event = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true, bubbles: true })
    input(wrapper).element.dispatchEvent(event)
    await nextTick()
    return event
  }

  it('does not submit a Dirty Query, which the form would not send', async () => {
    const wrapper = mountAutocomplete({ modelValue: 'g1' })
    await type(wrapper, 'zzz')
    expect((await pressEnter(wrapper)).defaultPrevented).toBe(true)
    await key(wrapper, 'Escape')
    expect(isOpen(wrapper)).toBe(false)
    expect((await pressEnter(wrapper)).defaultPrevented).toBe(true)
    // The Label is back, so the text says what the form sends.
    await key(wrapper, 'Escape')
    expect((await pressEnter(wrapper)).defaultPrevented).toBe(false)
  })

  it('submits an empty field', async () => {
    const wrapper = mountAutocomplete({ modelValue: 'g1' })
    await type(wrapper, '')
    expect((await pressEnter(wrapper)).defaultPrevented).toBe(false)
  })
})

describe('autocomplete keymap — Escape is two-stage', () => {
  it('dismisses the popup and leaves the text alone', async () => {
    const wrapper = mountAutocomplete({ modelValue: 'g1' })
    await type(wrapper, 'Fra')
    expect(isOpen(wrapper)).toBe(true)
    await key(wrapper, 'Escape')
    expect(isOpen(wrapper)).toBe(false)
    expect(text(wrapper)).toBe('Fra')
  })

  it('puts the Label back on the second press', async () => {
    const wrapper = mountAutocomplete({ modelValue: 'g1' })
    await type(wrapper, 'Fra')
    await key(wrapper, 'Escape')
    await key(wrapper, 'Escape')
    expect(text(wrapper)).toBe('Alpha Strike')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('keeps Freeform text on the second press', async () => {
    const wrapper = mountAutocomplete({ modelValue: 'g1', freeform: true })
    await type(wrapper, 'Fra')
    await key(wrapper, 'Escape')
    await key(wrapper, 'Escape')
    expect(text(wrapper)).toBe('Fra')
  })

  it.each([
    ['a clean closed field', { modelValue: 'g1' }],
    ['Freeform text', { freeform: true, query: 'my own text' }],
  ])('leaves %s to whatever encloses it', async (_name, props) => {
    // Nothing to undo, so a dialog behind the Autocomplete still sees the key.
    const wrapper = mountAutocomplete(props)
    const event = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true, bubbles: true })
    input(wrapper).element.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
  })
})

describe('autocomplete keymap — disabled', () => {
  it('ignores every key', async () => {
    const wrapper = mountAutocomplete({ disabled: true })
    await key(wrapper, 'ArrowDown')
    expect(isOpen(wrapper)).toBe(false)
  })
})

describe('autocomplete keymap — Apple list keys', () => {
  beforeEach(() => {
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel')
  })

  async function openList() {
    const wrapper = mountAutocomplete()
    ;(input(wrapper).element as HTMLInputElement).focus()
    await key(wrapper, 'ArrowDown')
    await nextTick()
    expect(isOpen(wrapper)).toBe(true)
    expect(activeLabel(wrapper)).toBe('Alpha Strike')
    return wrapper
  }

  it('moves one row with Ctrl+N and Ctrl+P', async () => {
    const wrapper = await openList()
    await key(wrapper, 'n', { ctrlKey: true })
    expect(activeLabel(wrapper)).toBe('Battle Chasm')
    await key(wrapper, 'p', { ctrlKey: true })
    expect(activeLabel(wrapper)).toBe('Alpha Strike')
  })

  it('jumps to the last Option with ⌘+ArrowDown while open', async () => {
    const wrapper = await openList()
    await key(wrapper, 'ArrowDown', { metaKey: true })
    expect(activeLabel(wrapper)).toBe('Echo Valley')
  })

  it.each([
    ['⌘+Shift+ArrowDown', { key: 'ArrowDown', metaKey: true, shiftKey: true }],
    ['Home', { key: 'Home' }],
  ])('leaves %s to the text field', async (_name, init) => {
    // ⌘+Shift+arrow selects text, and `Home` moves the caret. See ADR-0012.
    const wrapper = await openList()
    const event = new KeyboardEvent('keydown', { cancelable: true, bubbles: true, ...init })
    input(wrapper).element.dispatchEvent(event)
    await nextTick()
    expect(event.defaultPrevented).toBe(false)
    expect(activeLabel(wrapper)).toBe('Alpha Strike')
  })
})

describe('autocomplete keymap — IME composition', () => {
  it('leaves Enter to the IME and does not commit', async () => {
    const wrapper = mountAutocomplete()
    await key(wrapper, 'ArrowDown')
    await key(wrapper, 'Enter', { isComposing: true })
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    expect(isOpen(wrapper)).toBe(true)
  })

  it('leaves the arrows to the IME and does not move', async () => {
    const wrapper = mountAutocomplete()
    await key(wrapper, 'ArrowDown')
    await key(wrapper, 'ArrowDown', { isComposing: true })
    expect(activeLabel(wrapper)).toBe('Alpha Strike')
  })

  it('leaves Escape to the IME and stays open', async () => {
    const wrapper = mountAutocomplete()
    await key(wrapper, 'ArrowDown')
    await key(wrapper, 'Escape', { isComposing: true })
    expect(isOpen(wrapper)).toBe(true)
  })

  it('does not filter on a composition step, and filters once the composition ends', async () => {
    const wrapper = mountAutocomplete()
    const field = input(wrapper)
    ;(field.element as HTMLInputElement).value = 'Echo'
    field.element.dispatchEvent(new InputEvent('input', { isComposing: true, bubbles: true }))
    await nextTick()
    expect(isOpen(wrapper)).toBe(false)
    await field.trigger('compositionend')
    expect(isOpen(wrapper)).toBe(true)
    expect(activeLabel(wrapper)).toBe('Echo Valley')
  })

  it('keeps the text of a composition when the control renders during it', async () => {
    // The reply of a server search can arrive while the user composes the next word.
    const wrapper = mountAutocomplete()
    await type(wrapper, 'Echo')
    const field = input(wrapper)
    await field.trigger('compositionstart')
    ;(field.element as HTMLInputElement).value = 'Echo V'
    field.element.dispatchEvent(new InputEvent('input', { isComposing: true, bubbles: true }))
    await wrapper.setProps({ loading: true })
    expect(text(wrapper)).toBe('Echo V')
    expect(wrapper.emitted('search')).toEqual([['Echo']])
    await field.trigger('compositionend')
    expect(wrapper.emitted('search')).toEqual([['Echo'], ['Echo V']])
  })

  it('filters on a composition step on Android, where a keyboard can compose Latin text', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Android')
    const wrapper = mountAutocomplete()
    const field = input(wrapper)
    await field.trigger('compositionstart')
    ;(field.element as HTMLInputElement).value = 'Echo'
    field.element.dispatchEvent(new InputEvent('input', { isComposing: true, bubbles: true }))
    await nextTick()
    expect(activeLabel(wrapper)).toBe('Echo Valley')
    expect(wrapper.emitted('search')).toEqual([['Echo']])
    await field.trigger('compositionend')
    expect(wrapper.emitted('search')).toEqual([['Echo']])
  })

  describe.each(['Windows', 'Android'])('on %s, a choice or a clear during a composition', (platform) => {
    /** Types a step of a composition over the text of the field. The user then acts with the pointer. */
    async function composeStep(wrapper: Wrapper, value: string) {
      await input(wrapper).trigger('compositionstart')
      ;(input(wrapper).element as HTMLInputElement).value = value
      input(wrapper).element.dispatchEvent(new InputEvent('input', { isComposing: true, bubbles: true }))
      await nextTick()
    }

    async function clickOption(label: string) {
      const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(o => o.textContent?.trim() === label)
      option!.click()
      await nextTick()
    }

    beforeEach(() => {
      vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(platform)
    })

    it.each([{}, { freeform: true }])('keeps the chosen Option with %o', async (props) => {
      const wrapper = mountAutocomplete(props)
      await key(wrapper, 'ArrowDown')
      await composeStep(wrapper, 'Ech')
      await clickOption('Echo Valley')
      expect(text(wrapper)).toBe('Echo Valley')
      const searches = wrapper.emitted('search')
      await input(wrapper).trigger('compositionend')
      expect(text(wrapper)).toBe('Echo Valley')
      expect(lastValue(wrapper)).toBe('g5')
      expect(isOpen(wrapper)).toBe(false)
      expect(wrapper.emitted('search')).toEqual(searches)
    })

    it('shows the Label again after a choice of the Option that was selected before', async () => {
      const wrapper = mountAutocomplete({ modelValue: 'g5' })
      await key(wrapper, 'ArrowDown')
      await composeStep(wrapper, 'Ech')
      await clickOption('Echo Valley')
      expect(text(wrapper)).toBe('Echo Valley')
    })

    it('empties the field on a clear', async () => {
      const wrapper = mountAutocomplete({ modelValue: 'g5', clearable: true })
      await composeStep(wrapper, 'Ech')
      await wrapper.get('[data-slot="clear"]').trigger('click')
      expect(text(wrapper)).toBe('')
      await input(wrapper).trigger('compositionend')
      expect(text(wrapper)).toBe('')
      expect(lastValue(wrapper)).toBeNull()
    })
  })

  it('leaves Enter to the IME when Safari marks it only with key code 229', async () => {
    const wrapper = mountAutocomplete()
    await key(wrapper, 'ArrowDown')
    const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    Object.defineProperty(event, 'keyCode', { value: 229 })
    input(wrapper).element.dispatchEvent(event)
    await nextTick()
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    expect(isOpen(wrapper)).toBe(true)
  })

  it('keeps the Value through a composition step', async () => {
    const wrapper = mountAutocomplete({ modelValue: 'g4' })
    const field = input(wrapper)
    ;(field.element as HTMLInputElement).value = 'Ech'
    field.element.dispatchEvent(new InputEvent('input', { isComposing: true, bubbles: true }))
    await nextTick()
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('searches one time when Safari sends the confirmed text twice', async () => {
    const wrapper = mountAutocomplete({ modelValue: 'g4' })
    const field = input(wrapper)
    ;(field.element as HTMLInputElement).value = 'Echo'
    await field.trigger('compositionend')
    field.element.dispatchEvent(new InputEvent('input', { isComposing: false, bubbles: true }))
    await nextTick()
    expect(wrapper.emitted('search')).toEqual([['Echo']])
    expect(text(wrapper)).toBe('Echo')
  })
})
