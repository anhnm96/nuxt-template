import type { VueWrapper } from '@vue/test-utils'
import { enableAutoUnmount, mount } from '@vue/test-utils'
import { testI18n } from '../../../../tests/utils/i18n'
import { mountGlobal } from '../../../../tests/utils/mountGlobal'
import { addPopoverHost, removePopoverHosts } from '../../../../tests/utils/popoverHost'
import Autocomplete from '../autocomplete/Autocomplete.vue'
import Select from '../select/Select.vue'
import Listbox from './Listbox.vue'

/** What `Listbox`, `Select` and `Autocomplete` share for a screen reader: names, status and default texts. */

const items = [
  { id: 'jp', name: 'Japan' },
  { id: 'fr', name: 'France' },
  { id: 'de', name: 'Germany' },
]

function mountControl(component: unknown, props: Record<string, unknown> = {}, i18n = testI18n()) {
  addPopoverHost()
  // The label is before the control, as in a form, so it is in the document when the control mounts.
  const label = document.createElement('label')
  label.htmlFor = 'country'
  label.textContent = 'Country'
  document.body.append(label)
  return mount(component as any, {
    props: { items, itemLabel: 'name', itemValue: 'id', id: 'country', ...props },
    attachTo: document.body,
    global: mountGlobal({ i18n }),
  }) as VueWrapper
}

const status = (w: VueWrapper) => w.get('[data-slot="list-status"]').text()
const listbox = () => document.querySelector('[role="listbox"]')!
const triggerOf = (w: VueWrapper) => w.get('[data-slot="select-trigger"]')
const searchField = () => document.querySelector<HTMLInputElement>('[data-slot="select-search"] input')!

async function type(field: HTMLInputElement, text: string) {
  field.value = text
  field.dispatchEvent(new Event('input', { bubbles: true }))
  await nextTick()
}

async function settle(time = 500) {
  await vi.advanceTimersByTimeAsync(time)
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  removePopoverHosts()
  document.body.innerHTML = ''
  vi.useRealTimers()
})
// After the hook above, because the last `afterEach` runs first.
enableAutoUnmount(afterEach)

describe('names', () => {
  it('keeps the trigger of a searchable Select a combobox, so its value is not lost', async () => {
    const w = mountControl(Select, { searchable: true, modelValue: 'jp' })
    const trigger = triggerOf(w)
    expect(trigger.attributes('role')).toBe('combobox')
    expect(trigger.text()).toBe('Japan')

    await trigger.trigger('click')
    const field = searchField()
    expect(trigger.attributes('aria-controls')).toBe(listbox().id)
    // The field has the focus, so only the field names the Active Option.
    expect(trigger.attributes('aria-activedescendant')).toBeUndefined()
    expect(field.getAttribute('aria-activedescendant')).toBeTruthy()
  })

  it.each([
    ['Select', Select, '[data-slot="select-trigger"]'],
    ['Autocomplete', Autocomplete, '[data-slot="autocomplete-input"]'],
  ])('gives the popup of %s the name of the control, and not its value', async (_name, component, control) => {
    const w = mountControl(component, { modelValue: 'jp' })
    await w.get(control).trigger('keydown', { key: 'ArrowDown' })
    expect(listbox().getAttribute('aria-label')).toBe('Country')
    expect(listbox().hasAttribute('aria-labelledby')).toBe(false)
  })

  it('gives the search field of a Select the name of the trigger', async () => {
    const w = mountControl(Select, { searchable: true })
    await triggerOf(w).trigger('click')
    expect(searchField().getAttribute('aria-label')).toBe('Country')
  })

  it('gives the search field of a Listbox the name of the list', () => {
    const w = mountControl(Listbox, { 'searchable': true, 'aria-label': 'Fruit' })
    expect(w.get('input').attributes('aria-label')).toBe('Fruit')
  })

  it.each([
    ['Select', Select],
    ['Autocomplete', Autocomplete],
    ['Listbox', Listbox],
  ])('warns in development when %s has no name', (name, component) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    mountControl(component, { 'aria-label': 'Fruit', 'id': 'named' })
    expect(warn).not.toHaveBeenCalled()
    mountControl(component, { id: 'unnamed' })
    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(`[${name}] has no accessible name`))
  })
})

describe('status', () => {
  it('has its region in the document before a Select opens', () => {
    const region = mountControl(Select).get('[data-slot="list-status"]')
    expect(region.attributes('role')).toBe('status')
    expect(region.text()).toBe('')
  })

  it('says how many Options a search matches, after the typing stops', async () => {
    const w = mountControl(Select, { searchable: true, multiple: true, selectAll: true })
    await triggerOf(w).trigger('click')
    await settle()
    expect(status(w)).toBe('')

    const field = searchField()
    await type(field, 'an')
    await settle(499)
    expect(status(w)).toBe('')
    await settle(1)
    // Japan, France and Germany. The select-all Row is not a match.
    expect(status(w)).toBe('3 results')

    await type(field, 'jap')
    await settle()
    expect(status(w)).toBe('1 result')

    await type(field, 'zzz')
    await settle()
    expect(status(w)).toBe('No results')
  })

  it('is empty again after a close, so a later open does not repeat it', async () => {
    const w = mountControl(Select, { searchable: true })
    const trigger = triggerOf(w)
    await trigger.trigger('click')
    await type(searchField(), 'zzz')
    await settle()
    expect(status(w)).toBe('No results')
    await trigger.trigger('click')
    await settle(0)
    expect(status(w)).toBe('')
  })

  it('says that an Autocomplete loads, and then the result', async () => {
    const w = mountControl(Autocomplete, { items: [], loading: true, externalFilter: true })
    await type(w.get<HTMLInputElement>('input').element, 'jap')
    await settle()
    expect(status(w)).toBe('Loading…')
    await w.setProps({ items: [items[0]], loading: false })
    await settle()
    expect(status(w)).toBe('1 result')
  })

  it.each([['Select', Select], ['Autocomplete', Autocomplete]])('says that a %s loads its next page', async (_name, component) => {
    // The test DOM has no layout, so the end of the list is in view.
    const w = mountControl(component, { loadMore: () => new Promise(() => {}) })
    await w.get('[role="combobox"]').trigger('click')
    await settle()
    expect(status(w)).toBe('Loading…')
  })

  it('does not count the Options of a filled Autocomplete: its text is not a search', async () => {
    const w = mountControl(Autocomplete, { modelValue: 'jp' })
    await w.get('input').trigger('click')
    await settle()
    expect(document.querySelectorAll('[role="option"]')).toHaveLength(3)
    expect(status(w)).toBe('')
  })

  it('says nothing about a Listbox that the user is not in', async () => {
    const w = mountControl(Listbox, { 'searchable': true, 'aria-label': 'Country' })
    await w.setProps({ items: [] })
    await settle()
    expect(status(w)).toBe('')

    await w.setProps({ items })
    w.get<HTMLInputElement>('input').element.focus()
    await type(w.get<HTMLInputElement>('input').element, 'zzz')
    await settle()
    expect(status(w)).toBe('No results')
  })
})

describe('default texts', () => {
  it('uses the language of the app, and follows it', async () => {
    const i18n = testI18n('ja')
    const w = mountControl(Select, { searchable: true }, i18n)
    expect(triggerOf(w).text()).toBe('項目を選択')
    await triggerOf(w).trigger('click')
    const field = searchField()
    expect(field.placeholder).toBe('検索…')
    await type(field, 'jap')
    await settle()
    expect(status(w)).toBe('検索結果：1件')

    i18n.global.locale.value = 'en'
    await nextTick()
    expect(field.placeholder).toBe('Search…')
  })

  it('uses the prop before the default', () => {
    const w = mountControl(Autocomplete, { placeholder: 'City' }, testI18n('ja'))
    expect(w.get('input').attributes('placeholder')).toBe('City')
  })
})
