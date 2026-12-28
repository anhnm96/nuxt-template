import type { VueWrapper } from '@vue/test-utils'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createBlock, h, nextTick, openBlock, withCtx } from 'vue'
import { countUpdates } from '../../../../tests/utils/countUpdates'
import { testI18n } from '../../../../tests/utils/i18n'
import { isPressCancelled } from '../../../../tests/utils/isPressCancelled'
import { mountGlobal } from '../../../../tests/utils/mountGlobal'
import { addPopoverHost } from '../../../../tests/utils/popoverHost'
import Listbox from './Listbox.vue'
import { loadReorderRows } from './reorderRows'

const fruits = [
  { id: 'apple', name: 'Apple' },
  { id: 'banana', name: 'Banana', locked: true },
  { id: 'cherry', name: 'Cherry', words: ['red'] },
  { id: 'date', name: 'Date' },
]

function mountListbox(props: Record<string, unknown> = {}, slots: Record<string, any> = {}, attrs: Record<string, unknown> = {}) {
  // A generic component infers its types from literal props only. These are spread from a record.
  const wrapper: VueWrapper = mount(Listbox as any, {
    props: {
      'items': fruits,
      'itemLabel': 'name',
      'itemValue': 'id',
      'itemDisabled': 'locked',
      'itemKeywords': 'words',
      'onUpdate:modelValue': (value: unknown) => wrapper.setProps({ modelValue: value }),
      ...props,
    },
    attrs: { 'aria-label': 'Fruit', ...attrs },
    slots,
    attachTo: document.body,
    global: { plugins: [testI18n()] },
  }) as VueWrapper
  return wrapper
}

const list = (w: VueWrapper) => w.get<HTMLElement>('[role="listbox"]')
const field = (w: VueWrapper) => w.get<HTMLInputElement>('[role="combobox"]')
const rows = (w: VueWrapper) => w.findAll('[role="option"]')
const row = (w: VueWrapper, label: string) => rows(w).find(r => r.text() === label)!
const active = (w: VueWrapper) => w.find('[data-active]').exists() ? w.get('[data-active]').text() : null
const model = (w: VueWrapper) => (w.props() as any).modelValue
const updates = (w: VueWrapper) => w.emitted('update:modelValue') ?? []

async function press(w: VueWrapper, key: string, init: Record<string, unknown> = {}) {
  await list(w).trigger('keydown', { key, ...init })
}
async function focusList(w: VueWrapper) {
  list(w).element.focus()
  await nextTick()
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('listbox, single', () => {
  it('leaves the keys of a control in a row to the control', async () => {
    const w = mountListbox({}, { option: ({ option }: any) => h('button', { 'data-control': option.key }) })
    await focusList(w)
    const button = w.get<HTMLElement>('[data-control="cherry"]')
    for (const key of ['Enter', ' ', 'End', 'Escape']) {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
      button.element.dispatchEvent(event)
      expect(event.defaultPrevented).toBe(false)
    }
    await nextTick()
    expect(updates(w)).toHaveLength(0)
    expect(rows(w)[0]!.attributes('data-active')).toBeDefined()
  })

  it('selects the clicked Option, and a second click keeps it', async () => {
    const w = mountListbox()
    await row(w, 'Cherry').trigger('click')
    expect(model(w)).toBe('cherry')
    expect(row(w, 'Cherry').attributes('aria-selected')).toBe('true')
    await row(w, 'Cherry').trigger('click')
    expect(model(w)).toBe('cherry')
    expect(updates(w)).toHaveLength(1)
  })

  it('moves with the arrows and selects only on Space or Enter', async () => {
    const w = mountListbox()
    await focusList(w)
    expect(active(w)).toBe('Apple')
    await press(w, 'End')
    expect(active(w)).toBe('Date')
    expect(updates(w)).toHaveLength(0)
    await press(w, 'Enter')
    expect(model(w)).toBe('date')
    await press(w, 'Home')
    await press(w, ' ')
    expect(model(w)).toBe('apple')
  })

  it('starts on the Selected Option when the list gets the focus', async () => {
    const w = mountListbox({ modelValue: 'date' })
    expect(active(w)).toBeNull()
    await focusList(w)
    expect(active(w)).toBe('Date')
    expect(list(w).attributes('aria-activedescendant')).toBe(row(w, 'Date').attributes('id'))
  })

  it('reaches a disabled Option and does not select it', async () => {
    const w = mountListbox()
    await focusList(w)
    await press(w, 'ArrowDown')
    expect(active(w)).toBe('Banana')
    expect(row(w, 'Banana').attributes('aria-disabled')).toBe('true')
    await press(w, 'Enter')
    await press(w, ' ')
    await row(w, 'Banana').trigger('click')
    expect(updates(w)).toHaveLength(0)
  })

  it('finds a Label by Typeahead', async () => {
    const w = mountListbox()
    await focusList(w)
    await press(w, 'c')
    expect(active(w)).toBe('Cherry')
  })

  it('emits the whole Item without `itemValue`', async () => {
    const w = mountListbox({ itemValue: undefined, itemKey: 'id' })
    await row(w, 'Date').trigger('click')
    expect(model(w)).toEqual(fruits[3])
  })

  it('ignores `selectAll` and Ctrl+A', async () => {
    const w = mountListbox({ selectAll: true })
    expect(rows(w)).toHaveLength(4)
    await focusList(w)
    await press(w, 'a', { ctrlKey: true })
    expect(updates(w)).toHaveLength(0)
  })
})

describe('listbox, multiple', () => {
  it('casts a bare `multiple` attribute', async () => {
    const w = mountListbox({ multiple: '' })
    await row(w, 'Date').trigger('click')
    expect(model(w)).toEqual(['date'])
    expect(list(w).attributes('aria-multiselectable')).toBe('true')
  })

  it('toggles with a click and with Space', async () => {
    const w = mountListbox({ multiple: true, modelValue: ['apple'] })
    await row(w, 'Cherry').trigger('click')
    expect(model(w)).toEqual(['apple', 'cherry'])
    await press(w, ' ')
    expect(model(w)).toEqual(['apple'])
  })

  it('starts on the first Option, not on a Selected Option', async () => {
    const w = mountListbox({ multiple: true, modelValue: ['date'] })
    await focusList(w)
    expect(active(w)).toBe('Apple')
  })

  it('selects a range with Shift and skips a disabled Option', async () => {
    const w = mountListbox({ multiple: true })
    await row(w, 'Apple').trigger('click')
    await row(w, 'Date').trigger('click', { shiftKey: true })
    expect(model(w)).toEqual(['apple', 'cherry', 'date'])
  })

  it('selects with Shift and an arrow, and passes over a disabled Option', async () => {
    const w = mountListbox({ multiple: true })
    await focusList(w)
    await press(w, 'ArrowDown', { shiftKey: true })
    expect(active(w)).toBe('Banana')
    expect(updates(w)).toHaveLength(0)
    await press(w, 'ArrowDown', { shiftKey: true })
    expect(model(w)).toEqual(['cherry'])
  })

  it('selects and clears all with Ctrl+A, and keeps a disabled Selected Option and an unknown Value', async () => {
    const w = mountListbox({ multiple: true, modelValue: ['banana', 'gone'] })
    await focusList(w)
    await press(w, 'a', { ctrlKey: true })
    expect(model(w)).toEqual(['banana', 'gone', 'apple', 'cherry', 'date'])
    await press(w, 'a', { ctrlKey: true })
    expect(model(w)).toEqual(['banana', 'gone'])
  })

  it('shows the state of the select-all Row and toggles it', async () => {
    const w = mountListbox({ multiple: true, selectAll: true, modelValue: ['apple'] })
    const all = () => row(w, 'Select all')
    const box = () => all().get<HTMLInputElement>('input').element
    expect(all().attributes('aria-checked')).toBe('mixed')
    expect(box().indeterminate).toBe(true)
    await all().trigger('click')
    expect(model(w)).toEqual(['apple', 'cherry', 'date'])
    expect(all().attributes('aria-checked')).toBe('true')
    expect(box().indeterminate).toBe(false)
    // The click made the Row the Active Option.
    await press(w, ' ')
    expect(model(w)).toEqual([])
  })

  it('does not add the select-all Row to a range', async () => {
    const w = mountListbox({ multiple: true, selectAll: true })
    await row(w, 'Cherry').trigger('click')
    await press(w, 'Home', {})
    await press(w, 'ArrowDown', { shiftKey: true })
    await press(w, 'ArrowUp', { shiftKey: true })
    expect(active(w)).toBe('Select all')
    expect(model(w)).toEqual(['cherry', 'apple'])
  })

  it('follows `multiple` when it changes', async () => {
    const w = mountListbox({ modelValue: null })
    await w.setProps({ multiple: true, modelValue: ['apple'] })
    await row(w, 'Date').trigger('click')
    expect(model(w)).toEqual(['apple', 'date'])
  })

  it('uses a checkbox when multiple, a tick when single, and `indicator` over both', async () => {
    const w = mountListbox({ multiple: true })
    expect(w.findAll('input[type="checkbox"]')).toHaveLength(4)
    await w.setProps({ indicator: 'tick' })
    expect(w.findAll('input[type="checkbox"]')).toHaveLength(0)
    await w.setProps({ indicator: undefined, multiple: false })
    expect(w.findAll('input[type="checkbox"]')).toHaveLength(0)
  })
})

describe('listbox, a held key is one press', () => {
  it.each([{ key: 'Enter' }, { key: ' ' }, { key: 'a', ctrlKey: true }])('in the list, for $key', async (init) => {
    const w = mountListbox({ multiple: true })
    await focusList(w)
    await press(w, init.key, init)
    await press(w, init.key, { ...init, repeat: true })
    expect(updates(w)).toHaveLength(1)
  })

  it('in the search field', async () => {
    const w = mountListbox({ multiple: true, searchable: true })
    field(w).element.focus()
    await nextTick()
    await field(w).trigger('keydown', { key: 'Enter' })
    await field(w).trigger('keydown', { key: 'Enter', repeat: true })
    expect(updates(w)).toHaveLength(1)
  })
})

describe('listbox, search', () => {
  it('keeps the focus on a press beside the field, and the field takes its press', () => {
    const w = mountListbox({ searchable: true })
    expect(isPressCancelled(w.get('[data-slot="listbox-search"]').element)).toBe(true)
    expect(isPressCancelled(field(w).element)).toBe(false)
  })

  it('filters by Label and keywords, and Enter selects the first match', async () => {
    const w = mountListbox({ searchable: true })
    field(w).element.focus()
    await field(w).setValue('red')
    expect(rows(w).map(r => r.text())).toEqual(['Cherry'])
    expect(active(w)).toBe('Cherry')
    expect(field(w).attributes('aria-activedescendant')).toBe(row(w, 'Cherry').attributes('id'))
    await field(w).trigger('keydown', { key: 'Enter' })
    expect(model(w)).toBe('cherry')
  })

  it('leaves Space to the field, and ignores the Enter of an IME composition', async () => {
    const w = mountListbox({ searchable: true })
    field(w).element.focus()
    await nextTick()
    await field(w).trigger('keydown', { key: ' ' })
    await field(w).trigger('keydown', { key: 'Enter', isComposing: true })
    expect(updates(w)).toHaveLength(0)
  })

  it('clears the search with Escape, and lets the next Escape pass', async () => {
    const w = mountListbox({ searchable: true })
    const passed = vi.fn()
    document.body.addEventListener('keydown', passed)
    await field(w).setValue('red')
    await field(w).trigger('keydown', { key: 'Escape' })
    expect(field(w).element.value).toBe('')
    expect(passed).not.toHaveBeenCalled()
    await field(w).trigger('keydown', { key: 'Escape' })
    expect(passed).toHaveBeenCalledOnce()
    document.body.removeEventListener('keydown', passed)
  })

  it('selects all only what the search matches, and keeps the other Values', async () => {
    const w = mountListbox({ multiple: true, selectAll: true, searchable: true, modelValue: ['apple'] })
    await field(w).setValue('e')
    await field(w).setValue('dat')
    await row(w, 'Select all').trigger('click')
    expect(model(w)).toEqual(['apple', 'date'])
  })

  it('matches and ranks with `filterFn`, which gets the trimmed query', async () => {
    const filterFn = vi.fn((fruit: typeof fruits[number], query: string) => {
      const name = fruit.name.toLowerCase()
      return name.startsWith(query) ? 2 : name.includes(query) ? 1 : 0
    })
    const w = mountListbox({ searchable: true, filterFn })
    await nextTick()
    field(w).element.focus()
    // `red` is a keyword of Cherry, and `filterFn` replaces that match.
    await field(w).setValue('red')
    expect(rows(w)).toHaveLength(0)
    await field(w).setValue(' a ')
    expect(filterFn.mock.lastCall![1]).toBe('a')
    expect(rows(w).map(r => r.text())).toEqual(['Apple', 'Banana', 'Date'])
    await field(w).setValue('e')
    expect(rows(w).map(r => r.text())).toEqual(['Apple', 'Cherry', 'Date'])
    await field(w).setValue('d')
    await field(w).trigger('keydown', { key: 'Enter' })
    expect(model(w)).toBe('date')
  })

  it('fires `search` for each change of the text, and for the Escape that clears it', async () => {
    const w = mountListbox({ searchable: true })
    await field(w).setValue('re')
    await field(w).setValue('re ')
    await field(w).trigger('keydown', { key: 'Escape' })
    await nextTick()
    expect(w.emitted('search')).toEqual([['re'], ['']])
  })

  it('matches kana across scripts', async () => {
    const w = mountListbox({ searchable: true, items: [{ id: 'tokyo', name: 'トウキョウ' }, { id: 'osaka', name: 'おおさか' }] })
    for (const [text, label] of [['とう', 'トウキョウ'], ['ﾄｳ', 'トウキョウ'], ['オオ', 'おおさか']]) {
      await field(w).setValue(text)
      expect(rows(w).map(r => r.text())).toEqual([label])
    }
  })

  it.each([['Windows', 0], ['Android', 1]])('on %s, a composition step gives %s searches', async (platform, count) => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(platform as string)
    const w = mountListbox({ searchable: true })
    await field(w).trigger('compositionstart')
    field(w).element.value = 'che'
    await field(w).trigger('input', { isComposing: true })
    expect(w.emitted('search') ?? []).toHaveLength(count as number)
    await field(w).trigger('compositionend')
    expect(w.emitted('search')).toEqual([['che']])
  })

  it('shows the empty state with the query', async () => {
    const w = mountListbox({ searchable: true }, { empty: ({ query }: { query: string }) => `None for ${query}` })
    await field(w).setValue('zzz ')
    expect(list(w).text()).toBe('None for zzz')
  })
})

describe('listbox, states', () => {
  it('has no keyboard stop and changes nothing while disabled', async () => {
    const w = mountListbox({ disabled: true, searchable: true })
    expect(list(w).attributes('tabindex')).toBeUndefined()
    expect(list(w).attributes('aria-disabled')).toBe('true')
    expect(field(w).element.disabled).toBe(true)
    await row(w, 'Apple').trigger('click')
    expect(updates(w)).toHaveLength(0)
  })

  it('ignores the keys while disabled, also when the list has the focus', async () => {
    // Chromium lets Tab reach a list that scrolls, also without a `tabindex`.
    const w = mountListbox({ disabled: true, multiple: true, modelValue: ['date'] })
    list(w).element.tabIndex = -1
    await focusList(w)
    expect(document.activeElement).toBe(list(w).element)
    expect(active(w)).toBeNull()
    for (const init of [{ key: 'ArrowDown' }, { key: ' ' }, { key: 'Enter' }, { key: 'a', ctrlKey: true }, { key: 'ArrowDown', shiftKey: true }])
      await list(w).trigger('keydown', init)
    expect(updates(w)).toHaveLength(0)
  })

  it('ignores the keys when it becomes disabled while it has the focus', async () => {
    const w = mountListbox()
    await focusList(w)
    await w.setProps({ disabled: true })
    await press(w, 'Enter')
    expect(updates(w)).toHaveLength(0)
  })

  it('says that it is invalid and required', () => {
    const w = mountListbox({ invalid: true, required: true })
    expect(list(w).attributes()).toMatchObject({ 'aria-invalid': 'true', 'aria-required': 'true' })
  })

  it('puts class and style on the box and the other attributes on the list', () => {
    const w = mountListbox({ id: 'fruit' }, {}, { class: 'w-56', style: 'color: red' })
    expect(w.classes()).toContain('w-56')
    expect(w.attributes('style')).toContain('red')
    expect(list(w).attributes()).toMatchObject({ 'id': 'fruit', 'aria-label': 'Fruit' })
    expect(list(w).classes()).not.toContain('w-56')
  })

  it('shows a spinner for a first load, and keeps the Options of a later load', async () => {
    const w = mountListbox({ loading: true, items: [], searchable: true, emptyText: 'Nothing' })
    expect(list(w).attributes('aria-busy')).toBe('true')
    expect(list(w).element.children).toHaveLength(1)
    expect(list(w).text()).not.toContain('Nothing')
    expect(field(w).attributes('aria-controls')).toBe(list(w).attributes('id'))
    await w.setProps({ items: fruits })
    expect(rows(w)).toHaveLength(4)
    expect(list(w).attributes('aria-busy')).toBe('true')
  })

  it('groups the Options and names each Group', () => {
    const w = mountListbox({ itemChildren: 'fruits', itemGroup: 'title', items: [{ title: 'Red', fruits: [fruits[2]] }, { title: 'Other', fruits: [fruits[0]] }] })
    const groups = w.findAll('[role="group"]')
    expect(groups.map(g => document.getElementById(g.attributes('aria-labelledby')!)!.textContent!.trim())).toEqual(['Red', 'Other'])
  })
})

describe('listbox, slots', () => {
  it('renders only the two changed Rows again when the Active Option moves', async () => {
    const option = vi.fn(({ option }: any) => [h('span', option.label)])
    // The output of the compiler for a template with an `#option` slot. Vue treats the slots of
    // `h` and of `mount` as dynamic, so with those every Row renders again.
    const w = mount({
      render() {
        openBlock()
        return createBlock(Listbox as any, { items: fruits, itemLabel: 'name', itemValue: 'id' }, { option: withCtx(option), _: 1 })
      },
    }, { attachTo: document.body, global: { plugins: [testI18n()] } }) as VueWrapper
    await focusList(w)
    option.mockClear()
    await press(w, 'End')
    expect(active(w)).toBe('Date')
    expect(option).toHaveBeenCalledTimes(2)
  })

  // Without an `#option` slot, or with one that comes and goes, the slots of the list are dynamic,
  // so a render of `Listbox` renders every Row.
  describe('without a slot', () => {
    const updatedRows = countUpdates('ListboxOption')

    function mountCounting(props: Record<string, unknown> = {}) {
      return mount(Listbox as any, {
        props: { items: fruits, itemLabel: 'name', itemValue: 'id', ...props },
        attrs: { 'aria-label': 'Fruit' },
        attachTo: document.body,
        global: {
          plugins: [testI18n()],
          mixins: [updatedRows.mixin],
        },
      }) as VueWrapper
    }

    it.each([
      ['the list', { searchable: false }],
      ['the search field', { searchable: true }],
    ])('renders only the two changed Rows again when a key moves the Active Option, from %s', async (_name, props) => {
      const w = mountCounting(props)
      const target = props.searchable ? field(w) : list(w)
      await target.trigger('focus')
      updatedRows.count = 0
      await target.trigger('keydown', { key: 'ArrowDown' })
      expect(target.attributes('aria-activedescendant')).toBe(row(w, 'Banana').attributes('id'))
      expect(updatedRows.count).toBe(2)
    })

    it('renders no Row again when the status changes', async () => {
      vi.useFakeTimers()
      const w = mountCounting({ searchable: true })
      field(w).element.focus()
      await field(w).setValue('a')
      updatedRows.count = 0
      await vi.advanceTimersByTimeAsync(500)
      expect(w.get('[data-slot="list-status"]').text()).toBe('3 results')
      expect(updatedRows.count).toBe(0)
      vi.useRealTimers()
    })
  })

  it('shows the default content for a slot that the consumer does not give', () => {
    expect(rows(mountListbox()).map(r => r.text())).toEqual(['Apple', 'Banana', 'Cherry', 'Date'])
    expect(mountListbox({ items: [], emptyText: 'Nothing' }).text()).toBe('Nothing')
  })
})

describe('listbox, reorderable', () => {
  const handles = (w: VueWrapper) => w.findAll('[data-slot="listbox-reorder-handle"]')
  const handle = (w: VueWrapper, label: string) => row(w, label).get('[data-slot="listbox-reorder-handle"]')
  const labels = (w: VueWrapper) => rows(w).map(r => r.text())
  const orders = (w: VueWrapper) => (w.emitted('update:items') ?? []).map(([items]) => (items as typeof fruits).map(fruit => fruit.id))
  const announcement = (w: VueWrapper) => w.get('[data-slot="listbox-announcement"]').text()
  const menuItems = () => [...document.querySelectorAll<HTMLElement>('[data-slot="listbox-reorder-menu"] [role="menuitem"]')]
  async function settle() {
    await flushPromises()
    await nextTick()
  }
  async function drag(w: VueWrapper, from: number, to: number) {
    const items = w.findAll('.drag-container')
    await items[from]!.trigger('dragstart')
    await items[to]!.trigger('dragenter')
    await items[from]!.trigger('dragend')
    await settle()
  }

  const elderberry = { id: 'elderberry', name: 'Elderberry' }

  function mountReorderable(props: Record<string, unknown> = {}, attrs: Record<string, unknown> = {}, i18n = testI18n()) {
    const wrapper: VueWrapper = mount(Listbox as any, {
      props: {
        'items': fruits,
        'itemLabel': 'name',
        'itemValue': 'id',
        'itemDisabled': 'locked',
        'reorderable': true,
        'onUpdate:items': (items: unknown) => wrapper.setProps({ items }),
        'onUpdate:modelValue': (value: unknown) => wrapper.setProps({ modelValue: value }),
        ...props,
      },
      attrs: { 'aria-label': 'Fruit', ...attrs },
      attachTo: document.body,
      global: mountGlobal({ i18n }),
    }) as VueWrapper
    return wrapper
  }

  // A list loads its draggable Rows on the first use. `ListboxReorderRows.spec.ts` covers the time before.
  beforeAll(loadReorderRows)

  beforeEach(() => {
    setActivePinia(createPinia())
    addPopoverHost()
  })

  it('moves the Active Option with Alt and an arrow, and announces the new position', async () => {
    const w = mountReorderable({ modelValue: 'apple' })
    await focusList(w)
    await press(w, 'ArrowDown', { altKey: true })
    await settle()
    expect(labels(w)).toEqual(['Banana', 'Apple', 'Cherry', 'Date'])
    expect(active(w)).toBe('Apple')
    expect(announcement(w)).toBe('Apple moved to position 2 of 4')
    await press(w, 'ArrowDown', { altKey: true })
    await settle()
    expect(orders(w).at(-1)).toEqual(['banana', 'cherry', 'apple', 'date'])
  })

  it('does not render the handles again when the Active Option moves', async () => {
    const i18n = testI18n()
    // Each render of a handle reads its title.
    const t = vi.spyOn(i18n.global, 't')
    const w = mountReorderable({ modelValue: 'apple' }, {}, i18n)
    await focusList(w)
    const titles = () => t.mock.calls.filter(([key]) => (key as unknown) === 'reorder.item').length
    const before = titles()
    expect(before).toBeGreaterThanOrEqual(fruits.length)
    await press(w, 'ArrowDown')
    expect(active(w)).toBe('Banana')
    expect(titles()).toBe(before)
  })

  it('emits a new array, and changes neither the given one nor the selection', async () => {
    const items = [...fruits]
    const w = mountReorderable({ items, multiple: true, modelValue: ['date', 'apple'] })
    await drag(w, 0, 2)
    expect(orders(w)).toEqual([['banana', 'cherry', 'apple', 'date']])
    expect(items).toEqual(fruits)
    expect(updates(w)).toHaveLength(0)
    expect(row(w, 'Apple').attributes('aria-selected')).toBe('true')
  })

  it('puts the Rows back and announces nothing when the parent keeps its order', async () => {
    const w = mountReorderable({ 'onUpdate:items': () => {} })
    await drag(w, 0, 2)
    expect(orders(w)).toHaveLength(1)
    expect(labels(w)).toEqual(['Apple', 'Banana', 'Cherry', 'Date'])
    expect(announcement(w)).toBe('')
  })

  it('announces a new order that the parent takes later', async () => {
    let next: unknown
    const w = mountReorderable({ 'modelValue': 'apple', 'onUpdate:items': (items: unknown) => next = items })
    await focusList(w)
    await press(w, 'ArrowDown', { altKey: true })
    await settle()
    expect(announcement(w)).toBe('')
    await w.setProps({ items: next })
    await settle()
    expect(announcement(w)).toBe('Apple moved to position 2 of 4')
    expect(active(w)).toBe('Apple')
  })

  it('announces the position that the parent chose', async () => {
    // The parent keeps Apple at the top.
    const w = mountReorderable({ 'onUpdate:items': (items: unknown) => w.setProps({
      items: [fruits[0], ...(items as typeof fruits).filter(fruit => fruit.id !== 'apple')],
    }) })
    await handle(w, 'Date').trigger('click')
    await settle()
    menuItems()[0]!.click()
    await settle()
    expect(labels(w)).toEqual(['Apple', 'Date', 'Banana', 'Cherry'])
    expect(announcement(w)).toBe('Date moved to position 2 of 4')
  })

  it('does not announce a refused order when the Items change later', async () => {
    const w = mountReorderable({ 'modelValue': 'apple', 'onUpdate:items': () => {} })
    await focusList(w)
    await press(w, 'ArrowDown', { altKey: true })
    await settle()
    // Apple is now at the position that the parent refused, but nothing moved it past Banana.
    await w.setProps({ items: [elderberry, ...fruits] })
    await settle()
    expect(announcement(w)).toBe('')
  })

  it('does nothing at the ends of the list', async () => {
    const w = mountReorderable()
    await focusList(w)
    await press(w, 'ArrowUp', { altKey: true })
    await settle()
    expect(orders(w)).toHaveLength(0)
    expect(active(w)).toBe('Apple')
  })

  it('opens the Reorder menu from the handle and does not select the Option', async () => {
    const w = mountReorderable()
    await handle(w, 'Cherry').trigger('mousedown')
    await handle(w, 'Cherry').trigger('click')
    await settle()
    expect(updates(w)).toHaveLength(0)
    expect(menuItems().map(item => item.textContent?.trim())).toEqual(['Move to top', 'Move up', 'Move down', 'Move to bottom'])
    menuItems()[0]!.click()
    await settle()
    expect(orders(w)).toEqual([['cherry', 'apple', 'banana', 'date']])
  })

  describe('when the Items change while the menu is open', () => {
    async function openAndPrepend(label: string) {
      const w = mountReorderable()
      await handle(w, label).trigger('click')
      await settle()
      await w.setProps({ items: [elderberry, ...fruits] })
      await settle()
      return w
    }

    it.each([
      ['up', 1, ['elderberry', 'banana', 'apple', 'cherry', 'date']],
      ['down', 2, ['elderberry', 'apple', 'cherry', 'banana', 'date']],
    ])('moves the Option one row %s from its new position', async (_direction, item, order) => {
      const w = await openAndPrepend('Banana')
      menuItems()[item]!.click()
      await settle()
      expect(orders(w)).toEqual([order])
    })

    it('enables the moves that the new position allows', async () => {
      await openAndPrepend('Apple')
      expect(menuItems().map(item => item.getAttribute('aria-disabled'))).toEqual([null, null, null, null])
    })

    it('closes the menu when its Option goes', async () => {
      const w = mountReorderable()
      await handle(w, 'Banana').trigger('click')
      await settle()
      expect(menuItems()).toHaveLength(4)
      await w.setProps({ items: fruits.filter(fruit => fruit.id !== 'banana') })
      await settle()
      expect(document.querySelector('[data-slot="listbox-reorder-menu"]')).toBeNull()
    })
  })

  describe('when the Items change during a drag', () => {
    /** Drags the Option at `from` over the one at `to`, and changes the Items before the drop. */
    async function dragWithChange(from: number, to: number, items: { id: string, name: string }[]) {
      const w = mountReorderable()
      const containers = w.findAll('.drag-container')
      await containers[from]!.trigger('dragstart')
      await containers[to]!.trigger('dragenter')
      await w.setProps({ items })
      await containers[from]!.trigger('dragend')
      await settle()
      return w
    }

    it('moves the dragged Option, to its place beside the same Option', async () => {
      const w = await dragWithChange(0, 2, [elderberry, ...fruits])
      expect(orders(w)).toEqual([['elderberry', 'banana', 'cherry', 'apple', 'date']])
    })

    it('puts an Option from the top below the new Item when the Option above it is new', async () => {
      const w = await dragWithChange(2, 0, [elderberry, ...fruits])
      expect(orders(w)).toEqual([['elderberry', 'cherry', 'apple', 'banana', 'date']])
    })

    it('moves nothing when the dragged Option goes, and shows the new Items', async () => {
      const w = await dragWithChange(0, 2, fruits.slice(1))
      expect(orders(w)).toHaveLength(0)
      expect(labels(w)).toEqual(['Banana', 'Cherry', 'Date'])
    })

    it('shows later Items when the list stopped the drag', async () => {
      const w = mountReorderable()
      const [first] = w.findAll('.drag-container')
      await first!.trigger('dragstart')
      // The rows unmount, so no `dragend` reaches the list.
      await w.setProps({ disabled: true })
      await w.setProps({ disabled: false, items: [elderberry, ...fruits] })
      await settle()
      expect(labels(w)).toEqual(['Elderberry', 'Apple', 'Banana', 'Cherry', 'Date'])
    })
  })

  it('moves a disabled Option', async () => {
    const w = mountReorderable()
    await handle(w, 'Banana').trigger('click')
    await settle()
    menuItems()[3]!.click()
    await settle()
    expect(orders(w)).toEqual([['apple', 'cherry', 'date', 'banana']])
  })

  it('moves nothing while the Listbox is disabled', async () => {
    const w = mountReorderable({ disabled: true })
    expect(handles(w).every(el => el.attributes('data-disabled') === '')).toBe(true)
    expect(w.find('.drag-container').exists()).toBe(false)
    list(w).element.tabIndex = -1
    await focusList(w)
    await press(w, 'ArrowDown', { altKey: true })
    await handle(w, 'Apple').trigger('click')
    await settle()
    expect(orders(w)).toHaveLength(0)
    expect(menuItems()).toHaveLength(0)
  })

  it('names the keys in `aria-describedby`, beside the ids of the consumer', () => {
    const w = mountReorderable({}, { 'aria-describedby': 'help' })
    const ids = list(w).attributes('aria-describedby')!.split(' ')
    expect(ids[0]).toBe('help')
    expect(document.getElementById(ids[1]!)?.textContent).toBe('Press Alt+Up or Alt+Down to move an item')
  })

  describe('with the select-all Row', () => {
    const all = { multiple: true, selectAll: true, modelValue: [] }

    it('keeps the Row at the top, with no handle, and moves the Options below it', async () => {
      const w = mountReorderable(all)
      expect(handles(w)).toHaveLength(4)
      expect(w.findAll('.drag-container')).toHaveLength(4)
      await drag(w, 3, 0)
      expect(orders(w)).toEqual([['date', 'apple', 'banana', 'cherry']])
      expect(labels(w)).toEqual(['Select all', 'Date', 'Apple', 'Banana', 'Cherry'])
      expect(active(w)).toBe('Date')
      expect(announcement(w)).toBe('Date moved to position 1 of 4')
    })

    it('hovers and clicks the Option under the pointer', async () => {
      const w = mountReorderable(all)
      await focusList(w)
      await row(w, 'Cherry').trigger('mousemove', { movementX: 1 })
      expect(active(w)).toBe('Cherry')
      await row(w, 'Cherry').trigger('mousedown')
      await row(w, 'Cherry').trigger('click')
      expect(model(w)).toEqual(['cherry'])
    })

    it('does not move the Row, and does not move an Option above it', async () => {
      const w = mountReorderable(all)
      await focusList(w)
      await press(w, 'ArrowUp', { altKey: true })
      await press(w, 'ArrowUp')
      expect(active(w)).toBe('Select all')
      await press(w, 'ArrowDown', { altKey: true })
      await settle()
      expect(orders(w)).toHaveLength(0)
    })

    it('reorders a Virtual List, and keeps the Active Option that a scroll hides', async () => {
      const items = Array.from({ length: 1000 }, (_, index) => ({ id: `i${index}`, name: `Item ${index}` }))
      const w = mountReorderable({ ...all, items, virtual: true })
      const el = list(w).element
      async function scroll(top: number) {
        el.scrollTop = top
        await list(w).trigger('scroll')
        await nextTick()
      }
      await focusList(w)
      await press(w, 'ArrowUp')
      expect(active(w)).toBe('Select all')
      await scroll(16_000)
      expect(active(w)).toBe('Select all')
      await press(w, 'End')
      await press(w, 'ArrowUp', { altKey: true })
      await settle()
      expect(orders(w)[0]!.slice(-3)).toEqual(['i997', 'i999', 'i998'])
      expect(active(w)).toBe('Item 999')
      await scroll(0)
      expect(active(w)).toBe('Item 999')
      expect(labels(w).slice(0, 2)).toEqual(['Select all', 'Item 0'])
      expect(w.findAll('[data-slot="listbox-drag-list"]')).toHaveLength(1)
    })

    it('drags an Option of a Virtual List to the place under the select-all Row', async () => {
      const items = Array.from({ length: 1000 }, (_, index) => ({ id: `i${index}`, name: `Item ${index}` }))
      const w = mountReorderable({ ...all, items, virtual: true })
      await nextTick()
      await drag(w, 2, 0)
      expect(orders(w)[0]!.slice(0, 4)).toEqual(['i2', 'i0', 'i1', 'i3'])
      expect(labels(w).slice(0, 3)).toEqual(['Select all', 'Item 2', 'Item 0'])
    })
  })

  describe('during a search', () => {
    async function tryToMove(w: VueWrapper, query: string) {
      await field(w).setValue(query)
      await focusList(w)
      await press(w, 'ArrowDown', { altKey: true })
      await settle()
      return { orders: orders(w).length, disabled: handles(w)[0]!.attributes('data-disabled') === '' }
    }

    it('cannot Reorder while the search hides an Option', async () => {
      expect(await tryToMove(mountReorderable({ searchable: true }), 'e')).toEqual({ orders: 0, disabled: true })
    })

    it('does not move an Option with Alt and an arrow in the search field', async () => {
      const w = mountReorderable({ searchable: true })
      field(w).element.focus()
      await nextTick()
      await field(w).trigger('keydown', { key: 'ArrowDown', altKey: true })
      await settle()
      expect(orders(w)).toHaveLength(0)
    })

    it('ends the search when the field goes', async () => {
      const w = mountReorderable({ searchable: true })
      await field(w).setValue('cherry')
      expect(rows(w)).toHaveLength(1)
      await w.setProps({ searchable: false })
      expect(rows(w)).toHaveLength(4)
      expect(handles(w)[0]!.attributes('data-disabled')).toBeUndefined()
    })

    it('can Reorder while the search matches every Option', async () => {
      expect(await tryToMove(mountReorderable({ searchable: true, filterFn: () => true }), 'e')).toEqual({ orders: 1, disabled: false })
    })

    it('cannot Reorder while `filterFn` shows every Option in another order', async () => {
      const filterFn = (fruit: { id: string }) => fruit.id === 'date' ? 2 : 1
      const w = mountReorderable({ searchable: true, filterFn })
      expect(await tryToMove(w, 'd')).toEqual({ orders: 0, disabled: true })
      expect(rows(w)).toHaveLength(4)
    })
  })

  it.each([
    ['itemGroup', { itemGroup: 'group', items: fruits.map(fruit => ({ ...fruit, group: 'All' })) }],
    ['itemChildren', { itemChildren: 'fruits', itemGroup: 'title', items: [{ title: 'All', fruits }] }],
  ])('refuses Groups from `%s` and warns', (_name, props) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const w = mountReorderable(props)
    expect(rows(w)).toHaveLength(4)
    expect(handles(w)).toHaveLength(0)
    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('[Listbox] `reorderable` does not work with'))
    warn.mockRestore()
  })
})

describe('listbox, autofocus', () => {
  it('focuses the list, or the search field when there is one', async () => {
    const w = mountListbox({ autofocus: true })
    await nextTick()
    expect(document.activeElement).toBe(list(w).element)
    expect(active(w)).toBe('Apple')
    const searchable = mountListbox({ autofocus: true, searchable: true })
    expect(document.activeElement).toBe(field(searchable).element)
  })

  it('keeps the focus on the list when a refetch empties the Options', async () => {
    const w = mountListbox()
    await focusList(w)
    await press(w, 'ArrowDown')
    await w.setProps({ loading: true, items: [] })
    expect(document.activeElement).toBe(list(w).element)
    expect(list(w).attributes('aria-activedescendant')).toBeUndefined()
    await w.setProps({ loading: false, items: fruits })
    expect(document.activeElement).toBe(list(w).element)
    expect(active(w)).toBe('Apple')
  })

  it('focuses the list during a first load, but does not take the focus from the user', async () => {
    const w = mountListbox({ autofocus: true, loading: true, items: [] })
    await w.setProps({ loading: false, items: fruits })
    expect(document.activeElement).toBe(list(w).element)

    const other = document.body.appendChild(document.createElement('button'))
    const w2 = mountListbox({ autofocus: true, loading: true, items: [] })
    other.focus()
    await w2.setProps({ loading: false, items: fruits })
    expect(document.activeElement).toBe(other)
  })

  it('starts on the Selected Option when the Options arrive while the search field has the focus', async () => {
    const w = mountListbox({ autofocus: true, searchable: true, loading: true, items: [], modelValue: 'date' })
    expect(document.activeElement).toBe(field(w).element)
    await w.setProps({ loading: false, items: fruits })
    expect(active(w)).toBe('Date')

    // The user can also move the focus to the field during the load.
    const w2 = mountListbox({ searchable: true, loading: true, items: [], modelValue: 'cherry' })
    field(w2).element.focus()
    await w2.setProps({ loading: false, items: fruits })
    expect(active(w2)).toBe('Cherry')
  })

  it('knows that it has the focus, so hover moves the Active Option', async () => {
    const w = mountListbox({ autofocus: true })
    await nextTick()
    await row(w, 'Cherry').trigger('mousemove', { movementX: 1 })
    expect(active(w)).toBe('Cherry')
    // WebKit sends this one when the list scrolls under a pointer that rests.
    await row(w, 'Apple').trigger('mousemove')
    expect(active(w)).toBe('Cherry')
  })

  it('announces a search with no match', async () => {
    vi.useFakeTimers()
    const w = mountListbox({ autofocus: true, searchable: true })
    await field(w).setValue('zzz')
    await vi.advanceTimersByTimeAsync(500)
    expect(w.get('[data-slot="list-status"]').text()).toBe('No results')
    vi.useRealTimers()
  })

  it('takes no focus without the prop', () => {
    mountListbox()
    expect(document.activeElement).toBe(document.body)
  })
})
