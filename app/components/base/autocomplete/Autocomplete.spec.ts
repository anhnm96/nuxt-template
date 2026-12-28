import { mount } from '@vue/test-utils'
import { mountGlobal } from '../../../../tests/utils/mountGlobal'
import { addPopoverHost, removePopoverHosts } from '../../../../tests/utils/popoverHost'
import Autocomplete from './Autocomplete.vue'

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

/** The popover teleports to `.popovers`; give it somewhere to land. */
function mountAutocomplete(props: Record<string, any> = {}, attrs: Record<string, any> = {}) {
  addPopoverHost()
  const wrapper = mount(Autocomplete, {
    props: { items: games, itemLabel: 'gameName', itemValue: 'gameId', ...props },
    attrs,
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

function optionLabels() {
  return [...document.querySelectorAll('[role="option"]')].map(o => o.textContent?.trim())
}

/** Types into the input the way a browser does: set the value, then fire `input`. */
async function type(wrapper: Wrapper, value: string) {
  const field = input(wrapper)
  ;(field.element as HTMLInputElement).value = value
  await field.trigger('input')
}

afterEach(() => {
  // Each mount attaches to `document.body` and stays there until it is unmounted, and the
  // popover teleports to whichever `.popovers` host it finds. Leaving either behind lets one
  // test's options and comboboxes answer the next test's document-wide queries.
  mounted.forEach(w => w.unmount())
  mounted.length = 0
  removePopoverHosts()
})

describe('autocomplete — the Query', () => {
  it('echoes the Label of a Value supplied by the parent', () => {
    const wrapper = mountAutocomplete({ modelValue: 'g5' })
    expect((input(wrapper).element as HTMLInputElement).value).toBe('Echo Valley')
  })

  it('echoes a Label that only resolves once `items` arrive', async () => {
    const wrapper = mountAutocomplete({ items: [], modelValue: 'g2' })
    expect((input(wrapper).element as HTMLInputElement).value).toBe('')
    await wrapper.setProps({ items: games })
    expect((input(wrapper).element as HTMLInputElement).value).toBe('Battle Chasm')
  })

  it('survives the popup closing, unlike a Select Search Query', async () => {
    const wrapper = mountAutocomplete({ freeform: true })
    await type(wrapper, 'zzz')
    await input(wrapper).trigger('keydown', { key: 'Escape' })
    expect((input(wrapper).element as HTMLInputElement).value).toBe('zzz')
  })

  it('is emitted on every keystroke, undebounced', async () => {
    const wrapper = mountAutocomplete()
    await type(wrapper, 'A')
    await type(wrapper, 'Al')
    expect(wrapper.emitted('update:query')).toEqual([['A'], ['Al']])
  })
})

describe('autocomplete — filtering', () => {
  it('narrows by a case-insensitive substring of the Label', async () => {
    const wrapper = mountAutocomplete()
    await type(wrapper, 'cHaS')
    expect(optionLabels()).toEqual(['Battle Chasm'])
  })

  it('shows every Option while a Value is set, so a filled field stays browsable', async () => {
    // The Query is an echo of the Label here, not a search. Filtering by it would leave the
    // one Option already chosen and make the chevron browse nothing.
    const wrapper = mountAutocomplete({ modelValue: 'g2' })
    await input(wrapper).trigger('keydown', { key: 'ArrowDown' })
    expect(optionLabels()).toHaveLength(games.length)
  })

  it('still filters when the user types a full Label by hand', async () => {
    // Typing never selects, so the text is a search and not the Label of a Value.
    const wrapper = mountAutocomplete()
    await type(wrapper, 'Dune Racer')
    expect(optionLabels()).toEqual(['Dune Racer'])
  })

  it('renders `items` untouched under `externalFilter`', async () => {
    const wrapper = mountAutocomplete({ externalFilter: true })
    await type(wrapper, 'zzz')
    expect(optionLabels()).toHaveLength(games.length)
  })

  it('uses `filterFn` when one is given', async () => {
    const wrapper = mountAutocomplete({
      filterFn: (item: Game, query: string) => item.gameId === query,
    })
    await type(wrapper, 'g4')
    expect(optionLabels()).toEqual(['Dune Racer'])
  })
})

describe('autocomplete — the two empty states', () => {
  it('does not announce "No results" while the first load is still running', async () => {
    // Ordered, not combined: a spinner is the true statement until something arrives.
    const wrapper = mountAutocomplete({ items: [], loading: true, externalFilter: true })
    await type(wrapper, 'a')
    expect(document.body.textContent).not.toContain('No results')
  })

  it('shows "No results" once a search has actually run', async () => {
    const wrapper = mountAutocomplete()
    await type(wrapper, 'zzz')
    expect(document.body.textContent).toContain('No results')
  })

  it('opens while loading rather than refusing, unlike Select', async () => {
    // The keystroke that starts the request is the one that should show the popup.
    const wrapper = mountAutocomplete({ items: [], loading: true, externalFilter: true })
    await type(wrapper, 'a')
    expect(document.querySelector('[data-slot="autocomplete-popup"]')).not.toBeNull()
  })
})

describe('autocomplete — groups', () => {
  interface Platform { label: string, entries: Game[] }
  const platforms: Platform[] = [
    { label: 'Console', entries: [games[0]!, games[1]!] },
    { label: 'Handheld', entries: [games[3]!] },
  ]

  it('flattens Groups and labels each run', async () => {
    const wrapper = mountAutocomplete({
      items: platforms,
      itemChildren: (p: Platform) => p.entries,
      itemGroup: 'label',
      itemLabel: 'gameName',
      itemValue: (g: Game) => g.gameId,
    })
    await input(wrapper).trigger('keydown', { key: 'ArrowDown' })
    expect(optionLabels()).toEqual(['Alpha Strike', 'Battle Chasm', 'Dune Racer'])
    const headings = [...document.querySelectorAll('[data-slot="group-label"]')]
      .map(n => n.textContent?.trim())
    expect(headings).toEqual(['Console', 'Handheld'])
  })

  it('drops a Group whose Options are all filtered out', async () => {
    const wrapper = mountAutocomplete({
      items: platforms,
      itemChildren: (p: Platform) => p.entries,
      itemGroup: 'label',
      itemLabel: 'gameName',
      itemValue: (g: Game) => g.gameId,
    })
    await type(wrapper, 'Dune')
    const headings = [...document.querySelectorAll('[data-slot="group-label"]')]
      .map(n => n.textContent?.trim())
    expect(headings).toEqual(['Handheld'])
  })
})

describe('autocomplete — accessibility', () => {
  it('makes the input the combobox, and never moves the role elsewhere', async () => {
    const wrapper = mountAutocomplete()
    expect(input(wrapper).attributes('role')).toBe('combobox')
    expect(input(wrapper).attributes('aria-autocomplete')).toBe('list')
    await input(wrapper).trigger('keydown', { key: 'ArrowDown' })
    expect(document.querySelectorAll('[role="combobox"]')).toHaveLength(1)
  })

  it('points `aria-controls` at the listbox while it is open, also during a first load', async () => {
    const wrapper = mountAutocomplete({ items: [], loading: true, externalFilter: true })
    expect(input(wrapper).attributes('aria-controls')).toBeUndefined()
    await type(wrapper, 'a')
    const listbox = document.getElementById(input(wrapper).attributes('aria-controls')!)!
    expect(listbox.getAttribute('aria-busy')).toBe('true')
    await wrapper.setProps({ items: games, loading: false })
    expect(document.getElementById(input(wrapper).attributes('aria-controls')!)).toBe(listbox)
    expect(listbox.hasAttribute('aria-busy')).toBe(false)
  })

  it('closes when it becomes disabled', async () => {
    const wrapper = mountAutocomplete()
    await input(wrapper).trigger('keydown', { key: 'ArrowDown' })
    await wrapper.setProps({ disabled: true })
    expect(input(wrapper).attributes('aria-expanded')).toBe('false')
  })

  it('opens nothing and clears nothing while `readonly`, and stays focusable', async () => {
    const wrapper = mountAutocomplete({ readonly: true, clearable: true, modelValue: 'g1' })
    expect(input(wrapper).attributes('readonly')).toBeDefined()
    expect(input(wrapper).attributes('disabled')).toBeUndefined()
    expect(wrapper.find('[data-slot="clear"]').exists()).toBe(false)
    await input(wrapper).trigger('click')
    await input(wrapper).trigger('keydown', { key: 'ArrowDown' })
    await wrapper.get('[data-slot="autocomplete-toggle"]').trigger('click')
    expect(input(wrapper).attributes('aria-expanded')).toBe('false')
  })

  it('reports expansion on the input', async () => {
    const wrapper = mountAutocomplete()
    expect(input(wrapper).attributes('aria-expanded')).toBe('false')
    await input(wrapper).trigger('keydown', { key: 'ArrowDown' })
    expect(input(wrapper).attributes('aria-expanded')).toBe('true')
  })
})

describe('autocomplete — stable styling hooks', () => {
  it('names the listbox `data-slot="listbox"`, as the README documents', async () => {
    const wrapper = mountAutocomplete()
    await type(wrapper, 'a')
    await nextTick()
    expect(document.querySelector('[role="listbox"]')?.getAttribute('data-slot')).toBe('listbox')
  })

  it('adds `pt.input` to the input, and keeps its own wiring', () => {
    const wrapper = mountAutocomplete(
      { id: 'game', pt: { input: { 'class': 'py-1', 'id': 'other', 'role': 'textbox', 'data-probe': 'pt' } } },
      { 'class': 'w-32', 'data-probe': 'attrs' },
    )
    const el = input(wrapper)

    expect(el.classes()).toEqual(expect.arrayContaining(['autocomplete-input', 'py-1']))
    expect(wrapper.get('[data-slot="autocomplete-control"]').classes()).toContain('w-32')
    expect(el.attributes('id')).toBe('game')
    expect(el.attributes('role')).toBe('combobox')
    expect(el.attributes('data-probe')).toBe('attrs')
  })

  it('ignores a `value` in `pt.input` and in the attributes, also after a render', async () => {
    const w = mountAutocomplete({ query: 'Echo', pt: { input: { value: 'pt' } } }, { value: 'attr' })
    await w.setProps({ loading: true })
    expect((input(w).element as HTMLInputElement).value).toBe('Echo')
  })

  it('accepts a class string as `pt.input`', () => {
    const el = input(mountAutocomplete({ pt: { input: 'py-1 text-sm' } }))
    expect(el.classes()).toEqual(expect.arrayContaining(['autocomplete-input', 'py-1', 'text-sm']))
  })
})
