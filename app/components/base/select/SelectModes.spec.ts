import { mount } from '@vue/test-utils'
import { h } from 'vue'
import { mountGlobal } from '../../../../tests/utils/mountGlobal'
import { addPopoverHost, removePopoverHosts } from '../../../../tests/utils/popoverHost'
import Select from './Select.vue'
import SelectAction from './SelectAction.vue'

interface Game { gameId: string, gameName: string }

const games: Game[] = [
  { gameId: 'g1', gameName: 'Alpha Strike' },
  { gameId: 'g2', gameName: 'Battle Chasm' },
  { gameId: 'g3', gameName: 'Cobalt Drift' },
]

function mountSelect(props: Record<string, any> = {}) {
  addPopoverHost()
  return mount(Select, {
    props: { items: games, itemLabel: 'gameName', itemValue: 'gameId', ...props },
    attachTo: document.body,
    global: mountGlobal(),
  })
}

function trigger(wrapper: ReturnType<typeof mountSelect>) {
  return wrapper.get('[data-slot="select-trigger"]')
}

afterEach(() => {
  removePopoverHosts()
})

describe('select — the Boolean casting that ADR-0003 records', () => {
  /**
   * The regression guard for the whole experiment. A bare `multiple?: M` compiles to
   * `type: null`, Vue skips Boolean casting, and the bare attribute `<Select multiple>`
   * arrives as `''` — falsy — so the component silently behaves as single-select.
   * `multiple?: M & boolean` emits `type: Boolean`, which casts `''` to `true`.
   */
  it('treats the bare `multiple` attribute as true, not the empty string', async () => {
    // '' is exactly what a valueless attribute yields before casting
    const wrapper = mountSelect({ multiple: '' })
    const el = trigger(wrapper)
    await el.trigger('keydown', { key: 'ArrowDown' })
    await el.trigger('keydown', { key: 'Enter' })
    await nextTick()
    // multiple => array, and the popup stays open
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([['g1']])
    expect(el.attributes('aria-expanded')).toBe('true')
  })

  it('announces itself as multi-selectable only when multiple', async () => {
    const single = mountSelect()
    await trigger(single).trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    expect(document.querySelector('[role="listbox"]')?.getAttribute('aria-multiselectable')).toBeNull()

    removePopoverHosts()

    const multi = mountSelect({ multiple: true })
    await trigger(multi).trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    expect(document.querySelector('[role="listbox"]')?.getAttribute('aria-multiselectable')).toBe('true')
  })
})

describe('select — single mode', () => {
  it('commits a scalar on Enter and closes', async () => {
    const wrapper = mountSelect()
    const el = trigger(wrapper)
    await el.trigger('keydown', { key: 'ArrowDown' })
    await el.trigger('keydown', { key: 'Enter' })
    await nextTick()
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual(['g1'])
    expect(el.attributes('aria-expanded')).toBe('false')
  })

  it('clears to null', async () => {
    const wrapper = mountSelect({ modelValue: 'g2', clearable: true })
    await trigger(wrapper).trigger('keydown', { key: 'Delete' })
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([null])
  })

  it('resolves the selected label', () => {
    const wrapper = mountSelect({ modelValue: 'g2' })
    expect(trigger(wrapper).text()).toBe('Battle Chasm')
  })

  it('falls back to the single-mode placeholder', () => {
    const wrapper = mountSelect()
    expect(trigger(wrapper).text()).toBe('Select an option')
  })
})

describe('select — multiple mode', () => {
  it('toggles without closing and emits an array', async () => {
    const wrapper = mountSelect({ multiple: true })
    const el = trigger(wrapper)
    await el.trigger('keydown', { key: 'ArrowDown' })
    await el.trigger('keydown', { key: 'Enter' })
    await nextTick()
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([['g1']])
    expect(el.attributes('aria-expanded')).toBe('true')

    await el.trigger('keydown', { key: 'Enter' })
    await nextTick()
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([[]])
  })

  it('joins the labels of every resolved selection', () => {
    const wrapper = mountSelect({ multiple: true, modelValue: ['g1', 'g3'] })
    expect(trigger(wrapper).text()).toBe('Alpha Strike, Cobalt Drift')
  })

  it('clears to an empty array, not null', async () => {
    const wrapper = mountSelect({ multiple: true, modelValue: ['g1'], clearable: true })
    await trigger(wrapper).trigger('keydown', { key: 'Delete' })
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([[]])
  })

  it('falls back to the multiple-mode placeholder', () => {
    const wrapper = mountSelect({ multiple: true })
    expect(trigger(wrapper).text()).toBe('Select options')
  })
})

describe('select — behaviour shared across both modes', () => {
  it('still blocks opening while loading with no items', async () => {
    const wrapper = mountSelect({ items: [], loading: true })
    const el = trigger(wrapper)
    await el.trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    expect(el.attributes('aria-expanded')).toBe('false')
    expect(el.attributes('aria-disabled')).toBe('true')
  })

  it('still groups by first appearance', async () => {
    const rows = [
      { id: 'a1', name: 'Alpha', cat: 'Action' },
      { id: 'r1', name: 'Rune', cat: 'RPG' },
      { id: 'a2', name: 'Blast', cat: 'Action' },
    ]
    const wrapper = mountSelect({ items: rows, itemLabel: 'name', itemValue: 'id', itemGroup: 'cat' })
    await trigger(wrapper).trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    expect([...document.querySelectorAll('[role="option"]')].map(o => o.textContent?.trim()))
      .toEqual(['Alpha', 'Blast', 'Rune'])
  })
})

describe('select — stable styling hooks', () => {
  it('names the listbox `data-slot="listbox"`, as the README documents', async () => {
    const wrapper = mountSelect()
    await trigger(wrapper).trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    expect(document.querySelector('[role="listbox"]')?.getAttribute('data-slot')).toBe('listbox')
  })
})

describe('select — select all', () => {
  const withDisabled = [...games, { gameId: 'g4', gameName: 'Dusk Chamber', off: true }]

  function mountControlled(props: Record<string, any> = {}) {
    const wrapper = mountSelect({
      'items': withDisabled,
      'itemDisabled': 'off',
      'multiple': true,
      'selectAll': true,
      'modelValue': [],
      'onUpdate:modelValue': (value: unknown) => wrapper.setProps({ modelValue: value }),
      ...props,
    })
    return wrapper
  }

  const rows = () => [...document.querySelectorAll<HTMLElement>('[role="option"]')]
  const selectAllRow = () => rows()[0]!

  async function open(wrapper: ReturnType<typeof mountSelect>) {
    await trigger(wrapper).trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
  }

  it('puts the Row before the Options, and an open lands on the first Option', async () => {
    const wrapper = mountControlled()
    await open(wrapper)
    expect(selectAllRow().textContent).toContain('Select all')
    expect(selectAllRow().getAttribute('aria-checked')).toBe('false')
    expect(trigger(wrapper).attributes('aria-activedescendant')).toBe(rows()[1]!.id)
  })

  it('selects every enabled Option, then unselects them', async () => {
    const wrapper = mountControlled()
    await open(wrapper)
    await trigger(wrapper).trigger('keydown', { key: 'Home' })
    await trigger(wrapper).trigger('keydown', { key: 'Enter' })
    await nextTick()
    expect(wrapper.props('modelValue')).toEqual(['g1', 'g2', 'g3'])
    expect(selectAllRow().getAttribute('aria-checked')).toBe('true')
    expect(selectAllRow().getAttribute('aria-selected')).toBe('true')

    await trigger(wrapper).trigger('keydown', { key: 'Enter' })
    await nextTick()
    expect(wrapper.props('modelValue')).toEqual([])
    expect(trigger(wrapper).attributes('aria-expanded')).toBe('true')
  })

  it('is mixed while only some of its Options are selected', async () => {
    const wrapper = mountControlled({ modelValue: ['g2'] })
    await open(wrapper)
    expect(selectAllRow().getAttribute('aria-checked')).toBe('mixed')
    expect(selectAllRow().getAttribute('aria-selected')).toBe('false')
  })

  it('covers only what the Search Query matches, and keeps the other Values', async () => {
    const wrapper = mountControlled({ searchable: true, modelValue: ['g1'] })
    await open(wrapper)
    const input = document.querySelector<HTMLInputElement>('[data-slot="select-search"] input')!
    input.value = 'ch'
    input.dispatchEvent(new Event('input'))
    await nextTick()
    expect(rows().map(row => row.textContent?.trim())).toEqual(['Select all', 'Battle Chasm', 'Dusk Chamber'])

    selectAllRow().click()
    await nextTick()
    expect(wrapper.props('modelValue')).toEqual(['g1', 'g2'])
    expect(selectAllRow().getAttribute('aria-checked')).toBe('true')

    selectAllRow().click()
    await nextTick()
    expect(wrapper.props('modelValue')).toEqual(['g1'])
  })

  it('leaves the empty state alone when the Search Query matches nothing', async () => {
    const wrapper = mountControlled({ searchable: true })
    await open(wrapper)
    const input = document.querySelector<HTMLInputElement>('[data-slot="select-search"] input')!
    input.value = 'zzz'
    input.dispatchEvent(new Event('input'))
    await nextTick()
    expect(rows()).toHaveLength(0)
    expect(document.querySelector('[role="listbox"]')?.textContent).toContain('No results')
  })

  it('is disabled when every matched Option is disabled', async () => {
    const wrapper = mountControlled({ searchable: true })
    await open(wrapper)
    const input = document.querySelector<HTMLInputElement>('[data-slot="select-search"] input')!
    input.value = 'dusk'
    input.dispatchEvent(new Event('input'))
    await nextTick()
    expect(selectAllRow().getAttribute('aria-disabled')).toBe('true')
  })

  it('has no Row without `multiple`', async () => {
    const wrapper = mountSelect({ selectAll: true })
    await open(wrapper)
    expect(rows().map(row => row.textContent?.trim())).toEqual(games.map(game => game.gameName))
  })
})

describe('select — maxLabels', () => {
  it('names the first Labels and counts the rest', () => {
    const wrapper = mountSelect({ multiple: true, maxLabels: 1, modelValue: ['g1', 'g2', 'g3'] })
    expect(trigger(wrapper).text()).toContain('Alpha Strike')
    expect(trigger(wrapper).text()).not.toContain('Battle Chasm')
    expect(wrapper.get('[data-slot="select-more"]').text()).toBe('+2')
  })

  it('adds the unresolved Values to the count', () => {
    const wrapper = mountSelect({ multiple: true, maxLabels: 1, modelValue: ['g1', 'g2', 'gone'] })
    expect(wrapper.get('[data-slot="select-more"]').text()).toBe('+2')
  })

  it('shows every Label and no count when the selection fits', () => {
    const wrapper = mountSelect({ multiple: true, maxLabels: 2, modelValue: ['g1', 'g2'] })
    expect(trigger(wrapper).text()).toContain('Alpha Strike, Battle Chasm')
    expect(wrapper.find('[data-slot="select-more"]').exists()).toBe(false)
  })
})

describe('select — action Row', () => {
  const rows = () => [...document.querySelectorAll<HTMLElement>('[role="option"]')]
  const actionRow = () => document.querySelector<HTMLElement>('[data-slot="listbox-trailing"] [role="option"]')!

  async function search(text: string) {
    const input = document.querySelector<HTMLInputElement>('[data-slot="select-search"] input')!
    input.value = text
    input.dispatchEvent(new Event('input'))
    await nextTick()
  }

  /** The `#action` slot, with a `SelectAction` that records what it receives. */
  function mountWithAction(props: Record<string, any> = {}, onSelect = vi.fn(), optionProps: { disabled?: boolean } = {}) {
    addPopoverHost()
    const wrapper = mount(Select, {
      props: { items: games, itemLabel: 'gameName', itemValue: 'gameId', ...props },
      slots: {
        action: ({ query }: { query: string }) => h(
          SelectAction,
          { disabled: optionProps.disabled, onSelect: () => onSelect(query) },
          () => 'Create game',
        ),
      },
      attachTo: document.body,
      global: mountGlobal(),
    })
    return { wrapper, onSelect }
  }

  it('puts the Row after the Options, in the listbox, and an open lands on an Option', async () => {
    const { wrapper } = mountWithAction()
    await trigger(wrapper).trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    expect(rows().map(row => row.textContent?.trim())).toEqual([...games.map(game => game.gameName), 'Create game'])
    expect(actionRow().closest('[role="listbox"]')).not.toBeNull()
    expect(trigger(wrapper).attributes('aria-activedescendant')).toBe(rows()[0]!.id)
  })

  it('is skipped by `End`, which stops on the last Option', async () => {
    const { wrapper } = mountWithAction()
    await trigger(wrapper).trigger('keydown', { key: 'ArrowDown' })
    await trigger(wrapper).trigger('keydown', { key: 'End' })
    await nextTick()
    expect(trigger(wrapper).attributes('aria-activedescendant')).toBe(rows()[games.length - 1]!.id)
  })

  it('is reached by `End` when no Option matches', async () => {
    const { wrapper } = mountWithAction({ searchable: true })
    await trigger(wrapper).trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    await search('zzz')
    const input = document.querySelector<HTMLInputElement>('[data-slot="select-search"] input')!
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
    await nextTick()
    expect(input.getAttribute('aria-activedescendant')).toBe(actionRow().id)
  })

  it('is skipped by an open from the end', async () => {
    const { wrapper } = mountWithAction()
    await trigger(wrapper).trigger('keydown', { key: 'ArrowUp' })
    await nextTick()
    expect(trigger(wrapper).attributes('aria-activedescendant')).toBe(rows()[2]!.id)
  })

  it('is reached with ArrowDown, and Enter emits `select` and closes', async () => {
    const { wrapper, onSelect } = mountWithAction()
    await trigger(wrapper).trigger('keydown', { key: 'ArrowUp' })
    await trigger(wrapper).trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    expect(trigger(wrapper).attributes('aria-activedescendant')).toBe(actionRow().id)
    expect(actionRow().hasAttribute('data-active')).toBe(true)

    await trigger(wrapper).trigger('keydown', { key: 'Enter' })
    await nextTick()
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    expect(trigger(wrapper).attributes('aria-expanded')).toBe('false')
  })

  it('shows with the empty state, and the slot has the Search Query', async () => {
    const { wrapper, onSelect } = mountWithAction({ searchable: true })
    await trigger(wrapper).trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    await search('zzz')
    expect(document.querySelector('[role="listbox"]')?.textContent).toContain('No results')
    expect(rows()).toEqual([actionRow()])

    const input = document.querySelector<HTMLInputElement>('[data-slot="select-search"] input')!
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    await nextTick()
    expect(input.getAttribute('aria-activedescendant')).toBe(actionRow().id)
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await nextTick()
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('zzz')
  })

  it('has no `aria-selected`, because it can never be selected', async () => {
    const { wrapper } = mountWithAction()
    await trigger(wrapper).trigger('click')
    expect(actionRow().hasAttribute('aria-selected')).toBe(false)
    expect(rows()[0]!.getAttribute('aria-selected')).toBe('false')
  })

  it('stays in the listbox while a refetch shows the spinner, so the Active Option is in the document', async () => {
    const { wrapper } = mountWithAction()
    await trigger(wrapper).trigger('click')
    await wrapper.setProps({ items: [], loading: true })
    await trigger(wrapper).trigger('keydown', { key: 'ArrowDown' })
    expect(trigger(wrapper).attributes('aria-activedescendant')).toBe(actionRow().id)
    expect(document.querySelector('[role="listbox"]')!.contains(actionRow())).toBe(true)
  })

  it('emits `select` on a click', async () => {
    const { wrapper, onSelect } = mountWithAction()
    await trigger(wrapper).trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    actionRow().click()
    await nextTick()
    expect(onSelect).toHaveBeenCalledOnce()
  })

  it('does not emit `select` when disabled', async () => {
    const { wrapper, onSelect } = mountWithAction({}, vi.fn(), { disabled: true })
    await trigger(wrapper).trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    expect(actionRow().getAttribute('aria-disabled')).toBe('true')
    actionRow().click()
    await trigger(wrapper).trigger('keydown', { key: 'End' })
    await trigger(wrapper).trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    // The arrows skip a disabled Row, as they skip a disabled Option.
    expect(trigger(wrapper).attributes('aria-activedescendant')).not.toBe(actionRow().id)
    await nextTick()
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('warns in development when `#action` has no `SelectAction`', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    addPopoverHost()
    const wrapper = mount(Select, {
      props: { items: games, itemLabel: 'gameName', itemValue: 'gameId' },
      slots: { action: 'Create game' },
      attachTo: document.body,
      global: mountGlobal(),
    })
    await trigger(wrapper).trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('no `<SelectAction>`'))
    // `Enter` on the Row closes the popup and does nothing else.
    await trigger(wrapper).trigger('keydown', { key: 'End' })
    await trigger(wrapper).trigger('keydown', { key: 'ArrowDown' })
    await trigger(wrapper).trigger('keydown', { key: 'Enter' })
    await nextTick()
    expect(trigger(wrapper).attributes('aria-expanded')).toBe('false')
    warn.mockRestore()
  })

  it('ignores a `SelectAction` outside `#action`', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const fromOption = vi.fn()
    addPopoverHost()
    const onAction = vi.fn()
    const wrapper = mount(Select, {
      props: { items: games, itemLabel: 'gameName', itemValue: 'gameId' },
      slots: {
        option: ({ option }: { option: { label: string } }) => h(SelectAction, { onSelect: fromOption }, () => option.label),
        action: () => h(SelectAction, { onSelect: onAction }, () => 'Create game'),
      },
      attachTo: document.body,
      global: mountGlobal(),
    })
    await trigger(wrapper).trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('only inside the `#action` slot'))
    await trigger(wrapper).trigger('keydown', { key: 'End' })
    await trigger(wrapper).trigger('keydown', { key: 'ArrowDown' })
    await trigger(wrapper).trigger('keydown', { key: 'Enter' })
    await nextTick()
    expect(onAction).toHaveBeenCalledOnce()
    expect(fromOption).not.toHaveBeenCalled()
    warn.mockRestore()
  })

  it('warns when `#action` has two `SelectAction`s', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    addPopoverHost()
    const wrapper = mount(Select, {
      props: { items: games, itemLabel: 'gameName', itemValue: 'gameId' },
      slots: { action: () => [h(SelectAction, () => 'One'), h(SelectAction, () => 'Two')] },
      attachTo: document.body,
      global: mountGlobal(),
    })
    await trigger(wrapper).trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('more than one `<SelectAction>`'))
    warn.mockRestore()
  })

  it('adds and removes the Row when a conditional `#action` comes and goes', async () => {
    addPopoverHost()
    const canCreate = ref(true)
    const Parent = defineComponent(() => () => h(
      Select,
      { items: games, itemLabel: 'gameName', itemValue: 'gameId' },
      canCreate.value ? { action: () => h(SelectAction, () => 'Create game') } : {},
    ))
    const wrapper = mount(Parent, { attachTo: document.body, global: mountGlobal() })
    const control = wrapper.get('[data-slot="select-trigger"]')
    await control.trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    expect(document.querySelector('[data-slot="listbox-trailing"]')).not.toBeNull()

    canCreate.value = false
    await nextTick()
    await nextTick()
    expect(document.querySelector('[data-slot="listbox-trailing"]')).toBeNull()
    expect(rows()).toHaveLength(games.length)

    canCreate.value = true
    await nextTick()
    await nextTick()
    expect(document.querySelector('[data-slot="listbox-trailing"]')).not.toBeNull()
  })

  it('has no Row without `#action`', async () => {
    const wrapper = mountSelect()
    await trigger(wrapper).trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    expect(document.querySelector('[data-slot="listbox-trailing"]')).toBeNull()
  })
})
