import { mount } from '@vue/test-utils'
import Select from './Select.vue'

interface Game { gameId: string, gameName: string, retired?: boolean }

const games: Game[] = [
  { gameId: 'g1', gameName: 'Alpha Strike' },
  { gameId: 'g2', gameName: 'Battle Chasm' },
  { gameId: 'g3', gameName: 'Cobalt Drift', retired: true },
  { gameId: 'g4', gameName: 'Dune Racer' },
  { gameId: 'g5', gameName: 'Echo Valley' },
]

/** Registered by a Nuxt plugin that unit mounts never run. */
const clickOutside = {}

/** The popover teleports to `.popovers`; give it somewhere to land. */
function mountSelect(props: Record<string, any> = {}, attrs: Record<string, any> = {}) {
  const host = document.createElement('div')
  host.className = 'popovers'
  document.body.appendChild(host)
  return mount(Select, {
    props: { items: games, itemLabel: 'gameName', itemValue: 'gameId', ...props },
    attrs,
    attachTo: document.body,
    global: { directives: { clickOutside } },
  })
}

function trigger(wrapper: ReturnType<typeof mountSelect>) {
  return wrapper.get('[data-slot="select-trigger"]')
}

function optionLabels() {
  return [...document.querySelectorAll('[role="option"]')].map(o => o.textContent?.trim())
}

function activeLabel(triggerEl: Element) {
  const id = triggerEl.getAttribute('aria-activedescendant')
  return id ? document.getElementById(id)?.textContent?.trim() : undefined
}

afterEach(() => {
  document.querySelectorAll('.popovers').forEach(n => n.remove())
})

describe('select — Key vs Value', () => {
  it('resolves a Value that is a different object with the same contents', async () => {
    // A saved search restored from JSON is never reference-equal to an item in `items`.
    // Matching on Key is the only thing that makes this work.
    const restored = JSON.parse(JSON.stringify(games[4]))
    const wrapper = mount(Select, {
      props: {
        items: games,
        itemLabel: 'gameName',
        itemKey: 'gameId',
        modelValue: restored,
      },
      global: { directives: { clickOutside } },
    })
    expect(restored).not.toBe(games[4])
    expect(trigger(wrapper as any).text()).toBe('Echo Valley')
  })

  it('renders the placeholder for a Value that matches no Item', () => {
    const wrapper = mountSelect({ modelValue: 'nope', placeholder: 'Pick one' })
    expect(trigger(wrapper).text()).toBe('Pick one')
  })
})

describe('select — filtering', () => {
  /**
   * Regression guard for a silent Vue prop-typing trap: a `false | Function` prop union
   * compiles to `type: [Boolean, Function]`, and Vue's Boolean casting then defaults the
   * absent* prop to `false`. A `false` sentinel meaning "the parent filters" would
   * therefore disable filtering at every call site that never passed one.
   * See DESIGN.md — "Search and filtering".
   */
  it('filters by default when no filter props are passed', async () => {
    const wrapper = mountSelect({ searchable: true })
    // The typed character seeds the query, so this also covers the seeded-character path.
    await trigger(wrapper).trigger('keydown', { key: 'c' })
    await nextTick()
    expect(optionLabels()).toEqual(['Battle Chasm', 'Cobalt Drift', 'Dune Racer', 'Echo Valley'])
  })

  it('matches `itemKeywords` and does not render them', async () => {
    const tagged = games.map(g => ({ ...g, tags: g.gameId === 'g5' ? ['zen'] : [] }))
    const wrapper = mountSelect({ searchable: true, items: tagged, itemKeywords: 'tags' })
    await trigger(wrapper).trigger('keydown', { key: 'z' })
    await nextTick()
    expect(optionLabels()).toEqual(['Echo Valley'])
  })

  it('ranks the Options when `filterFn` returns a score', async () => {
    // A Label that starts with the Query ranks above one that only contains it.
    const filterFn = (game: Game, q: string) => {
      const at = game.gameName.toLowerCase().indexOf(q.toLowerCase())
      return at === -1 ? 0 : at === 0 ? 2 : 1
    }
    const wrapper = mountSelect({ searchable: true, filterFn })
    await trigger(wrapper).trigger('keydown', { key: 'd' })
    await nextTick()
    expect(optionLabels()).toEqual(['Dune Racer', 'Cobalt Drift'])
  })

  it('puts the Active Option on the best match when the Query changes', async () => {
    const filterFn = (game: Game, q: string) => {
      const at = game.gameName.toLowerCase().indexOf(q.toLowerCase())
      return at === -1 ? 0 : at === 0 ? 2 : 1
    }
    // Cobalt Drift is Selected, so the popup opens with it Active.
    const wrapper = mountSelect({ searchable: true, filterFn, modelValue: 'g3' })
    await trigger(wrapper).trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    const search = document.querySelector<HTMLInputElement>('[data-slot="select-search"] input')!
    expect(activeLabel(search)).toBe('Cobalt Drift')

    // Cobalt Drift still matches, but Dune Racer ranks first.
    search.value = 'd'
    search.dispatchEvent(new Event('input'))
    await nextTick()
    expect(activeLabel(search)).toBe('Dune Racer')
    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await nextTick()
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual(['g4'])

    // An empty Query keeps the Active Option.
    await trigger(wrapper).trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    const reopened = document.querySelector<HTMLInputElement>('[data-slot="select-search"] input')!
    reopened.value = 'r'
    reopened.dispatchEvent(new Event('input'))
    await nextTick()
    const matched = activeLabel(reopened)
    reopened.value = ''
    reopened.dispatchEvent(new Event('input'))
    await nextTick()
    expect(activeLabel(reopened)).toBe(matched)
  })

  it('keeps the Active Option on the first match when the parent sends the matches later', async () => {
    const wrapper = mountSelect({ searchable: true, externalFilter: true })
    await trigger(wrapper).trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    const search = document.querySelector<HTMLInputElement>('[data-slot="select-search"] input')!
    expect(activeLabel(search)).toBe('Alpha Strike')

    search.value = 'r'
    search.dispatchEvent(new Event('input'))
    await nextTick()
    // The parent answers later. Alpha Strike is still in the matches, but not first.
    await wrapper.setProps({ items: [games[3]!, games[0]!, games[4]!] })
    await nextTick()
    expect(activeLabel(search)).toBe('Dune Racer')

    // After the user moves the Active Option, new matches leave it where it is.
    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    await nextTick()
    await wrapper.setProps({ items: [games[4]!, games[0]!, games[3]!] })
    await nextTick()
    expect(activeLabel(search)).toBe('Alpha Strike')
  })

  it('leaves items untouched when the parent owns filtering', async () => {
    const wrapper = mountSelect({ searchable: true, externalFilter: true })
    await trigger(wrapper).trigger('keydown', { key: 'c' })
    await nextTick()
    expect(optionLabels()).toHaveLength(games.length)
  })
})

describe('select — keyboard', () => {
  it('opens on ArrowDown without moving DOM focus off the trigger', async () => {
    const wrapper = mountSelect()
    const el = trigger(wrapper)
    ;(el.element as HTMLElement).focus()
    await el.trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    expect(el.attributes('aria-expanded')).toBe('true')
    expect(activeLabel(el.element)).toBe('Alpha Strike')
    // The whole point of aria-activedescendant: the highlight moved, focus did not.
    expect(document.activeElement).toBe(el.element)
  })

  it('skips disabled options and clamps instead of wrapping', async () => {
    const wrapper = mountSelect({ itemDisabled: 'retired' })
    const el = trigger(wrapper)
    await el.trigger('keydown', { key: 'ArrowDown' })
    await el.trigger('keydown', { key: 'ArrowDown' })
    await el.trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    // g3 is disabled, so two steps from g1 lands on g4
    expect(activeLabel(el.element)).toBe('Dune Racer')

    for (let i = 0; i < 10; i++) await el.trigger('keydown', { key: 'ArrowUp' })
    await nextTick()
    expect(activeLabel(el.element)).toBe('Alpha Strike')
  })

  it('jumps to a matching label on a printable character', async () => {
    const wrapper = mountSelect()
    const el = trigger(wrapper)
    await el.trigger('keydown', { key: 'e' })
    await nextTick()
    expect(el.attributes('aria-expanded')).toBe('true')
    expect(activeLabel(el.element)).toBe('Echo Valley')
  })

  it('commits on Enter and closes', async () => {
    const wrapper = mountSelect()
    const el = trigger(wrapper)
    await el.trigger('keydown', { key: 'ArrowDown' })
    await el.trigger('keydown', { key: 'Enter' })
    await nextTick()
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual(['g1'])
    expect(el.attributes('aria-expanded')).toBe('false')
  })

  it('closes on Tab without committing', async () => {
    const wrapper = mountSelect()
    const el = trigger(wrapper)
    await el.trigger('keydown', { key: 'ArrowDown' })
    await el.trigger('keydown', { key: 'Tab' })
    await nextTick()
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    expect(el.attributes('aria-expanded')).toBe('false')
  })
})

describe('select — attrs split', () => {
  /**
   * This one fails silently in a browser: `aria-labelledby` landing on the wrapper div
   * instead of the combobox means a screen reader announces nothing at all.
   */
  it('puts class on the control box and everything else on the trigger', () => {
    const wrapper = mountSelect({}, {
      'class': 'max-w-60',
      'aria-describedby': 'hint',
      'data-probe': 'x',
    })
    const box = wrapper.get('[data-slot="select-control"]')
    const el = trigger(wrapper)

    expect(box.classes()).toContain('max-w-60')
    expect(box.attributes('aria-describedby')).toBeUndefined()
    expect(box.attributes('data-probe')).toBeUndefined()

    expect(el.attributes('aria-describedby')).toBe('hint')
    expect(el.attributes('data-probe')).toBe('x')
    expect(el.classes()).not.toContain('max-w-60')
  })

  it('adds `pt.trigger` to the trigger, and keeps its own wiring', () => {
    const wrapper = mountSelect(
      { id: 'game', pt: { trigger: { 'class': 'py-1', 'id': 'other', 'role': 'button', 'aria-haspopup': 'menu', 'data-probe': 'pt' } } },
      { 'class': 'w-32', 'data-probe': 'attrs' },
    )
    const el = trigger(wrapper)

    expect(el.classes()).toEqual(expect.arrayContaining(['select-trigger', 'py-1']))
    expect(wrapper.get('[data-slot="select-control"]').classes()).toContain('w-32')
    expect(el.attributes('id')).toBe('game')
    expect(el.attributes('role')).toBe('combobox')
    expect(el.attributes('aria-haspopup')).toBe('listbox')
    expect(el.attributes('data-probe')).toBe('attrs')
  })

  it('accepts a class string as `pt.trigger`', () => {
    const el = trigger(mountSelect({ pt: { trigger: 'py-1 text-sm' } }))
    expect(el.classes()).toEqual(expect.arrayContaining(['select-trigger', 'py-1', 'text-sm']))
  })
})

describe('select — multiple', () => {
  it('toggles without closing, and clears', async () => {
    const host = document.createElement('div')
    host.className = 'popovers'
    document.body.appendChild(host)
    const wrapper = mount(Select, {
      props: { items: games, itemLabel: 'gameName', itemValue: 'gameId', multiple: true, clearable: true },
      attachTo: document.body,
      global: { directives: { clickOutside } },
    })
    const el = wrapper.get('[data-slot="select-trigger"]')

    await el.trigger('keydown', { key: 'ArrowDown' })
    await el.trigger('keydown', { key: 'Enter' })
    await nextTick()
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([['g1']])
    expect(el.attributes('aria-expanded')).toBe('true')

    await el.trigger('keydown', { key: 'Enter' })
    await nextTick()
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([[]])
  })

  it('renders no clear button when there is nothing to clear', () => {
    const wrapper = mount(Select, {
      props: { items: games, itemLabel: 'gameName', itemValue: 'gameId', multiple: true, clearable: true },
      global: { directives: { clickOutside } },
    })
    // An empty select must not add a tab stop between fields.
    expect(wrapper.find('[data-slot="clear"]').exists()).toBe(false)
  })
})
