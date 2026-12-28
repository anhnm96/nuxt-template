import { mount } from '@vue/test-utils'
import { h } from 'vue'
import { realClickOutside } from '../../../../tests/utils/clickOutside'
import { mountGlobal } from '../../../../tests/utils/mountGlobal'
import { addPopoverHost, removePopoverHosts } from '../../../../tests/utils/popoverHost'
import Autocomplete from './Autocomplete.vue'

/**
 * When the Value changes, and everything derived from it: Dirty Query, Last Commit, Abandon, clear.
 * See ADR-0012 — these are the rules every exit path shares.
 */

interface Game { gameId: string, gameName: string }

const games: Game[] = [
  { gameId: 'g1', gameName: 'Alpha Strike' },
  { gameId: 'g2', gameName: 'Battle Chasm' },
  { gameId: 'g4', gameName: 'Dune Racer' },
]

/** Everything mounted in this file, so `afterEach` can take it back out of the document. */
const mounted: { unmount: () => void }[] = []

function mountAutocomplete(props: Record<string, any> = {}) {
  addPopoverHost()
  const wrapper = mount(Autocomplete, {
    props: { items: games, itemLabel: 'gameName', itemValue: 'gameId', ...props },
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

function value(wrapper: Wrapper) {
  return (input(wrapper).element as HTMLInputElement).value
}

async function type(wrapper: Wrapper, text: string) {
  const field = input(wrapper)
  ;(field.element as HTMLInputElement).value = text
  await field.trigger('input')
}

/** Picks the first Visible Option by clicking it, as a mouse user would. */
async function clickOption(label: string) {
  const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')]
    .find(o => o.textContent?.trim() === label)
  option!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  await nextTick()
}

/** Moves the focus out of the field, as a click on the page does. */
async function leave(wrapper: Wrapper) {
  const field = input(wrapper).element as HTMLInputElement
  field.focus()
  field.blur()
  // The control waits for one task, because the focus can come back at once.
  await sleep()
}

/** The last Value the component emitted, or `undefined` if it never emitted one. */
function lastValue(wrapper: Wrapper) {
  const emitted = wrapper.emitted('update:modelValue')
  return emitted?.at(-1)?.[0]
}

afterEach(() => {
  // Each mount attaches to `document.body` and stays there until it is unmounted, and the
  // popover teleports to whichever `.popovers` host it finds. Leaving either behind lets one
  // test's options and comboboxes answer the next test's document-wide queries.
  mounted.forEach(w => w.unmount())
  mounted.length = 0
  removePopoverHosts()
})

describe('autocomplete — the Value and the text', () => {
  it('sets both models when an Option is committed', async () => {
    const wrapper = mountAutocomplete()
    await type(wrapper, 'Dune')
    await clickOption('Dune Racer')
    expect(lastValue(wrapper)).toBe('g4')
    expect(value(wrapper)).toBe('Dune Racer')
  })

  it('keeps the Value while the user edits a part of the text', async () => {
    const wrapper = mountAutocomplete({ modelValue: 'g1' })
    expect(value(wrapper)).toBe('Alpha Strike')
    await type(wrapper, 'Alpha Strik')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    expect(value(wrapper)).toBe('Alpha Strik')
  })

  it('clears the Value one time when the user empties the text', async () => {
    const wrapper = mountAutocomplete({ modelValue: 'g1' })
    await type(wrapper, 'A')
    await type(wrapper, '')
    expect(wrapper.emitted('update:modelValue')).toEqual([[null]])
  })

  it('clears the Value on the first edit in Freeform, where the text is the value', async () => {
    const wrapper = mountAutocomplete({ modelValue: 'g1', freeform: true })
    await type(wrapper, 'Alpha Strik')
    expect(wrapper.emitted('update:modelValue')).toEqual([[null]])
  })

  it('emits nothing when there is no Value to clear', async () => {
    const wrapper = mountAutocomplete()
    await type(wrapper, 'Al')
    await type(wrapper, '')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('emits nothing when the user chooses the same Option again', async () => {
    const wrapper = mountAutocomplete({ modelValue: 'g1' })
    await type(wrapper, 'Alph')
    await clickOption('Alpha Strike')
    expect(value(wrapper)).toBe('Alpha Strike')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('narrows the list by the edited text, and still marks the Selected Option', async () => {
    const wrapper = mountAutocomplete({ modelValue: 'g1' })
    const options = () => [...document.querySelectorAll('[role="option"]')]
    await type(wrapper, 'Alph')
    expect(options().map(option => option.textContent?.trim())).toEqual(['Alpha Strike'])
    expect(options()[0]!.getAttribute('aria-selected')).toBe('true')
    // A full Label that the user types is a search too, also the Label of the Value.
    await type(wrapper, 'Alpha Strike')
    expect(options()).toHaveLength(1)
  })

  it('keeps the edited text when new `items` hold the Value again', async () => {
    const wrapper = mountAutocomplete({ modelValue: 'g1' })
    await type(wrapper, 'Alph')
    await wrapper.setProps({ items: games.map(game => ({ ...game })) })
    expect(value(wrapper)).toBe('Alph')
  })

  it('does not select the text when the first keystroke opens a filled field', async () => {
    // The next keystroke would replace the first one.
    const wrapper = mountAutocomplete({ modelValue: 'g1' })
    const selected = () => {
      const { value, selectionStart, selectionEnd } = input(wrapper).element as HTMLInputElement
      return value.slice(selectionStart!, selectionEnd!)
    }
    await type(wrapper, 'Alph')
    await nextTick()
    expect(selected()).toBe('')

    await leave(wrapper)
    await input(wrapper).trigger('click')
    await nextTick()
    expect(selected()).toBe('Alpha Strike')
  })

  it('re-echoes the Label when the parent changes the Value', async () => {
    const wrapper = mountAutocomplete({ modelValue: 'g1' })
    await wrapper.setProps({ modelValue: 'g2' })
    expect(value(wrapper)).toBe('Battle Chasm')
  })
})

describe('autocomplete — Abandon', () => {
  // A consumer acts on each Value it gets: in most forms, a new country clears its city.
  it('puts the Label back and emits no Value', async () => {
    const wrapper = mountAutocomplete({ modelValue: 'g1' })
    await type(wrapper, 'Alph')
    await leave(wrapper)
    expect(value(wrapper)).toBe('Alpha Strike')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('keeps the text in Freeform instead of restoring', async () => {
    const wrapper = mountAutocomplete({ modelValue: 'g1', freeform: true })
    await type(wrapper, 'Something else')
    await leave(wrapper)
    expect(value(wrapper)).toBe('Something else')
    expect(lastValue(wrapper)).toBeNull()
  })

  it('treats an empty Query as an intentional clear, never as a slip', async () => {
    // Select-all then Delete is the keyboard path to clearing. Restoring over it would mean
    // the field had no "off".
    const wrapper = mountAutocomplete({ modelValue: 'g1' })
    await type(wrapper, '')
    await leave(wrapper)
    expect(value(wrapper)).toBe('')
    expect(lastValue(wrapper)).toBeNull()
  })

  it('does not bring back a Value that an empty Query cleared', async () => {
    const wrapper = mountAutocomplete({ modelValue: 'g1' })
    await type(wrapper, '')
    await leave(wrapper)
    await type(wrapper, 'zzz')
    await leave(wrapper)
    expect(value(wrapper)).toBe('')
    expect(lastValue(wrapper)).toBeNull()
  })

  it('empties a Dirty Query that never had a Last Commit', async () => {
    const wrapper = mountAutocomplete()
    await type(wrapper, 'zzz')
    await leave(wrapper)
    expect(value(wrapper)).toBe('')
  })

  it('leaves a coherent field alone', async () => {
    const wrapper = mountAutocomplete({ modelValue: 'g2' })
    await leave(wrapper)
    expect(value(wrapper)).toBe('Battle Chasm')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })
})

describe('autocomplete — clearing', () => {
  it('empties both models', async () => {
    const wrapper = mountAutocomplete({ modelValue: 'g1', clearable: true })
    await wrapper.get('[data-slot="clear"]').trigger('click')
    expect(lastValue(wrapper)).toBeNull()
    expect(value(wrapper)).toBe('')
  })

  it.each(['the clear button', 'the keyboard'])('puts the Label back when the parent refuses a clear with %s', async (way) => {
    const wrapper = mountAutocomplete({ 'modelValue': 'g1', 'clearable': true, 'onUpdate:modelValue': () => {} })
    if (way === 'the keyboard') await type(wrapper, '')
    else await wrapper.get('[data-slot="clear"]').trigger('click')
    // The user can type a new search first, so the text stays empty while the field has the focus.
    expect(value(wrapper)).toBe('')
    await leave(wrapper)
    expect(value(wrapper)).toBe('Alpha Strike')
  })

  it('stays empty when the parent takes the clear after the user left', async () => {
    const wrapper = mountAutocomplete({ 'modelValue': 'g1', 'clearable': true, 'onUpdate:modelValue': () => {} })
    await wrapper.get('[data-slot="clear"]').trigger('click')
    await leave(wrapper)
    await wrapper.setProps({ modelValue: null })
    expect(value(wrapper)).toBe('')
  })

  it('discards the Last Commit, so the next Abandon cannot undo it', async () => {
    const wrapper = mountAutocomplete({ modelValue: 'g1', clearable: true })
    await wrapper.get('[data-slot="clear"]').trigger('click')
    await type(wrapper, 'zz')
    await leave(wrapper)
    expect(value(wrapper)).toBe('')
  })

  it('offers the clear button for Freeform text with no Value', async () => {
    const wrapper = mountAutocomplete({ freeform: true, clearable: true })
    await type(wrapper, 'custom')
    expect(wrapper.find('[data-slot="clear"]').exists()).toBe(true)
  })
})

describe('autocomplete — opening a filled field', () => {
  it('makes the selected Option Active', async () => {
    const wrapper = mountAutocomplete({ modelValue: 'g2' })
    await input(wrapper).trigger('keydown', { key: 'ArrowDown' })
    const id = input(wrapper).attributes('aria-activedescendant')
    expect(document.getElementById(id!)?.textContent?.trim()).toBe('Battle Chasm')
  })

  it('leaves no Active Option when the chevron opens an empty field', async () => {
    // Browsing is not navigating: `Enter` must still mean "use my text".
    const wrapper = mountAutocomplete()
    await wrapper.get('[data-slot="autocomplete-toggle"]').trigger('click')
    expect(input(wrapper).attributes('aria-activedescendant')).toBeUndefined()
  })

  it('closes on a second chevron click', async () => {
    const wrapper = mountAutocomplete()
    const toggle = wrapper.get('[data-slot="autocomplete-toggle"]')
    await toggle.trigger('click')
    expect(input(wrapper).attributes('aria-expanded')).toBe('true')
    await toggle.trigger('click')
    expect(input(wrapper).attributes('aria-expanded')).toBe('false')
  })
})

describe('autocomplete — auto-highlight', () => {
  function activeLabel(wrapper: Wrapper) {
    const id = input(wrapper).attributes('aria-activedescendant')
    return id ? document.getElementById(id)?.textContent?.trim() : undefined
  }

  it('highlights the first prefix match by default', async () => {
    const wrapper = mountAutocomplete()
    await type(wrapper, 'Al')
    expect(activeLabel(wrapper)).toBe('Alpha Strike')
  })

  it('highlights nothing when the match is only a substring', async () => {
    // `Chasm` contains `has`, but nothing starts with it — so `Enter` means "use my text".
    const wrapper = mountAutocomplete()
    await type(wrapper, 'has')
    expect(activeLabel(wrapper)).toBeUndefined()
  })

  it('reads the new text and its matches when the parent holds the Query', async () => {
    // The parent gives the new text back only when it renders, so the old one is still there until then.
    const wrapper: Wrapper = mountAutocomplete({
      'items': [{ gameId: 'a', gameName: 'Abc' }, { gameId: 'b', gameName: 'Bac' }],
      'query': '',
      'onUpdate:query': (query: string) => wrapper.setProps({ query }),
    })
    await type(wrapper, 'bac')
    expect(activeLabel(wrapper)).toBe('Bac')
    // The first match is now `Abc`, which does not start with the text.
    await type(wrapper, 'b')
    expect(activeLabel(wrapper)).toBeUndefined()

    await type(wrapper, 'bac')
    // `Bac` still matches, and does not start with this text either.
    await type(wrapper, 'ac')
    expect(activeLabel(wrapper)).toBeUndefined()
  })

  it('is off by default in Freeform', async () => {
    const wrapper = mountAutocomplete({ freeform: true })
    await type(wrapper, 'Al')
    expect(activeLabel(wrapper)).toBeUndefined()
  })

  it('can be turned back on in Freeform', async () => {
    const wrapper = mountAutocomplete({ freeform: true, autoHighlight: true })
    await type(wrapper, 'Al')
    expect(activeLabel(wrapper)).toBe('Alpha Strike')
  })

  it('can be turned off outside Freeform', async () => {
    const wrapper = mountAutocomplete({ autoHighlight: false })
    await type(wrapper, 'Al')
    expect(activeLabel(wrapper)).toBeUndefined()
  })

  it('scrolls the list to the highlight, and to the top when a new Query highlights nothing', async () => {
    const many = Array.from({ length: 50 }, (_, i) => ({ gameId: `m${i}`, gameName: `Game ${i}` }))
    const wrapper = mountAutocomplete({ items: many })
    await input(wrapper).trigger('click')
    const list = document.querySelector<HTMLElement>('[role="listbox"]')!

    list.scrollTop = 900
    await type(wrapper, 'Game')
    await nextTick()
    expect(activeLabel(wrapper)).toBe('Game 0')
    expect(list.scrollTop).toBe(0)

    list.scrollTop = 900
    await type(wrapper, 'ame')
    await nextTick()
    expect(activeLabel(wrapper)).toBeUndefined()
    expect(list.scrollTop).toBe(0)
  })

  it('stays where the user scrolled when a page arrives in a list that they only browse', async () => {
    const games = (count: number) => Array.from({ length: count }, (_, i) => ({ gameId: `m${i}`, gameName: `Game ${i}` }))
    const wrapper = mountAutocomplete({ items: games(50) })
    await type(wrapper, 'Ga')
    await input(wrapper).trigger('keydown', { key: 'Escape' })
    await input(wrapper).trigger('click')
    const list = document.querySelector<HTMLElement>('[role="listbox"]')!
    list.scrollTop = 900
    await wrapper.setProps({ items: games(100) })
    await nextTick()
    expect(document.querySelectorAll('[role="option"]')).toHaveLength(100)
    expect(activeLabel(wrapper)).toBeUndefined()
    expect(list.scrollTop).toBe(900)
  })

  it('tells an absent prop apart from an explicit false', () => {
    /**
     * Load-bearing, like ADR-0003's `multiple: ''` case. A `boolean` prop compiles to
     * `type: Boolean`, and Vue casts an absent one to `false` unless the props object
     * carries a `default` key — which would collapse "not set" into "off" and make the
     * `!freeform` default unreachable. Nothing else fails when that regresses: the
     * component merely stops highlighting, which reads as a missing feature.
     */
    const wrapper = mountAutocomplete()
    expect(wrapper.props('autoHighlight')).toBeUndefined()
  })

  it('applies once server-filtered items arrive after the keystroke', async () => {
    const wrapper = mountAutocomplete({ items: [], externalFilter: true })
    await type(wrapper, 'Al')
    expect(activeLabel(wrapper)).toBeUndefined()
    await wrapper.setProps({ items: games })
    expect(activeLabel(wrapper)).toBe('Alpha Strike')
  })
})

describe('autocomplete — closing', () => {
  /**
   * Focus never enters the Popover, so its restore never runs. A click on empty page space
   * leaves focus on `<body>`, not back in the input that the user just left.
   */
  it('does not pull focus back to the input after a click elsewhere', async () => {
    addPopoverHost()
    const wrapper = mount(Autocomplete, {
      props: { items: games, itemLabel: 'gameName', itemValue: 'gameId' },
      attachTo: document.body,
      global: mountGlobal({ clickOutside: realClickOutside() }),
    })
    mounted.push(wrapper)
    const field = input(wrapper).element as HTMLInputElement
    field.focus()
    await type(wrapper, 'a')
    await new Promise(resolve => requestAnimationFrame(resolve)) // click-outside attaches a frame later

    field.blur()
    document.body.click()
    await nextTick()
    await new Promise(resolve => setTimeout(resolve, 10)) // a restore would run on a timer
    expect(input(wrapper).attributes('aria-expanded')).toBe('false')
    expect(document.activeElement).not.toBe(field)
  })

  /** This one reads the resolved Popover: the `clickOutside` directive is stubbed out above. */
  it('keeps click-outside dismissal despite driving its own opening', () => {
    const surface = mountAutocomplete().findComponent({ name: 'PopoverSurface' })
    expect(surface.props('popover').dismissOnClickOutside.value).toBe(true)
  })

  /**
   * The control is the Popover's reference, so click-outside treats it as inside. This one
   * mounts the real directive: a click that places the caret must not close the list.
   */
  it('stays open on a click in the input, and closes on a click elsewhere', async () => {
    addPopoverHost()
    const wrapper = mount(Autocomplete, {
      props: { items: games, itemLabel: 'gameName', itemValue: 'gameId' },
      attachTo: document.body,
      global: mountGlobal({ clickOutside: realClickOutside() }),
    })
    mounted.push(wrapper)
    await type(wrapper, 'a')
    expect(input(wrapper).attributes('aria-expanded')).toBe('true')
    // Click-outside attaches its listener one frame after the list mounts.
    await new Promise(resolve => requestAnimationFrame(resolve))

    await input(wrapper).trigger('click')
    expect(input(wrapper).attributes('aria-expanded')).toBe('true')

    document.body.click()
    await nextTick()
    expect(input(wrapper).attributes('aria-expanded')).toBe('false')
  })

  it('closes on blur before Abandon runs', async () => {
    /**
     * Blur fires on `mousedown` and click-outside on `click`, so Abandon would otherwise
     * restore the Last Commit while the popup was still open — flipping the list from
     * "No results" to every Option in the gap between the two events.
     */
    const wrapper = mountAutocomplete({ modelValue: 'g1' })
    await type(wrapper, 'zzz')
    expect(input(wrapper).attributes('aria-expanded')).toBe('true')
    await leave(wrapper)
    expect(input(wrapper).attributes('aria-expanded')).toBe('false')
    expect(value(wrapper)).toBe('Alpha Strike')
  })
})

describe('autocomplete — Abandon with an unresolved Value', () => {
  /**
   * A Value set before its Items arrive has no Label, and the field looks empty for that whole
   * window. The consumer loaded `items` asynchronously, which is a supported shape, so a stray
   * keystroke inside the window must not destroy the Value.
   */
  it('goes back to empty and keeps a Value whose Item never arrived', async () => {
    const wrapper = mountAutocomplete({ items: [], modelValue: 'g1', loading: true })
    expect(value(wrapper)).toBe('')

    await type(wrapper, 'x')
    await leave(wrapper)
    // Nothing knows the Label yet, so the field goes back to exactly where it was.
    expect(value(wrapper)).toBe('')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('labels the Value once the Items land', async () => {
    const wrapper = mountAutocomplete({ items: [], modelValue: 'g1', loading: true })
    await type(wrapper, 'x')
    await leave(wrapper)

    await wrapper.setProps({ items: games, loading: false })
    expect(value(wrapper)).toBe('Alpha Strike')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('does not label it over an edit, and labels it when the user leaves', async () => {
    const wrapper = mountAutocomplete({ items: [], modelValue: 'g1', loading: true })
    await type(wrapper, 'x')
    await wrapper.setProps({ items: games, loading: false })
    expect(value(wrapper)).toBe('x')
    await leave(wrapper)
    expect(value(wrapper)).toBe('Alpha Strike')
  })

  it('prefers the resolved Option when there is one', async () => {
    const wrapper = mountAutocomplete({ modelValue: 'g1' })
    await type(wrapper, 'zz')
    await leave(wrapper)
    expect(value(wrapper)).toBe('Alpha Strike')
  })

  it('does not restore in Freeform, where the text is the value', async () => {
    const wrapper = mountAutocomplete({ items: [], modelValue: 'g1', loading: true, freeform: true })
    await type(wrapper, 'my own text')
    await leave(wrapper)
    expect(value(wrapper)).toBe('my own text')
    expect(lastValue(wrapper)).toBeNull()
  })

  it('does not restore after an empty Query cleared the field', async () => {
    const wrapper = mountAutocomplete({ items: [], modelValue: 'g1', loading: true })
    await type(wrapper, '')
    await leave(wrapper)
    await type(wrapper, 'x')
    await leave(wrapper)
    expect(lastValue(wrapper)).toBeNull()
  })

  it('does not restore after the clear button emptied the field', async () => {
    const wrapper = mountAutocomplete({ items: [], modelValue: 'g1', loading: true, clearable: true })
    await wrapper.get('[data-slot="clear"]').trigger('click')
    await type(wrapper, 'x')
    await leave(wrapper)
    expect(lastValue(wrapper)).toBeNull()
    expect(value(wrapper)).toBe('')
  })
})

describe('autocomplete — the parent clears the Value', () => {
  it('clears the Query with it', async () => {
    // Leaving the Label behind would show a filled field over an empty model.
    const wrapper = mountAutocomplete({ modelValue: 'g1' })
    expect(value(wrapper)).toBe('Alpha Strike')
    await wrapper.setProps({ modelValue: null })
    expect(value(wrapper)).toBe('')
  })

  it('does not restore the Value the parent cleared', async () => {
    // The stale Label made this a Dirty Query, so Abandon used to undo the parent's reset.
    const wrapper = mountAutocomplete({ modelValue: 'g1' })
    await wrapper.setProps({ modelValue: null })
    await leave(wrapper)
    expect(lastValue(wrapper)).toBeUndefined()
    expect(value(wrapper)).toBe('')
  })

  it('does not restore it after the user types again either', async () => {
    const wrapper = mountAutocomplete({ modelValue: 'g1' })
    await wrapper.setProps({ modelValue: null })
    await type(wrapper, 'zz')
    await leave(wrapper)
    expect(lastValue(wrapper)).toBeUndefined()
    expect(value(wrapper)).toBe('')
  })

  it('does not restore an Option from a dataset that was swapped out', async () => {
    const other = [{ gameId: 'x1', gameName: 'Xenon Rally' }]
    const wrapper = mountAutocomplete({ modelValue: 'g1' })
    // A dependent field: the parent swaps the list and resets the model together.
    await wrapper.setProps({ items: other, modelValue: null })
    expect(value(wrapper)).toBe('')
    await type(wrapper, 'Xen')
    await leave(wrapper)
    expect(lastValue(wrapper)).toBeUndefined()
  })

  it('leaves a Query the user is already editing alone', async () => {
    // The model is null before and after, so there is no transition and nothing to repair.
    const wrapper = mountAutocomplete()
    await type(wrapper, 'half typed')
    await wrapper.setProps({ modelValue: null })
    expect(value(wrapper)).toBe('half typed')
  })

  it('does not wipe a restored Query that never had a Value', async () => {
    // Freeform state restored from a draft: query set, model null from the start.
    const wrapper = mountAutocomplete({ freeform: true, query: 'my own text' })
    expect(value(wrapper)).toBe('my own text')
  })

  it('clears an edit with it', async () => {
    const wrapper = mountAutocomplete({ modelValue: 'g1' })
    await type(wrapper, 'Alph')
    await wrapper.setProps({ modelValue: null })
    expect(value(wrapper)).toBe('')
    await leave(wrapper)
    expect(value(wrapper)).toBe('')
  })

  // With `itemKey` beside `itemValue`, a Value gets its Key from `items`, and has none without its Item.
  it.each([undefined, 'gameName'])('still puts the Label back across an externalFilter search that replaced items, with `itemKey: %s`', async (itemKey) => {
    // `items` is the current results, not the dataset — a Last Commit missing from them is
    // normal here and must not be mistaken for a swapped dataset.
    const wrapper = mountAutocomplete({ externalFilter: true, modelValue: 'g1', itemKey })
    expect(value(wrapper)).toBe('Alpha Strike')
    await type(wrapper, 'dun')
    await wrapper.setProps({ items: [games[2]!] })
    await leave(wrapper)
    expect(value(wrapper)).toBe('Alpha Strike')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('does the same for an object Value, which a `ref` of the page gives back as a proxy', async () => {
    const rows = games.map(game => ({ ...game, code: { id: game.gameId } }))
    const model = ref<unknown>(null)
    const items = shallowRef(rows)
    addPopoverHost()
    // Vue Test Utils makes its `props` reactive, Items included, so only a parent component shows this.
    const wrapper = mount(() => h(Autocomplete as any, {
      'items': items.value,
      'itemLabel': 'gameName',
      'itemKey': 'gameId',
      'itemValue': 'code',
      'externalFilter': true,
      'modelValue': model.value,
      'onUpdate:modelValue': (next: unknown) => (model.value = next),
    }), { attachTo: document.body, global: mountGlobal() }) as unknown as Wrapper
    mounted.push(wrapper)
    await type(wrapper, 'Alpha')
    await clickOption('Alpha Strike')
    await type(wrapper, 'Dune')
    items.value = [rows[2]!]
    await nextTick()
    await leave(wrapper)
    expect(model.value).toEqual({ id: 'g1' })
    expect(value(wrapper)).toBe('Alpha Strike')
  })
})

describe('autocomplete — the parent does not keep a choice', () => {
  /** A bound `v-model` whose handler does not write the Value back, or resets it in the same tick. */
  function mountRefusing(props: Record<string, any> = {}) {
    const chosen: unknown[] = []
    const wrapper = mountAutocomplete({ 'modelValue': null, 'onUpdate:modelValue': (value: unknown) => chosen.push(value), ...props })
    return { wrapper, chosen }
  }

  async function choose(wrapper: Wrapper, text: string, label: string) {
    await type(wrapper, text)
    await clickOption(label)
    await nextTick()
  }

  it('empties the text, so a page can add each choice to a list', async () => {
    const { wrapper, chosen } = mountRefusing()
    await choose(wrapper, 'Dune', 'Dune Racer')
    expect(chosen).toEqual(['g4'])
    expect(value(wrapper)).toBe('')

    // With the Label still there, `Enter` would not submit the form.
    const enter = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true, bubbles: true })
    input(wrapper).element.dispatchEvent(enter)
    expect(enter.defaultPrevented).toBe(false)
    await leave(wrapper)
    expect(value(wrapper)).toBe('')
  })

  it('empties the text when the parent clears an older Value for the choice', async () => {
    const wrapper: Wrapper = mountAutocomplete({
      'modelValue': 'g1',
      'onUpdate:modelValue': () => wrapper.setProps({ modelValue: null }),
    })
    await choose(wrapper, 'Dune', 'Dune Racer')
    expect(value(wrapper)).toBe('')
  })

  it('shows the Label of the Value that stays, also when a search replaced its Item', async () => {
    const { wrapper } = mountRefusing({ modelValue: 'g1', externalFilter: true })
    await type(wrapper, 'Dune')
    await wrapper.setProps({ items: [games[2]!] })
    await clickOption('Dune Racer')
    await nextTick()
    expect(value(wrapper)).toBe('Alpha Strike')
  })

  it('shows the new Label when the parent takes the Value later', async () => {
    const { wrapper } = mountRefusing({ modelValue: 'g1' })
    await choose(wrapper, 'Dune', 'Dune Racer')
    await wrapper.setProps({ modelValue: 'g4' })
    expect(value(wrapper)).toBe('Dune Racer')
  })
})

describe('autocomplete — the parent sets another Value', () => {
  it('ends the edit and shows the new Label', async () => {
    const wrapper = mountAutocomplete({ modelValue: 'g1' })
    await type(wrapper, 'Alph')
    await wrapper.setProps({ modelValue: 'g2' })
    expect(value(wrapper)).toBe('Battle Chasm')
    // The text is a Label again, so the list shows every Option.
    expect(document.querySelectorAll('[role="option"]')).toHaveLength(games.length)
    await leave(wrapper)
    expect(value(wrapper)).toBe('Battle Chasm')
  })

  it('does not take an equal object for another Value', async () => {
    // A parent that builds the object in its template gives a new one on each render.
    const wrapper = mountAutocomplete({ itemValue: undefined, itemKey: 'gameId', modelValue: { ...games[0]! } })
    await type(wrapper, 'Alph')
    await wrapper.setProps({ modelValue: { ...games[0]! } })
    expect(value(wrapper)).toBe('Alph')
  })

  it.each([false, true])('shows no text for a Value with no Item, and not the Label of the old one, with an edit: %s', async (isEdited) => {
    const wrapper = mountAutocomplete({ modelValue: 'g1' })
    if (isEdited) await type(wrapper, 'Alph')
    await wrapper.setProps({ modelValue: 'unknown' })
    expect(value(wrapper)).toBe('')
    await type(wrapper, 'x')
    await leave(wrapper)
    expect(value(wrapper)).toBe('')
  })
})

describe('autocomplete — the text changes together with the Value', () => {
  it('keeps a text that the parent gives with the Value', async () => {
    // A draft that a Freeform field opens again.
    const wrapper: Wrapper = mountAutocomplete({
      'freeform': true,
      'modelValue': 'g1',
      'query': 'Alpha Strike',
      'onUpdate:query': (query: string) => wrapper.setProps({ query }),
    })
    await wrapper.setProps({ modelValue: null, query: 'my own text' })
    expect(value(wrapper)).toBe('my own text')
  })

  it('keeps an edit that makes the parent clear the Value', async () => {
    const wrapper: Wrapper = mountAutocomplete({
      modelValue: 'g1',
      onSearch: () => wrapper.setProps({ modelValue: null }),
    })
    await type(wrapper, 'Alph')
    expect(value(wrapper)).toBe('Alph')
  })
})

describe('autocomplete — `search`', () => {
  it('fires for each edit, with the text without the spaces around it', async () => {
    const wrapper = mountAutocomplete({ modelValue: 'g1' })
    await type(wrapper, 'Du')
    await type(wrapper, ' Du ')
    await type(wrapper, 'Dun')
    await type(wrapper, '')
    expect(wrapper.emitted('search')).toEqual([['Du'], ['Dun'], ['']])
  })

  it('does not fire for a Label that the component writes', async () => {
    const wrapper = mountAutocomplete({ modelValue: 'g1' })
    await wrapper.setProps({ modelValue: 'g2' })
    await type(wrapper, 'Du')
    await clickOption('Dune Racer')
    await type(wrapper, 'zz')
    await leave(wrapper)
    await wrapper.setProps({ modelValue: null })
    expect(wrapper.emitted('search')).toEqual([['Du'], ['zz']])
  })

  it('fires for the clear button, which empties the text', async () => {
    const wrapper = mountAutocomplete({ modelValue: 'g1', clearable: true })
    await wrapper.get('[data-slot="clear"]').trigger('click')
    expect(wrapper.emitted('search')).toEqual([['']])
  })
})

describe('autocomplete — `focus` and `blur`', () => {
  it('fires each one time for a visit, and `blur` after Abandon', async () => {
    let queryAtBlur: unknown
    const wrapper = mountAutocomplete({
      modelValue: 'g1',
      clearable: true,
      onBlur: () => (queryAtBlur = wrapper.emitted('update:query')?.at(-1)?.[0]),
    })
    const field = input(wrapper).element as HTMLInputElement
    field.focus()
    await type(wrapper, 'Alph')
    expect(wrapper.emitted('focus')).toHaveLength(1)
    expect(wrapper.emitted('blur')).toBeUndefined()

    await leave(wrapper)
    expect(wrapper.emitted('focus')).toHaveLength(1)
    expect(wrapper.emitted('blur')).toHaveLength(1)
    expect(queryAtBlur).toBe('Alpha Strike')
  })

  it('keeps the edit and the popup when the user switches to another window', async () => {
    const wrapper = mountAutocomplete({ modelValue: 'g1' })
    const field = input(wrapper).element as HTMLInputElement
    field.focus()
    await type(wrapper, 'Alph')
    // The input loses the focus, and stays the focused element of its document.
    field.dispatchEvent(new FocusEvent('blur'))
    field.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    await sleep()
    expect(value(wrapper)).toBe('Alph')
    expect(input(wrapper).attributes('aria-expanded')).toBe('true')
    expect(wrapper.emitted('blur')).toBeUndefined()

    // The user comes back, and leaves the field for real.
    await leave(wrapper)
    expect(value(wrapper)).toBe('Alpha Strike')
  })
})
