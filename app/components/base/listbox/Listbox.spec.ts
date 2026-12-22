import type { VueWrapper } from '@vue/test-utils'
import { mount } from '@vue/test-utils'
import { createBlock, h, nextTick, openBlock, withCtx } from 'vue'
import Listbox from './Listbox.vue'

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

describe('listbox, search', () => {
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
    const w = mountListbox({ loading: true, items: [], searchable: true })
    expect(w.find('[role="listbox"]').exists()).toBe(false)
    expect(field(w).attributes('aria-controls')).toBeUndefined()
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
    }, { attachTo: document.body }) as VueWrapper
    await focusList(w)
    option.mockClear()
    await press(w, 'End')
    expect(active(w)).toBe('Date')
    expect(option).toHaveBeenCalledTimes(2)
  })

  it('shows the default content for a slot that the consumer does not give', () => {
    expect(rows(mountListbox()).map(r => r.text())).toEqual(['Apple', 'Banana', 'Cherry', 'Date'])
    expect(mountListbox({ items: [], emptyText: 'Nothing' }).text()).toBe('Nothing')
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

  it('focuses the list after a first load, but does not take the focus from the user', async () => {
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

  it('takes no focus without the prop', () => {
    mountListbox()
    expect(document.activeElement).toBe(document.body)
  })
})
