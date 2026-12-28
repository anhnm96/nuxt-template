import { enableAutoUnmount, mount } from '@vue/test-utils'
import { countUpdates } from '../../../../tests/utils/countUpdates'
import { mountGlobal } from '../../../../tests/utils/mountGlobal'
import { addPopoverHost, removePopoverHosts } from '../../../../tests/utils/popoverHost'
import Popover from '../popover/Popover.vue'
import Select from './Select.vue'

interface Game { gameId: string, gameName: string }

const games: Game[] = [
  { gameId: 'g1', gameName: 'Alpha Strike' },
  { gameId: 'g2', gameName: 'Battle Chasm' },
]

function mountSelect(props: Record<string, any> = {}, slots: Record<string, any> = {}) {
  addPopoverHost()
  return mount(Select, {
    props: { items: games, itemLabel: 'gameName', itemValue: 'gameId', ...props },
    slots,
    attachTo: document.body,
    global: mountGlobal(),
  })
}

function trigger(wrapper: ReturnType<typeof mountSelect>) {
  return wrapper.get('[data-slot="select-trigger"]')
}

function triggerEl(wrapper: ReturnType<typeof mountSelect>) {
  return trigger(wrapper).element as HTMLElement
}

/** The search field in the popup. */
function searchField() {
  return document.querySelector<HTMLInputElement>('[data-slot="select-search"] input')!
}

async function type(text: string) {
  searchField().value = text
  searchField().dispatchEvent(new Event('input', { bubbles: true }))
  await nextTick()
}

afterEach(async () => {
  removePopoverHosts()
  // A Popover that closed gives the focus back in a timer, which must not run in the next test.
  await sleep()
})
// After the hook above, because the last `afterEach` runs first.
enableAutoUnmount(afterEach)

describe('select — blocked while loading', () => {
  it('refuses to open when loading with no items, and says so without disabling', async () => {
    const wrapper = mountSelect({ items: [], loading: true })
    const el = trigger(wrapper)
    await el.trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    expect(el.attributes('aria-expanded')).toBe('false')
    expect(el.attributes('aria-disabled')).toBe('true')
    expect(el.attributes('aria-busy')).toBe('true')
    // aria-disabled, never the native attribute — it must stay focusable so a keyboard
    // user can land on it and hear that it is not ready.
    expect(el.attributes('disabled')).toBeUndefined()
  })

  it('opens normally once items arrive', async () => {
    const wrapper = mountSelect({ items: [], loading: true })
    const el = trigger(wrapper)
    await wrapper.setProps({ items: games, loading: false })
    await el.trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    expect(el.attributes('aria-expanded')).toBe('true')
    expect(el.attributes('aria-disabled')).toBeUndefined()
  })

  it('still opens while loading if there are stale items worth showing', async () => {
    const wrapper = mountSelect({ loading: true })
    const el = trigger(wrapper)
    await el.trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    expect(el.attributes('aria-expanded')).toBe('true')
  })
})

describe('select — clearing', () => {
  it('clears on Delete while closed', async () => {
    const wrapper = mountSelect({ modelValue: 'g2', clearable: true })
    await trigger(wrapper).trigger('keydown', { key: 'Delete' })
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([null])
  })

  it('does not clear on Backspace while open — there it belongs to the query', async () => {
    const wrapper = mountSelect({ modelValue: 'g2', clearable: true, searchable: true })
    const el = trigger(wrapper)
    await el.trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    await el.trigger('keydown', { key: 'Backspace' })
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('ignores Delete when there is nothing to clear', async () => {
    const wrapper = mountSelect({ clearable: true })
    await trigger(wrapper).trigger('keydown', { key: 'Delete' })
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })
})

describe('select — selected vs active are distinct signals', () => {
  it('marks Selected with a tick and Active with data-active, never the same signal', async () => {
    const wrapper = mountSelect({ modelValue: 'g1' })
    const el = trigger(wrapper)
    await el.trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    const options = [...document.querySelectorAll('[role="option"]')]
    const selected = options.find(o => o.getAttribute('aria-selected') === 'true')!
    expect(selected.querySelector('[class*="select-option-check"] svg, [class*="select-option-check"] *')).toBeTruthy()

    // move the keyboard off the selected row: the two states must now sit on different rows
    await el.trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    const after = [...document.querySelectorAll('[role="option"]')]
    const sel = after.find(o => o.getAttribute('aria-selected') === 'true')!
    const act = after.find(o => o.hasAttribute('data-active'))!
    expect(sel).not.toBe(act)
    expect(sel.hasAttribute('data-active')).toBe(false)
  })

  it('does not reuse .list-select-item, whose aria-selected rule paints hover colour', async () => {
    const wrapper = mountSelect()
    await trigger(wrapper).trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    const option = document.querySelector('[role="option"]')!
    expect(option.className).toContain('select-option')
    expect(option.className).not.toContain('list-select-item')
  })

  it('reserves the tick slot on unselected options so selecting never shifts labels', async () => {
    const wrapper = mountSelect()
    await trigger(wrapper).trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    const options = [...document.querySelectorAll('[role="option"]')]
    // every option has the slot, selected or not
    expect(options.every(o => o.querySelector('[class*="select-option-check"]'))).toBe(true)
  })
})

describe('select — clear button is out of the Tab order', () => {
  it('keeps the button in the a11y tree but not in Tab order, and advertises the shortcut', () => {
    const wrapper = mountSelect({ modelValue: 'g1', clearable: true })
    const clear = wrapper.get('[data-slot="clear"]')
    expect(clear.attributes('tabindex')).toBe('-1')
    expect(clear.attributes('aria-label')).toBe('Clear selection')
    expect(clear.attributes('title')).toContain('Delete')
    // the shortcut is the only keyboard path now, so it has to be announced
    expect(trigger(wrapper).attributes('aria-keyshortcuts')).toBe('Delete')
  })

  it('does not advertise the shortcut when there is nothing to clear', () => {
    const wrapper = mountSelect({ clearable: true })
    expect(trigger(wrapper).attributes('aria-keyshortcuts')).toBeUndefined()
  })
})

describe('select — review regressions', () => {
  it('positions on the selected option when opened by click, not just by keyboard', async () => {
    // A mouse click toggles the Popover directly and never calls `useSelect.open()`, so the
    // Active Option has to be established by the isOpen watcher instead.
    const wrapper = mountSelect({ modelValue: 'g2' })
    const el = trigger(wrapper)
    // `SelectControl` forwards every non-style attribute to this button, so `Select`'s own
    // `@click` lands here. It flips `open` without ever going through `useSelect.open()`,
    // which is the path under test.
    await el.trigger('click')
    await nextTick()
    const id = el.attributes('aria-activedescendant')
    expect(id).toBeTruthy()
    expect(document.getElementById(id!)?.textContent?.trim()).toBe('Battle Chasm')
  })

  it('keeps the combobox aria when Dropdown merges its own onto the trigger', () => {
    // Dropdown contributes `aria-haspopup="true"` through `Slot`. SelectControl binds its
    // attributes after `v-bind="triggerAttrs"`, so the combobox values win; move them before it
    // and a screen reader is told the popup is a menu, with nothing else failing.
    const wrapper = mountSelect()
    const el = trigger(wrapper)
    expect(el.attributes('role')).toBe('combobox')
    expect(el.attributes('aria-haspopup')).toBe('listbox')
    expect(el.attributes('data-slot')).toBe('select-trigger')
  })

  it('leaves no query behind when a printable key is refused', async () => {
    // loading + no items => open() refuses. Seeding the query anyway would survive until
    // the next close and silently filter the list the first time it genuinely opens.
    const wrapper = mountSelect({ items: [], loading: true, searchable: true })
    const el = trigger(wrapper)
    await el.trigger('keydown', { key: 'p' })
    await nextTick()
    expect(el.attributes('aria-expanded')).toBe('false')

    await wrapper.setProps({ items: games, loading: false })
    await el.trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    // every option still visible: a stale 'p' would have narrowed this to Alpha Strike
    expect(document.querySelectorAll('[role="option"]')).toHaveLength(games.length)
  })

  it('gives every option a unique id even when the Key is not primitive', async () => {
    // whole-Item mode with `itemKey` omitted: the Key is the item object, which used to
    // stringify to the same DOM id for every row and break aria-activedescendant.
    addPopoverHost()
    const wrapper = mount(Select, {
      props: { items: games, itemLabel: 'gameName' },
      attachTo: document.body,
      global: mountGlobal(),
    })
    const el = wrapper.get('[data-slot="select-trigger"]')
    await el.trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    const ids = [...document.querySelectorAll('[role="option"]')].map(o => o.id)
    expect(ids).toHaveLength(games.length)
    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('select — review regressions, round 2', () => {
  it('reports selections whose Items have not arrived instead of joining only the resolved ones', async () => {
    // The form would submit two values while the trigger claimed one.
    const wrapper = mountSelect({ multiple: true, modelValue: ['g1', 'g99'] })
    // No space in textContent: the gap is the trigger's flex `gap-1`, not a character.
    expect(trigger(wrapper).text()).toBe('Alpha Strike+1')

    // Once the missing Item arrives the affix has to go away on its own.
    await wrapper.setProps({ items: [...games, { gameId: 'g99', gameName: 'Zenith Run' }] })
    expect(trigger(wrapper).text()).toBe('Alpha Strike, Zenith Run')
  })

  it('does not count a Value the parent passed twice as unresolved', () => {
    const wrapper = mountSelect({ multiple: true, modelValue: ['g1', 'g1'] })
    expect(trigger(wrapper).text()).toBe('Alpha Strike')
  })

  it('does not render a negative affix when two Items share a Key', () => {
    // Duplicate rows are ordinary API data. `selectedKeys` is a Set (1) but `selectedOptions`
    // matches both rows (2), so the raw subtraction was -1 — and `v-if` treats -1 as truthy.
    const wrapper = mountSelect({
      multiple: true,
      modelValue: ['g1'],
      items: [games[0], games[0], games[1]],
    })
    expect(trigger(wrapper).text()).toBe('Alpha Strike, Alpha Strike')
  })

  it('still falls through to the placeholder when nothing resolves at all', () => {
    const wrapper = mountSelect({ multiple: true, modelValue: ['g98', 'g99'] })
    // Not '+2': with no resolved label to qualify, a bare count says nothing useful.
    expect(trigger(wrapper).text()).toBe('Select options')
  })

  it('keeps the listbox that aria-controls names when a refetch empties the Options', async () => {
    // The Popover only gates *opening*, so the popup stays open and shows the spinner.
    const wrapper = mountSelect()
    const el = trigger(wrapper)
    await el.trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    const listboxId = el.attributes('aria-controls')!
    expect(document.getElementById(listboxId)).toBeTruthy()

    await wrapper.setProps({ items: [], loading: true })
    await nextTick()
    expect(el.attributes('aria-expanded')).toBe('true')
    expect(document.getElementById(listboxId)!.getAttribute('aria-busy')).toBe('true')
    expect(el.attributes('aria-controls')).toBe(listboxId)
  })
})

describe('select — the props change while the popup is open', () => {
  const isOpen = (wrapper: ReturnType<typeof mountSelect>) => trigger(wrapper).attributes('aria-expanded') === 'true'

  async function openSearchable(props: Record<string, any> = {}) {
    const wrapper = mountSelect({ searchable: true, ...props })
    triggerEl(wrapper).focus()
    await trigger(wrapper).trigger('keydown', { key: 'ArrowDown' })
    await vi.waitFor(() => expect(document.activeElement).toBe(searchField()))
    return wrapper
  }

  it('closes when it becomes disabled, because a disabled trigger cannot take Escape', async () => {
    const wrapper = await openSearchable()
    await wrapper.setProps({ disabled: true })
    expect(isOpen(wrapper)).toBe(false)
  })

  it('ends the search and focuses the trigger when `searchable` turns off', async () => {
    const wrapper = await openSearchable()
    await type('battle')
    expect(document.querySelectorAll('[role="option"]')).toHaveLength(1)
    await wrapper.setProps({ searchable: false })
    expect(document.querySelectorAll('[role="option"]')).toHaveLength(games.length)
    expect(document.activeElement).toBe(triggerEl(wrapper))
  })

  it('moves the focus of the clear button to the search field, and to the trigger while closed', async () => {
    const wrapper = await openSearchable({ clearable: true, modelValue: 'g1' })
    const clear = wrapper.get<HTMLElement>('[data-slot="clear"]')
    clear.element.focus()
    await clear.trigger('click')
    await nextTick()
    expect(document.activeElement).toBe(searchField())

    const closed = mountSelect({ clearable: true, modelValue: 'g1' })
    await closed.get('[data-slot="clear"]').trigger('click')
    await nextTick()
    expect(document.activeElement).toBe(triggerEl(closed))
  })
})

describe('select — a click on the trigger', () => {
  it('focuses it, because Safari does not', async () => {
    const wrapper = mountSelect()
    // `trigger` moves no focus, and a click in Safari does not either.
    await trigger(wrapper).trigger('click')
    expect(document.activeElement).toBe(triggerEl(wrapper))
  })
})

describe('select — `itemKey` together with `itemValue`', () => {
  const rows = [
    { id: 1, name: 'Alpha', range: { from: 1 } },
    { id: 2, name: 'Bravo', range: { from: 2 } },
  ]
  const props = { items: rows, itemKey: 'id', itemLabel: 'name', itemValue: 'range' }

  it('resolves an object Value that comes back as a reactive proxy', () => {
    addPopoverHost()
    const page = reactive({ range: rows[1]!.range })
    // A render function, because `mount` makes its `props` reactive, and with them the Items.
    const wrapper = mount({ render: () => h(Select, { ...props, modelValue: page.range }) }, { global: mountGlobal() })
    expect(wrapper.get('[data-slot="select-trigger"]').text()).toBe('Bravo')
  })

  it('counts a Value that no Item has', () => {
    const wrapper = mountSelect({ ...props, multiple: true, modelValue: [rows[0]!.range, { from: 9 }] })
    expect(trigger(wrapper).text()).toContain('Alpha')
    expect(wrapper.get('[data-slot="select-more"]').text()).toBe('+1')
  })
})

describe('select — custom #search slot', () => {
  const customSearch = `
    <template #search="{ query }">
      <input data-testid="custom-search" class="custom" :value="query.value">
    </template>
  `

  function mountWithCustomSearch() {
    addPopoverHost()
    return mount(Select, {
      props: { items: games, itemLabel: 'gameName', itemValue: 'gameId', searchable: true },
      slots: { search: customSearch },
      attachTo: document.body,
      global: mountGlobal(),
    })
  }

  it('focuses a consumer-supplied field, not just the default one', async () => {
    const wrapper = mountWithCustomSearch()
    await trigger(wrapper).trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    const custom = document.querySelector('[data-testid="custom-search"]')
    expect(custom).toBeTruthy()
    // Without this, focus stays on the trigger and typing goes nowhere: printable keys are
    // ignored by handleOpenKeydown while `searchable`.
    expect(document.activeElement).toBe(custom)
  })

  it('navigates from a custom field without the consumer wiring keydown', async () => {
    const wrapper = mountWithCustomSearch()
    await trigger(wrapper).trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    const custom = document.querySelector('[data-testid="custom-search"]')!
    // The slot template never binds @keydown; the container handler catches the bubble.
    custom.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }))
    await nextTick()
    expect(document.querySelector('[role="option"][data-active]')?.textContent?.trim()).toBe('Battle Chasm')
  })

  it('does not double-handle keydown from the default field', async () => {
    // Needs 3+ options: with only two, one move and two moves both clamp to the last row
    // and the assertion cannot tell single from double handling.
    const wrapper = mountSelect({
      searchable: true,
      items: [...games, { gameId: 'g3', gameName: 'Cobalt Drift' }],
    })
    await trigger(wrapper).trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    // One ArrowDown must advance exactly one option, not two.
    searchField().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }))
    await nextTick()
    expect(document.querySelector('[role="option"][data-active]')?.textContent?.trim()).toBe('Battle Chasm')
  })
})

describe('select — `search`', () => {
  it('fires for each change of the Search Query, and for its reset on close', async () => {
    const wrapper = mountSelect({ searchable: true, externalFilter: true })
    // The key that opens the popup is the first character of the search.
    await trigger(wrapper).trigger('keydown', { key: 'a' })
    await nextTick()
    await type('al')
    await type('al ')
    // The list would otherwise keep the results of a search that the field no longer shows.
    searchField().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    await nextTick()
    expect(wrapper.emitted('search')).toEqual([['a'], ['al'], ['']])
  })

  it('does not fire for an open and a close with no search', async () => {
    const wrapper = mountSelect({ searchable: true })
    await trigger(wrapper).trigger('click')
    await nextTick()
    await trigger(wrapper).trigger('click')
    expect(wrapper.emitted('search')).toBeUndefined()
  })
})

describe('select — `focus` and `blur`', () => {
  /** The control reports a `blur` in a timer when no other element takes the focus. */
  const settle = () => sleep(5)

  it('fires neither when the focus moves into the popup and back', async () => {
    const wrapper = mountSelect({ searchable: true })
    triggerEl(wrapper).focus()
    await trigger(wrapper).trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    expect(document.activeElement).toBe(searchField())
    searchField().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    await settle()
    expect(document.activeElement).toBe(triggerEl(wrapper))
    expect(wrapper.emitted('focus')).toHaveLength(1)
    expect(wrapper.emitted('blur')).toBeUndefined()

    triggerEl(wrapper).blur()
    await settle()
    expect(wrapper.emitted('focus')).toHaveLength(1)
    expect(wrapper.emitted('blur')).toHaveLength(1)
  })

  it('does not fire when the clear button takes the focus and unmounts', async () => {
    const wrapper = mountSelect({ clearable: true, modelValue: 'g1' })
    triggerEl(wrapper).focus()
    const clear = wrapper.get<HTMLButtonElement>('[data-slot="clear"]')
    clear.element.focus()
    await clear.trigger('click')
    await wrapper.setProps({ modelValue: null })
    await settle()
    expect(document.activeElement).toBe(triggerEl(wrapper))
    expect(wrapper.emitted('focus')).toHaveLength(1)
    expect(wrapper.emitted('blur')).toBeUndefined()
  })

  it('fires `blur` before the `focus` of the next control', async () => {
    const log: string[] = []
    const mountLogged = (name: string) => triggerEl(mountSelect({
      onFocus: () => log.push(`focus ${name}`),
      onBlur: () => log.push(`blur ${name}`),
    }))
    // The second one mounts first, so the order of the mounts does not give the answer.
    const next = mountLogged('2')
    const first = mountLogged('1')
    first.focus()
    next.focus()
    expect(log).toEqual(['focus 1', 'blur 1', 'focus 2'])
  })

  it('does not fire `blur` when the focus moves into a Popover in the popup', async () => {
    const wrapper = mountSelect({ searchable: true }, {
      search: () => h(Popover, { open: true }, {
        default: () => h('input', { 'data-testid': 'outer' }),
        popover: () => h('input', { 'data-testid': 'nested' }),
      }),
    })
    const field = (id: string) => document.querySelector<HTMLInputElement>(`[data-testid="${id}"]`)!
    triggerEl(wrapper).focus()
    await trigger(wrapper).trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    await nextTick()
    // The teleport puts it beside the popup and not inside it.
    expect(document.querySelector('[data-slot="select-popover"]')!.contains(field('nested'))).toBe(false)
    field('nested').focus()
    await settle()
    expect(wrapper.emitted('blur')).toBeUndefined()
  })
})

describe('select — renders', () => {
  const updatedRows = countUpdates('ListboxOption')

  async function openCounting(props: Record<string, any>) {
    addPopoverHost()
    const wrapper = mount(Select, {
      props: { items: games, itemLabel: 'gameName', itemValue: 'gameId', ...props },
      attachTo: document.body,
      global: { ...mountGlobal(), mixins: [updatedRows.mixin] },
    })
    await trigger(wrapper).trigger('click')
    await nextTick()
    return wrapper
  }

  it.each([false, true])('renders only the two changed Rows again when a key moves the Active Option, with `searchable: %s`', async (searchable) => {
    const wrapper = await openCounting({ searchable })
    const owner = searchable ? searchField() : trigger(wrapper).element
    const before = owner.getAttribute('aria-activedescendant')
    updatedRows.count = 0
    owner.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }))
    await nextTick()
    expect(owner.getAttribute('aria-activedescendant')).not.toBe(before)
    expect(updatedRows.count).toBe(2)
  })

  it('renders no Row again for a search whose matches come from the parent', async () => {
    const wrapper = await openCounting({ searchable: true, externalFilter: true })
    updatedRows.count = 0
    await type('zzz')
    expect(wrapper.emitted('search')).toEqual([['zzz']])
    expect(updatedRows.count).toBe(0)
  })

  it('gives the `#empty` slot the Search Query', async () => {
    const wrapper = mountSelect({ searchable: true, externalFilter: true, items: [] }, { empty: (props: { query: string }) => `Nothing for ${props.query}` })
    await trigger(wrapper).trigger('click')
    await nextTick()
    for (const text of ['zz', 'zzz']) {
      await type(text)
      expect(document.querySelector('[role="listbox"]')!.textContent!.trim()).toBe(`Nothing for ${text}`)
    }
  })
})
