import type { DOMWrapper, VueWrapper } from '@vue/test-utils'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { h, nextTick, ref } from 'vue'
import { countUpdates } from '../../../../tests/utils/countUpdates'
import { testI18n } from '../../../../tests/utils/i18n'
import { isPressCancelled } from '../../../../tests/utils/isPressCancelled'
import { mountGlobal } from '../../../../tests/utils/mountGlobal'
import { addPopoverHost } from '../../../../tests/utils/popoverHost'
import { loadReorderRows } from '../listbox/reorderRows'
import TransferList from './TransferList.vue'

interface Column {
  id: string
  label: string
  description?: string
  locked?: boolean
  keywords?: string[]
}

const columns: Column[] = [
  { id: 'name', label: 'Name', locked: true },
  { id: 'email', label: 'Email', description: 'Primary contact address' },
  { id: 'company', label: 'Company', keywords: ['organization'] },
  { id: 'role', label: 'Role' },
  { id: 'plan', label: 'Plan' },
]

function mountList(props: Record<string, unknown> = {}, slots: Record<string, any> = {}, locale: 'en' | 'ja' = 'en') {
  // A generic component infers `I` from literal props only. These props are spread from a record.
  const wrapper = mount(TransferList as any, {
    props: {
      items: columns,
      itemValue: 'id',
      itemLabel: 'label',
      itemDescription: 'description',
      itemDisabled: 'locked',
      itemKeywords: 'keywords',
      modelValue: [],
      ...props,
    },
    slots,
    attachTo: document.body,
    global: mountGlobal({ i18n: testI18n(locale) }),
  }) as VueWrapper
  wrapper.setProps({ 'onUpdate:modelValue': (value: string[]) => wrapper.setProps({ modelValue: value }) })
  return wrapper
}

const panes = (w: VueWrapper) => w.findAll('[data-slot="transfer-list-pane"]')
const available = (w: VueWrapper) => panes(w)[0]!
const chosen = (w: VueWrapper) => panes(w)[1]!
const labels = (pane: DOMWrapper<Element>) => pane.findAll('[role="option"] .font-medium').map(n => n.text())
const count = (pane: DOMWrapper<Element>) => pane.get('[data-slot="transfer-list-count"]').text()
const listbox = (pane: DOMWrapper<Element>) => pane.get<HTMLElement>('[role="listbox"]')
const listName = (pane: DOMWrapper<Element>) => document.getElementById(listbox(pane).attributes('aria-labelledby')!)?.textContent
const row = (pane: DOMWrapper<Element>, label: string) => pane.findAll('[role="option"]').find(r => r.text().includes(label))!
const rowCheckbox = (pane: DOMWrapper<Element>, label: string) => row(pane, label).get<HTMLInputElement>('input[type="checkbox"]')
const selectAll = (pane: DOMWrapper<Element>) => pane.get<HTMLInputElement>('input[type="checkbox"]')
const searchField = (pane: DOMWrapper<Element>) => pane.get<HTMLInputElement>('input[type="search"]')
const toChosen = (w: VueWrapper) => w.get('[data-slot="transfer-list-to-chosen"]')
const toAvailable = (w: VueWrapper) => w.get('[data-slot="transfer-list-to-available"]')
const lastModel = (w: VueWrapper) => w.emitted<string[][]>('update:modelValue')!.at(-1)![0]

afterEach(() => {
  document.body.innerHTML = ''
})

describe('transferList', () => {
  // A list loads its draggable rows on the first use. `ListboxReorderRows.spec.ts` covers the time before.
  beforeAll(loadReorderRows)

  it('leaves the keys of a control in a row to the control', async () => {
    const w = mountList({ modelValue: ['email', 'role'] }, { 'chosen-item': ({ item }: any) => h('button', { 'data-control': item.id }) })
    for (const key of ['Enter', ' ', 'ArrowDown', 'Escape']) {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
      w.get('[data-control="role"]').element.dispatchEvent(event)
      expect(event.defaultPrevented).toBe(false)
    }
    await nextTick()
    expect(chosen(w).findAll('input:checked')).toHaveLength(0)
  })

  it('shows every Item that is not Chosen in the Available List, in items order', () => {
    const w = mountList({ modelValue: ['role'] })
    expect(labels(available(w))).toEqual(['Name', 'Email', 'Company', 'Plan'])
    expect(labels(chosen(w))).toEqual(['Role'])
    expect(count(available(w))).toBe('4')
  })

  it('shows the Chosen List in model order, and skips Keys with no Item', () => {
    const w = mountList({ modelValue: ['plan', 'gone', 'email'] })
    expect(labels(chosen(w))).toEqual(['Plan', 'Email'])
    expect(count(chosen(w))).toBe('2')
  })

  it('appends Transferred Keys to the model in items order, and they arrive unchecked', async () => {
    const w = mountList({ modelValue: ['plan'] })
    await row(available(w), 'Role').trigger('click')
    await row(available(w), 'Email').trigger('click')
    expect(count(available(w))).toBe('2 / 4')

    await toChosen(w).trigger('click')
    expect(lastModel(w)).toEqual(['plan', 'email', 'role'])
    expect(labels(chosen(w))).toEqual(['Plan', 'Email', 'Role'])
    expect(rowCheckbox(chosen(w), 'Email').element.checked).toBe(false)
    expect(count(available(w))).toBe('2')
  })

  it('returns Items to their items position, and keeps Keys with no Item', async () => {
    const w = mountList({ modelValue: ['gone', 'company', 'plan'] })
    await row(chosen(w), 'Company').trigger('click')
    await toAvailable(w).trigger('click')
    expect(lastModel(w)).toEqual(['gone', 'plan'])
    expect(labels(available(w))).toEqual(['Name', 'Email', 'Company', 'Role'])
  })

  it('never checks or moves a Locked Item', async () => {
    const w = mountList({ modelValue: [] })
    expect(rowCheckbox(available(w), 'Name').element.disabled).toBe(true)
    await row(available(w), 'Name').trigger('click')
    expect(count(available(w))).toBe('5')

    await selectAll(available(w)).setValue(true)
    expect(count(available(w))).toBe('4 / 5')
    await toChosen(w).trigger('click')
    expect(labels(available(w))).toEqual(['Name'])
    expect(selectAll(available(w)).element.disabled).toBe(true)
  })

  it('keeps a Locked Item in the Chosen List', async () => {
    const w = mountList({ modelValue: ['name', 'email'] })
    await selectAll(chosen(w)).setValue(true)
    await toAvailable(w).trigger('click')
    expect(lastModel(w)).toEqual(['name'])
  })

  it('checks a range with Shift', async () => {
    const w = mountList()
    await row(available(w), 'Email').trigger('click')
    await row(available(w), 'Plan').trigger('click', { shiftKey: true })
    expect(count(available(w))).toBe('4 / 5')
  })

  describe('checked model', () => {
    const lastChecked = (w: VueWrapper) => w.emitted<Record<string, string[]>[]>('update:checked')!.at(-1)![0]

    it('emits the checks of each list', async () => {
      const w = mountList({ modelValue: ['plan'] })
      await row(available(w), 'Role').trigger('click')
      expect(lastChecked(w)).toEqual({ available: ['role'], chosen: [] })
      await row(chosen(w), 'Plan').trigger('click')
      expect(lastChecked(w)).toEqual({ available: ['role'], chosen: ['plan'] })
    })

    it('shows the checks it is given, and a Transfer drops the moved ones', async () => {
      const w = mountList({ modelValue: [], checked: { available: ['email', 'role'], chosen: [] } })
      expect(rowCheckbox(available(w), 'Email').element.checked).toBe(true)
      expect(count(available(w))).toBe('2 / 5')
      await toChosen(w).trigger('click')
      expect(lastModel(w)).toEqual(['email', 'role'])
      expect(lastChecked(w)).toEqual({ available: [], chosen: [] })
    })

    it('does not emit when a row button moves an unchecked row', async () => {
      const w = mountList({ checked: { available: ['role'], chosen: [] } })
      await row(available(w), 'Email').find('[data-slot="transfer-list-row-transfer"]').trigger('click')
      expect(lastModel(w)).toEqual(['email'])
      expect(w.emitted('update:checked')).toBeUndefined()
    })
  })

  describe('search', () => {
    async function search(pane: DOMWrapper<Element>, text: string) {
      await pane.get('input[type="search"]').setValue(text)
    }

    it('matches the Label and the Keywords, not the description', async () => {
      const w = mountList({ searchable: true })
      await search(available(w), 'organization')
      expect(labels(available(w))).toEqual(['Company'])
      await search(available(w), 'contact')
      expect(available(w).get('[data-slot="transfer-list-empty"]').text()).toBe('No matches')
    })

    it('checks only the matching Items with Select all, and Transfers hidden checks too', async () => {
      const w = mountList({ searchable: true })
      await row(available(w), 'Plan').trigger('click')
      await search(available(w), 'e')
      expect(labels(available(w))).toEqual(['Name', 'Email', 'Role'])

      await selectAll(available(w)).setValue(true)
      expect(count(available(w))).toBe('3 / 5')
      await toChosen(w).trigger('click')
      expect(lastModel(w)).toEqual(['email', 'role', 'plan'])
    })

    it('clears the search when its list has no Items', async () => {
      const w = mountList({ searchable: true, items: columns.slice(1, 2) })
      await search(available(w), 'em')
      await row(available(w), 'Email').trigger('click')
      await toChosen(w).trigger('click')
      expect(available(w).get<HTMLInputElement>('input[type="search"]').element.value).toBe('')
      expect(available(w).get('[data-slot="transfer-list-empty"]').text()).toBe('No items')
    })
  })

  it('keeps the Transfer button focusable when it has nothing to move', async () => {
    const w = mountList()
    expect(toChosen(w).attributes('aria-disabled')).toBe('true')
    await toChosen(w).trigger('click')
    expect(w.emitted('update:modelValue')).toBeUndefined()

    await row(available(w), 'Role').trigger('click')
    expect(toChosen(w).attributes('aria-disabled')).toBe('false')
    ;(toChosen(w).element as HTMLButtonElement).focus()
    await toChosen(w).trigger('click')
    expect(toChosen(w).attributes('aria-disabled')).toBe('true')
    expect(toChosen(w).attributes('disabled')).toBeUndefined()
    expect(document.activeElement).toBe(toChosen(w).element)
  })

  it('announces each Transfer', async () => {
    const w = mountList()
    await row(available(w), 'Role').trigger('click')
    await row(available(w), 'Plan').trigger('click')
    await toChosen(w).trigger('click')
    await flushPromises()
    expect(w.get('[data-slot="transfer-list-announcement"]').text()).toBe('2 items moved to Chosen')
  })

  it('takes its default text from the locale', async () => {
    const w = mountList({}, {}, 'ja')
    expect(listName(available(w))).toBe('選択可能')
    await row(available(w), 'Role').trigger('click')
    await toChosen(w).trigger('click')
    await flushPromises()
    expect(w.get('[data-slot="transfer-list-announcement"]').text()).toBe('1件を選択済みへ移動しました')
  })

  it('names the lists and the buttons from the labels', () => {
    const w = mountList({ availableLabel: 'Hidden columns', chosenLabel: 'Shown columns' })
    expect(listName(available(w))).toBe('Hidden columns')
    expect(selectAll(available(w)).attributes('aria-label')).toBe('Select all in Hidden columns')
    expect(toChosen(w).attributes('aria-label')).toBe('Move checked items to Shown columns')
  })

  it('is one multi-select listbox for each list, with a checkbox that is only a picture', () => {
    const w = mountList({ modelValue: [] })
    const list = listbox(available(w))
    expect(list.attributes('tabindex')).toBe('0')
    expect(list.attributes('aria-multiselectable')).toBe('true')
    expect(row(available(w), 'Email').attributes('aria-selected')).toBe('false')
    const box = rowCheckbox(available(w), 'Email')
    expect(box.attributes('tabindex')).toBe('-1')
    expect(box.element.closest('[aria-hidden="true"]')).not.toBeNull()
  })

  it('keeps an empty list in the Tab order, and shows its empty text in the listbox', () => {
    const w = mountList({ modelValue: [] })
    const list = listbox(chosen(w))
    expect(list.attributes('tabindex')).toBe('0')
    expect(list.attributes('aria-activedescendant')).toBeUndefined()
    expect(list.get('[data-slot="transfer-list-empty"]').text()).toBe('No items')
  })

  it('renders the item and empty slots', () => {
    const w = mountList({ modelValue: [] }, {
      item: ({ item, locked }: { item: Column, locked: boolean }) => h('b', `${item.id}${locked ? '!' : ''}`),
      empty: ({ list }: { list: string }) => h('i', `none in ${list}`),
    })
    expect(available(w).findAll('b').map(b => b.text())).toEqual(['name!', 'email', 'company', 'role', 'plan'])
    expect(chosen(w).text()).toContain('none in chosen')
  })

  describe('item slots of each list', () => {
    const tagged = (tag: string) => ({ item, list }: { item: Column, list: string }) => h('b', `${tag}:${list}:${item.id}`)
    const texts = (pane: DOMWrapper<Element>) => pane.findAll('b').map(b => b.text())

    it('renders each list slot only in its own list', () => {
      const w = mountList({ modelValue: ['email'] }, { 'available-item': tagged('a'), 'chosen-item': tagged('c') })
      expect(texts(available(w))).toEqual(['a:available:name', 'a:available:company', 'a:available:role', 'a:available:plan'])
      expect(texts(chosen(w))).toEqual(['c:chosen:email'])
    })

    it('falls back to #item, then to the Label and the description', () => {
      const w = mountList({ modelValue: ['email'] }, { 'chosen-item': tagged('c') })
      expect(available(w).findAll('b')).toHaveLength(0)
      expect(labels(available(w))).toEqual(['Name', 'Company', 'Role', 'Plan'])

      const both = mountList({ modelValue: ['email'] }, { 'item': tagged('i'), 'chosen-item': tagged('c') })
      expect(texts(available(both))).toEqual(['i:available:name', 'i:available:company', 'i:available:role', 'i:available:plan'])
      expect(texts(chosen(both))).toEqual(['c:chosen:email'])
    })

    it('gives the slot the Label, the description and the state of the row', async () => {
      const seen: Record<string, unknown>[] = []
      const w = mountList({ modelValue: ['email', 'name'] }, {
        'chosen-item': (props: Record<string, unknown>) => {
          seen.push(props)
          return h('b', String(props.label))
        },
      })
      await rowCheckbox(chosen(w), 'Email').trigger('click')
      const last = (label: string) => seen.findLast(p => p.label === label)!
      expect(last('Email')).toMatchObject({ list: 'chosen', label: 'Email', description: 'Primary contact address', checked: true, locked: false })
      expect(last('Name')).toMatchObject({ list: 'chosen', description: undefined, checked: false, locked: true })
    })

    it('keeps the checkbox and the row button around the slot content', () => {
      const w = mountList({ modelValue: ['email'] }, { 'chosen-item': tagged('c') })
      expect(row(chosen(w), 'c:chosen:email').find('input[type="checkbox"]').exists()).toBe(true)
      expect(row(chosen(w), 'c:chosen:email').find('[data-slot="transfer-list-row-transfer"]').exists()).toBe(true)
    })
  })
  describe('list filter', () => {
    it('narrows each list, and runs again when its own state changes', async () => {
      const hideRole = ref(true)
      const filter = (c: Column, list: string) => list === 'chosen' || !hideRole.value || c.id !== 'role'
      const w = mountList({ modelValue: ['plan'], filter })
      expect(labels(available(w))).toEqual(['Name', 'Email', 'Company'])
      expect(labels(chosen(w))).toEqual(['Plan'])
      hideRole.value = false
      await flushPromises()
      expect(labels(available(w))).toEqual(['Name', 'Email', 'Company', 'Role'])
    })

    it('checks only the Visible Items with Select all, and Transfers hidden checks too', async () => {
      const hideRole = ref(false)
      const w = mountList({ filter: (c: Column) => !hideRole.value || c.id !== 'role' })
      await row(available(w), 'Role').trigger('click')
      hideRole.value = true
      await flushPromises()
      await selectAll(available(w)).setValue(true)
      expect(count(available(w))).toBe('4 / 5')
      await toChosen(w).trigger('click')
      expect(lastModel(w)).toEqual(['email', 'company', 'role', 'plan'])
    })

    it('tells the empty slot whether the List Filter hid every Item', () => {
      const w = mountList({ filter: (_c: Column, list: string) => list !== 'available' }, {
        empty: ({ list, filtered }: { list: string, filtered: boolean }) => h('i', `${list}:${filtered}`),
      })
      expect(available(w).get('i').text()).toBe('available:true')
      expect(chosen(w).get('i').text()).toBe('chosen:false')
    })

    it('replaces the search field with the filter slot, and setQuery still searches', async () => {
      const w = mountList({}, {
        filter: ({ list, query, setQuery }: { list: string, query: string, setQuery: (q: string) => void }) =>
          h('button', { class: 'set-query', onClick: () => setQuery('pla') }, `${list}:${query}`),
      })
      expect(w.find('input[type="search"]').exists()).toBe(false)
      await available(w).get('.set-query').trigger('click')
      expect(labels(available(w))).toEqual(['Plan'])
      expect(available(w).get('.set-query').text()).toBe('available:pla')
      expect(chosen(w).get('.set-query').text()).toBe('chosen:')
    })
  })

  describe('row button', () => {
    const rowButton = (pane: DOMWrapper<Element>, label: string) => row(pane, label).find('[data-slot="transfer-list-row-transfer"]')

    it('Transfers only its own Item, and leaves the other checks', async () => {
      const w = mountList({ modelValue: ['plan'] })
      await row(available(w), 'Email').trigger('click')
      await rowButton(available(w), 'Role').trigger('click')
      expect(lastModel(w)).toEqual(['plan', 'role'])
      expect(count(available(w))).toBe('1 / 3')
      expect(rowCheckbox(chosen(w), 'Role').element.checked).toBe(false)
    })

    it('drops the check of the Item it Transfers', async () => {
      const w = mountList()
      await row(available(w), 'Role').trigger('click')
      await rowButton(available(w), 'Role').trigger('click')
      expect(count(available(w))).toBe('4')
      expect(toChosen(w).attributes('aria-disabled')).toBe('true')
    })

    it('returns an Item to its items position', async () => {
      const w = mountList({ modelValue: ['company', 'plan'] })
      await rowButton(chosen(w), 'Company').trigger('click')
      expect(lastModel(w)).toEqual(['plan'])
      expect(labels(available(w))).toEqual(['Name', 'Email', 'Company', 'Role'])
    })

    it('is hidden from the keyboard and a screen reader, has a tooltip, and announces', async () => {
      const w = mountList()
      const button = rowButton(available(w), 'Email')
      expect(button.attributes('tabindex')).toBe('-1')
      expect(button.attributes('aria-hidden')).toBe('true')
      expect(button.attributes('title')).toBe('Move Email to Chosen')
      await button.trigger('click')
      await flushPromises()
      expect(w.get('[data-slot="transfer-list-announcement"]').text()).toBe('1 item moved to Chosen')
    })

    it('updates its tooltip when the other list gets a new label', async () => {
      const w = mountList()
      await w.setProps({ chosenLabel: 'Shown' })
      expect(rowButton(available(w), 'Email').attributes('title')).toBe('Move Email to Shown')
    })

    it('updates its tooltip when the locale changes', async () => {
      // A fixed label, so only the locale changes.
      const w = mountList({ chosenLabel: 'Chosen' })
      ;(w.vm as any).$i18n.locale = 'ja'
      await nextTick()
      expect(rowButton(available(w), 'Email').attributes('title')).toBe('EmailをChosenへ移動')
    })

    it('does not exist on a Locked Item', () => {
      const w = mountList()
      expect(rowButton(available(w), 'Name').exists()).toBe(false)
    })
  })

  describe('keyboard', () => {
    const active = (pane: DOMWrapper<Element>) => {
      const id = listbox(pane).attributes('aria-activedescendant')
      return id ? document.getElementById(id)?.querySelector('.font-medium')?.textContent : undefined
    }
    async function press(target: Pick<DOMWrapper<Element>, 'trigger'>, key: string, init: KeyboardEventInit = {}) {
      await target.trigger('keydown', { key, ...init })
    }
    async function focusList(pane: DOMWrapper<Element>) {
      listbox(pane).element.focus()
      await listbox(pane).trigger('focus')
    }

    it('starts with no Active Option, and focus puts it on the first row', async () => {
      const w = mountList()
      expect(active(available(w))).toBeUndefined()
      await focusList(available(w))
      expect(active(available(w))).toBe('Name')
    })

    it('moves with the arrows without checking, and toggles with Space and Enter', async () => {
      const w = mountList()
      await focusList(available(w))
      await press(listbox(available(w)), 'ArrowDown')
      expect(active(available(w))).toBe('Email')
      expect(count(available(w))).toBe('5')
      await press(listbox(available(w)), ' ')
      expect(row(available(w), 'Email').attributes('aria-selected')).toBe('true')
      await press(listbox(available(w)), 'Enter')
      expect(count(available(w))).toBe('5')
    })

    it('reaches a Locked Item, and never checks it', async () => {
      const w = mountList()
      await focusList(available(w))
      expect(row(available(w), 'Name').attributes('aria-disabled')).toBe('true')
      await press(listbox(available(w)), ' ')
      expect(count(available(w))).toBe('5')
    })

    it('checks each row that Shift+ArrowDown reaches, and a range with Shift+Space', async () => {
      const w = mountList()
      await focusList(available(w))
      await press(listbox(available(w)), 'ArrowDown', { shiftKey: true })
      await press(listbox(available(w)), 'ArrowDown', { shiftKey: true })
      expect(count(available(w))).toBe('2 / 5')

      await press(listbox(available(w)), 'End')
      await press(listbox(available(w)), ' ', { shiftKey: true })
      expect(count(available(w))).toBe('4 / 5')
    })

    it('only checks with Shift+Space, also when the Active Option is checked', async () => {
      const w = mountList()
      await focusList(available(w))
      await press(listbox(available(w)), 'ArrowDown')
      await press(listbox(available(w)), ' ')
      await press(listbox(available(w)), 'End')
      await press(listbox(available(w)), ' ', { shiftKey: true })
      expect(count(available(w))).toBe('4 / 5')
      await press(listbox(available(w)), ' ', { shiftKey: true })
      expect(count(available(w))).toBe('4 / 5')
    })

    it('starts a range from a click, and Ctrl+A clears the anchor', async () => {
      const w = mountList()
      await row(available(w), 'Email').trigger('click')
      await focusList(available(w))
      await press(listbox(available(w)), 'End')
      await press(listbox(available(w)), ' ', { shiftKey: true })
      expect(count(available(w))).toBe('4 / 5')

      await press(listbox(available(w)), 'a', { ctrlKey: true })
      expect(count(available(w))).toBe('5')
      await press(listbox(available(w)), ' ', { shiftKey: true })
      expect(count(available(w))).toBe('1 / 5')
    })

    it('does not move the Active Option on hover while the list has no focus', async () => {
      const w = mountList()
      await row(available(w), 'Email').trigger('mousemove', { movementX: 1 })
      expect(active(available(w))).toBeUndefined()
      await focusList(available(w))
      await row(available(w), 'Role').trigger('mousemove', { movementX: 1 })
      expect(active(available(w))).toBe('Role')
    })

    it('moves the Active Option to a clicked row, also when the click gives the focus', async () => {
      const w = mountList()
      await focusList(available(w))
      await row(available(w), 'Email').trigger('mousemove', { movementX: 1 })
      expect(active(available(w))).toBe('Email')
      ;(document.activeElement as HTMLElement).blur()
      await row(available(w), 'Role').trigger('mousemove', { movementX: 1 })
      await row(available(w), 'Role').trigger('mousedown')
      await row(available(w), 'Role').trigger('click')
      expect(active(available(w))).toBe('Role')
      expect(row(available(w), 'Role').attributes('aria-selected')).toBe('true')
    })

    it('moves the Active Option on a press, before the click', async () => {
      const w = mountList()
      await nextTick()
      await focusList(available(w))
      await row(available(w), 'Role').trigger('mousedown')
      expect(active(available(w))).toBe('Role')
      expect(row(available(w), 'Role').attributes('aria-selected')).toBe('false')
      await row(available(w), 'Name').trigger('mousedown')
      await row(available(w), 'Name').trigger('click')
      expect(active(available(w))).toBe('Role')
      expect(row(available(w), 'Name').attributes('aria-selected')).toBe('false')
    })

    it('does not make an Active Option from a search while the list has no focus', async () => {
      const w = mountList({}, {
        filter: ({ setQuery }: { setQuery: (q: string) => void }) => h('button', { class: 'set-query', onClick: () => setQuery('pla') }),
      })
      await available(w).get('.set-query').trigger('click')
      expect(labels(available(w))).toEqual(['Plan'])
      expect(active(available(w))).toBeUndefined()
    })

    it('toggles every Visible Item that is not locked with Ctrl+A', async () => {
      const w = mountList()
      await focusList(available(w))
      await press(listbox(available(w)), 'a', { ctrlKey: true })
      expect(count(available(w))).toBe('4 / 5')
      await press(listbox(available(w)), 'a', { ctrlKey: true })
      expect(count(available(w))).toBe('5')
    })

    it('gives the Active Option to the row now at its position after a Transfer', async () => {
      const w = mountList()
      await focusList(available(w))
      await press(listbox(available(w)), 'ArrowDown')
      await press(listbox(available(w)), ' ')
      await toChosen(w).trigger('click')
      expect(active(available(w))).toBe('Company')
    })

    describe('search field', () => {
      it('is a combobox that controls the list', () => {
        const w = mountList({ searchable: true })
        const input = searchField(available(w))
        expect(input.attributes('role')).toBe('combobox')
        expect(input.attributes('aria-expanded')).toBe('true')
        expect(input.attributes('aria-controls')).toBe(listbox(available(w)).attributes('id'))
      })

      it('moves the Active Option with the arrows, toggles with Enter, and keeps Space and Home', async () => {
        const w = mountList({ searchable: true })
        const input = searchField(available(w))
        await input.trigger('focus')
        await press(input, 'ArrowDown')
        expect(input.attributes('aria-activedescendant')).toBe(row(available(w), 'Email').attributes('id'))
        await press(input, 'Enter')
        expect(count(available(w))).toBe('1 / 5')
        await press(input, ' ')
        await press(input, 'Home')
        expect(active(available(w))).toBe('Email')
        expect(count(available(w))).toBe('1 / 5')
      })

      it('renders only the two changed rows again when a key moves the Active Option', async () => {
        const rows = countUpdates('ListboxOption')
        const w = mount(TransferList as any, {
          props: { items: columns, itemValue: 'id', itemLabel: 'label', modelValue: [], searchable: true },
          attachTo: document.body,
          global: { ...mountGlobal(), mixins: [rows.mixin] },
        }) as VueWrapper
        const input = searchField(available(w))
        await input.trigger('focus')
        rows.count = 0
        await press(input, 'ArrowDown')
        expect(input.attributes('aria-activedescendant')).toBe(row(available(w), 'Email').attributes('id'))
        expect(rows.count).toBe(2)
      })

      it('ignores the Enter that ends an IME composition', async () => {
        const w = mountList({ searchable: true })
        const input = searchField(available(w))
        await input.trigger('focus')
        await press(input, 'ArrowDown')
        await input.trigger('keydown', { key: 'Enter', isComposing: true })
        expect(count(available(w))).toBe('5')
      })

      it('puts the Active Option on the first match, and clears the search with Escape', async () => {
        const w = mountList({ searchable: true })
        const input = searchField(available(w))
        input.element.focus()
        await input.setValue('pl')
        expect(active(available(w))).toBe('Plan')
        await press(input, 'Escape')
        expect(input.element.value).toBe('')
      })

      it('gives a field in the filter slot the same keys and ARIA through fieldProps', async () => {
        const w = mountList({}, {
          filter: ({ query, setQuery, fieldProps }: { query: string, setQuery: (q: string) => void, fieldProps: Record<string, unknown> }) =>
            h('input', { ...fieldProps, type: 'search', value: query, onInput: (e: Event) => setQuery((e.target as HTMLInputElement).value) }),
        })
        const input = searchField(available(w))
        expect(input.attributes('role')).toBe('combobox')
        expect(input.attributes('aria-controls')).toBe(listbox(available(w)).attributes('id'))
        await input.trigger('focus')
        await press(input, 'ArrowDown')
        expect(input.attributes('aria-activedescendant')).toBe(row(available(w), 'Email').attributes('id'))
        await press(input, 'Enter')
        expect(count(available(w))).toBe('1 / 5')
        input.element.focus()
        await input.setValue('pl')
        expect(active(available(w))).toBe('Plan')
        await press(input, 'Escape')
        expect(labels(available(w))).toEqual(['Name', 'Email', 'Company', 'Role', 'Plan'])
      })
    })
  })

  describe('status', () => {
    const status = (pane: DOMWrapper<Element>) => pane.get('[data-slot="list-status"]').text()
    const settle = () => vi.advanceTimersByTimeAsync(500)

    beforeEach(() => {
      vi.useFakeTimers()
    })

    afterEach(() => {
      vi.useRealTimers()
    })

    it('says how many rows a search matches, only for the list that the user searches', async () => {
      const w = mountList({ searchable: true })
      const input = searchField(available(w))
      input.element.focus()
      await settle()
      expect(status(available(w))).toBe('')

      await input.setValue('e')
      await settle()
      // Name, Email and Role. A Locked Item is a match too.
      expect(status(available(w))).toBe('3 results')
      await input.setValue('zzz')
      await settle()
      expect(status(available(w))).toBe('No matches')
      expect(status(chosen(w))).toBe('')
    })

    it('says that a list has no Items when it takes the focus, and stays silent without it', async () => {
      const w = mountList()
      await settle()
      expect(status(chosen(w))).toBe('')
      listbox(chosen(w)).element.focus()
      await settle()
      expect(status(chosen(w))).toBe('No items')
      listbox(available(w)).element.focus()
      await settle()
      expect(status(chosen(w))).toBe('')
    })

    it('gives the new count after a Transfer, apart from the announcement of the Transfer', async () => {
      const w = mountList({ searchable: true, mode: 'click' })
      const input = searchField(available(w))
      input.element.focus()
      await input.setValue('e')
      await input.trigger('keydown', { key: 'ArrowDown' })
      await input.trigger('keydown', { key: 'Enter' })
      expect(lastModel(w)).toEqual(['email'])
      await settle()
      expect(w.get('[data-slot="transfer-list-announcement"]').text()).toBe('1 item moved to Chosen')
      expect(status(available(w))).toBe('2 results')
    })
  })

  describe('indicator', () => {
    const mark = (pane: DOMWrapper<Element>, label: string) => row(pane, label).get('.select-option-check')

    it('shows a check mark, not a checkbox, with `tick`', async () => {
      const w = mountList({ indicator: 'tick' })
      expect(available(w).findAll('[role="option"] input[type="checkbox"]')).toHaveLength(0)
      expect(mark(available(w), 'Email').element.children).toHaveLength(0)
      await row(available(w), 'Email').trigger('click')
      expect(row(available(w), 'Email').attributes('aria-selected')).toBe('true')
      expect(mark(available(w), 'Email').element.children).toHaveLength(1)
      await toChosen(w).trigger('click')
      expect(lastModel(w)).toEqual(['email'])
    })

    it('keeps the Select all checkbox with `tick`', async () => {
      const w = mountList({ indicator: 'tick' })
      expect(available(w).findAll('input[type="checkbox"]')).toHaveLength(1)
      await selectAll(available(w)).setValue(true)
      expect((selectAll(available(w)).element as HTMLInputElement).checked).toBe(true)
      expect(row(available(w), 'Email').attributes('aria-selected')).toBe('true')
    })
  })

  describe('click mode', () => {
    const transferAll = (pane: DOMWrapper<Element>) => pane.get('[data-slot="transfer-list-transfer-all"]')
    const activeLabel = (pane: DOMWrapper<Element>) => {
      const id = listbox(pane).attributes('aria-activedescendant')
      return id ? document.getElementById(id)?.querySelector('.font-medium')?.textContent : undefined
    }
    async function focusList(pane: DOMWrapper<Element>) {
      listbox(pane).element.focus()
      await listbox(pane).trigger('focus')
    }

    it('Transfers a row on click, also with Shift, and never a Locked Item', async () => {
      const w = mountList({ mode: 'click', modelValue: ['plan'] })
      await row(available(w), 'Email').trigger('click', { shiftKey: true })
      expect(lastModel(w)).toEqual(['plan', 'email'])
      expect(labels(available(w))).toEqual(['Name', 'Company', 'Role'])

      await row(chosen(w), 'Plan').trigger('click')
      expect(lastModel(w)).toEqual(['email'])

      await row(available(w), 'Name').trigger('click')
      expect(lastModel(w)).toEqual(['email'])
    })

    it('Transfers one row for a held Enter, although the next row becomes the Active Option', async () => {
      const w = mountList({ mode: 'click' })
      const list = listbox(available(w))
      await focusList(available(w))
      await list.trigger('keydown', { key: 'ArrowDown' })
      await list.trigger('keydown', { key: 'Enter' })
      await list.trigger('keydown', { key: 'Enter', repeat: true })
      expect(lastModel(w)).toEqual(['email'])
    })

    it('is a listbox of actions: no checks, no selected state, and a hint', () => {
      const w = mountList({ mode: 'click', searchable: true })
      const list = listbox(available(w))
      expect(list.attributes('aria-multiselectable')).toBeUndefined()
      expect(row(available(w), 'Email').attributes('aria-selected')).toBeUndefined()
      expect(available(w).findAll('input[type="checkbox"]')).toHaveLength(0)
      expect(available(w).findAll('.select-option-check')).toHaveLength(0)
      expect(listName(available(w))).toBe('Available')

      const hint = document.getElementById(list.attributes('aria-describedby')!)
      expect(hint?.textContent).toBe('Press Enter to move an item to Chosen')
      expect(available(w).get('input[type="search"]').attributes('aria-describedby')).toBe(hint?.id)
    })

    it('shows no row button and no buttons between the lists, and a chevron as a picture', () => {
      const w = mountList({ mode: 'click' })
      expect(w.findAll('[data-slot="transfer-list-row-transfer"]')).toHaveLength(0)
      expect(w.find('[data-slot="transfer-list-to-chosen"]').exists()).toBe(false)
      expect(w.find('[data-slot="transfer-list-to-available"]').exists()).toBe(false)
      expect(row(available(w), 'Email').get('[data-slot="transfer-list-row-hint"]').attributes('aria-hidden')).toBe('true')
      expect(row(available(w), 'Name').find('[data-slot="transfer-list-row-hint"]').exists()).toBe(false)
    })

    it('never writes `v-model:checked`, keeps the Keys it gets, and counts only the Items', async () => {
      const onChecked = vi.fn()
      const w = mountList({ 'mode': 'click', 'checked': { available: ['email'], chosen: [] }, 'onUpdate:checked': onChecked })
      expect(count(available(w))).toBe('5')
      await row(available(w), 'Email').trigger('click')
      await transferAll(available(w)).trigger('click')
      expect(onChecked).not.toHaveBeenCalled()
    })

    it('passes `checked: false` to the item slot', () => {
      const w = mountList(
        { mode: 'click', checked: { available: ['email'], chosen: [] } },
        { item: ({ label, checked }: { label: string, checked: boolean }) => h('span', { class: 'font-medium' }, `${label}:${checked}`) },
      )
      expect(labels(available(w))).toContain('Email:false')
    })

    it('Transfers all the Visible Items that are not locked, and names the button', async () => {
      const w = mountList({ mode: 'click', searchable: true })
      expect(transferAll(available(w)).attributes('aria-label')).toBe('Move all to Chosen')
      await available(w).get('input[type="search"]').setValue('e')
      await transferAll(available(w)).trigger('click')
      expect(lastModel(w)).toEqual(['email', 'role'])
    })

    it('keeps the header button focusable when it has nothing to Transfer', async () => {
      const w = mountList({ mode: 'click', modelValue: [] })
      const button = transferAll(chosen(w))
      expect(button.attributes('aria-disabled')).toBe('true')
      expect(button.attributes('disabled')).toBeUndefined()
      await button.trigger('click')
      expect(w.emitted('update:modelValue')).toBeUndefined()
      expect(transferAll(available(w)).attributes('aria-disabled')).toBe('false')
    })

    it('Transfers the Active Option with Enter and Space, on the list and in the search field', async () => {
      const w = mountList({ mode: 'click', searchable: true })
      await focusList(available(w))
      await listbox(available(w)).trigger('keydown', { key: 'ArrowDown' })
      await listbox(available(w)).trigger('keydown', { key: 'Enter' })
      expect(lastModel(w)).toEqual(['email'])
      // The row now at that position becomes the Active Option.
      expect(activeLabel(available(w))).toBe('Company')
      await listbox(available(w)).trigger('keydown', { key: ' ' })
      expect(lastModel(w)).toEqual(['email', 'company'])

      await available(w).get('input[type="search"]').trigger('keydown', { key: 'Enter' })
      expect(lastModel(w)).toEqual(['email', 'company', 'role'])
    })

    it('does nothing with Ctrl+A, and only moves the Active Option with Shift and an arrow', async () => {
      const w = mountList({ mode: 'click' })
      await focusList(available(w))
      await listbox(available(w)).trigger('keydown', { key: 'a', ctrlKey: true })
      await listbox(available(w)).trigger('keydown', { key: 'ArrowDown', shiftKey: true })
      expect(activeLabel(available(w))).toBe('Email')
      expect(w.emitted('update:modelValue')).toBeUndefined()
    })

    describe('chosenCheckable', () => {
      const props = (more: Record<string, unknown> = {}) => ({ mode: 'click', chosenCheckable: true, modelValue: ['plan', 'role'], ...more })
      const checkArea = (pane: DOMWrapper<Element>, label: string) => row(pane, label).get('.select-option-check')

      it('checks on a click on the checkbox, and Transfers on a click on the rest of the row', async () => {
        const w = mountList(props())
        await checkArea(chosen(w), 'Plan').trigger('click')
        expect(rowCheckbox(chosen(w), 'Plan').element.checked).toBe(true)
        expect(w.emitted('update:modelValue')).toBeUndefined()
        expect(count(chosen(w))).toBe('1 / 2')

        await row(chosen(w), 'Role').trigger('click')
        expect(lastModel(w)).toEqual(['plan'])
      })

      it('checks with Space, Transfers with Enter, and checks with Ctrl+A and a Shift range', async () => {
        const w = mountList(props({ modelValue: ['plan', 'role', 'email'] }))
        await focusList(chosen(w))
        await listbox(chosen(w)).trigger('keydown', { key: ' ' })
        expect(row(chosen(w), 'Plan').attributes('aria-selected')).toBe('true')
        await listbox(chosen(w)).trigger('keydown', { key: 'ArrowDown', shiftKey: true })
        expect(row(chosen(w), 'Role').attributes('aria-selected')).toBe('true')
        await listbox(chosen(w)).trigger('keydown', { key: 'Enter' })
        expect(lastModel(w)).toEqual(['plan', 'email'])

        await listbox(chosen(w)).trigger('keydown', { key: 'a', ctrlKey: true })
        expect(count(chosen(w))).toBe('2 / 2')
      })

      it('shows Select all and the Transfer-all button in the Chosen header, and no button between the lists', () => {
        const w = mountList(props())
        expect(selectAll(chosen(w)).attributes('aria-label')).toBe('Select all in Chosen')
        expect(chosen(w).find('[data-slot="transfer-list-transfer-all"]').exists()).toBe(true)
        expect(available(w).findAll('input[type="checkbox"]')).toHaveLength(0)
        expect(w.find('[data-slot="transfer-list-to-available"]').exists()).toBe(false)
        expect(w.find('[data-slot="transfer-list-to-chosen"]').exists()).toBe(false)
      })

      it('writes only the Chosen side of `v-model:checked`, and a Transfer drops the moved checks', async () => {
        const onChecked = vi.fn()
        const w = mountList(props({ 'checked': { available: ['email'], chosen: [] }, 'onUpdate:checked': onChecked }))
        await row(available(w), 'Email').trigger('click')
        expect(onChecked).not.toHaveBeenCalled()

        await checkArea(chosen(w), 'Plan').trigger('click')
        expect(onChecked).toHaveBeenLastCalledWith({ available: ['email'], chosen: ['plan'] })
        await w.setProps({ checked: { available: ['email'], chosen: ['plan'] } })
        await row(chosen(w), 'Plan').trigger('click')
        expect(onChecked).toHaveBeenLastCalledWith({ available: ['email'], chosen: [] })
      })

      it('always draws a checkbox in the Chosen List, also with `indicator="tick"`', () => {
        const w = mountList(props({ indicator: 'tick' }))
        expect(row(chosen(w), 'Plan').find('input[type="checkbox"]').exists()).toBe(true)
        expect(row(available(w), 'Email').find('.select-option-check').exists()).toBe(false)
      })

      it('makes only the Chosen List multi-select, and gives it its own hint', () => {
        const w = mountList(props())
        expect(listbox(chosen(w)).attributes('aria-multiselectable')).toBe('true')
        expect(row(chosen(w), 'Plan').attributes('aria-selected')).toBe('false')
        expect(listbox(available(w)).attributes('aria-multiselectable')).toBeUndefined()
        const hint = (pane: DOMWrapper<Element>) => document.getElementById(listbox(pane).attributes('aria-describedby')!)?.textContent
        expect(hint(chosen(w))).toBe('Press Enter to move an item to Available, or Space to check it')
        expect(hint(available(w))).toBe('Press Enter to move an item to Chosen')
      })

      it('has no effect in check mode', () => {
        const w = mountList({ chosenCheckable: true, modelValue: ['plan'] })
        expect(w.find('[data-slot="transfer-list-transfer-all"]').exists()).toBe(false)
        expect(w.find('[data-slot="transfer-list-to-available"]').exists()).toBe(true)
        expect(available(w).find('input[type="checkbox"]').exists()).toBe(true)
      })
    })
  })

  describe('virtual', () => {
    const many = Array.from({ length: 1000 }, (_, n) => ({ id: `i${n}`, label: `Item ${n}` }))
    const rows = (pane: DOMWrapper<Element>) => pane.findAll('[role="option"]')
    // `getElementById` finds only a rendered row, so a label here also says that the row is rendered.
    const activeLabel = (pane: DOMWrapper<Element>) => {
      const id = listbox(pane).attributes('aria-activedescendant')
      return id ? document.getElementById(id)?.querySelector('[data-slot="transfer-list-option"]')?.textContent?.trim() : undefined
    }
    async function focusList(pane: DOMWrapper<Element>) {
      listbox(pane).element.focus()
      await listbox(pane).trigger('focus')
    }

    beforeEach(() => {
      // The test DOM has no layout.
      vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(256)
    })

    afterEach(() => {
      vi.restoreAllMocks()
    })

    it('renders only the rows near the view, in each list', () => {
      const w = mountList({ items: many, virtual: true, modelValue: ['i0', 'i1'] })
      // 256 / 32 rows in view, 1 for a row in view in part after a scroll, and 4 after them
      expect(rows(available(w))).toHaveLength(13)
      expect(rows(available(w))[0]!.attributes('aria-setsize')).toBe('998')
      expect(rows(chosen(w))).toHaveLength(2)
      expect(listbox(available(w)).attributes('data-virtual')).toBe('')
    })

    it('scrolls to the Active Option, and keeps it rendered', async () => {
      const w = mountList({ items: many, virtual: true })
      await focusList(available(w))
      await listbox(available(w)).trigger('keydown', { key: 'End' })
      await nextTick()
      // 1000 rows of 32, less the 256 of the view
      expect(listbox(available(w)).element.scrollTop).toBe(31744)
      expect(activeLabel(available(w))).toBe('Item 999')
    })

    it('Reorders in a Virtual List, and keeps the row the Active Option', async () => {
      setActivePinia(createPinia())
      const keys = many.map(item => item.id)
      const w = mountList({ items: many, virtual: true, reorderable: true, modelValue: keys })
      await focusList(chosen(w))
      await listbox(chosen(w)).trigger('keydown', { key: 'End' })
      await nextTick()
      await listbox(chosen(w)).trigger('keydown', { key: 'ArrowUp', altKey: true })
      await flushPromises()
      await nextTick()
      expect(lastModel(w)!.slice(-2)).toEqual(['i999', 'i998'])
      expect(activeLabel(chosen(w))).toBe('Item 999')
    })

    it('writes the order of a drag in a Virtual List', async () => {
      setActivePinia(createPinia())
      const keys = many.map(item => item.id)
      const w = mountList({ items: many, virtual: true, reorderable: true, modelValue: keys })
      const dragRows = chosen(w).findAll('.drag-container')
      expect(dragRows.length).toBeLessThan(many.length)
      await dragRows[0]!.trigger('dragstart')
      await dragRows[2]!.trigger('dragenter')
      await dragRows[0]!.trigger('dragend')
      await flushPromises()
      expect(lastModel(w)!.slice(0, 3)).toEqual(['i1', 'i2', 'i0'])
      expect(lastModel(w)).toHaveLength(many.length)
    })

    it('keeps the Active Option of a reorderable list rendered after a scroll takes it far from the view', async () => {
      setActivePinia(createPinia())
      const keys = many.map(item => item.id)
      const w = mountList({ items: many, virtual: true, reorderable: true, modelValue: keys })
      await focusList(chosen(w))
      await listbox(chosen(w)).trigger('keydown', { key: 'End' })
      await nextTick()
      const list = listbox(chosen(w))
      list.element.scrollTop = 0
      await list.trigger('scroll')
      await nextTick()
      expect(rows(chosen(w))[0]!.text()).toContain('Item 0')
      expect(activeLabel(chosen(w))).toBe('Item 999')
      // one DragList, so the kept row does not mount the Rows again
      expect(chosen(w).findAll('[data-slot="listbox-drag-list"]')).toHaveLength(1)
    })

    it('checks and Transfers the rows that are not rendered', async () => {
      const w = mountList({ items: many, virtual: true })
      await selectAll(available(w)).trigger('change')
      expect(count(available(w))).toBe('1000 / 1000')
      await toChosen(w).trigger('click')
      expect(lastModel(w)).toHaveLength(1000)
      expect(count(chosen(w))).toBe('1000')
    })

    it('does not scroll to the first row when a click gives the focus', async () => {
      const w = mountList({ items: many, virtual: true })
      const list = listbox(available(w))
      list.element.scrollTop = 3000
      await list.trigger('scroll')
      const target = rows(available(w)).find(r => r.text() === 'Item 95')!
      await target.trigger('mousedown')
      await target.trigger('click')
      expect(list.element.scrollTop).toBe(3000)
      expect(activeLabel(available(w))).toBe('Item 95')
      expect(count(available(w))).toBe('1 / 1000')
    })

    it('moves the Active Option to the row at its position after a Transfer', async () => {
      const w = mountList({ items: many, virtual: true })
      await focusList(available(w))
      await listbox(available(w)).trigger('keydown', { key: 'End' })
      await listbox(available(w)).trigger('keydown', { key: ' ' })
      await toChosen(w).trigger('click')
      await nextTick()
      expect(activeLabel(available(w))).toBe('Item 998')
      // The row of Item 998 is the last one, at 998 * 32. The view of 256 shows it whole.
      const top = listbox(available(w)).element.scrollTop
      expect(top).toBeLessThanOrEqual(998 * 32)
      expect(top).toBeGreaterThanOrEqual(999 * 32 - 256)
    })

    describe('a height for each list', () => {
      const keys = many.slice(0, 500).map(item => item.id)
      const rowHeight = (pane: DOMWrapper<Element>) => pane.get<HTMLElement>('[role="option"]').element.style.height

      async function scrollEnd(pane: DOMWrapper<Element>) {
        await focusList(pane)
        await listbox(pane).trigger('keydown', { key: 'End' })
        await nextTick()
        return listbox(pane).element.scrollTop
      }

      it('lays out the rows of each list at the height of that list', async () => {
        const w = mountList({ items: many, virtual: { optionHeight: { available: 40, chosen: 48 } }, modelValue: keys })
        expect(rowHeight(available(w))).toBe('40px')
        expect(rowHeight(chosen(w))).toBe('48px')
        // 500 rows in each list, less the 256 of the view
        expect(await scrollEnd(available(w))).toBe(500 * 40 - 256)
        expect(await scrollEnd(chosen(w))).toBe(500 * 48 - 256)
      })

      it('gives one number to both lists', () => {
        const w = mountList({ items: many, virtual: { optionHeight: 40 }, modelValue: keys })
        expect(rowHeight(available(w))).toBe('40px')
        expect(rowHeight(chosen(w))).toBe('40px')
      })

      it('gives 32px to a list with no height', () => {
        const w = mountList({ items: many, virtual: { optionHeight: { chosen: 48 } }, modelValue: keys })
        expect(rowHeight(available(w))).toBe('32px')
        expect(rowHeight(chosen(w))).toBe('48px')
      })

      it('lays out a reorderable Chosen List at its own height', async () => {
        setActivePinia(createPinia())
        const w = mountList({ items: many, virtual: { optionHeight: { chosen: 48 } }, reorderable: true, modelValue: keys })
        expect(rowHeight(chosen(w))).toBe('48px')
        expect(await scrollEnd(chosen(w))).toBe(500 * 48 - 256)
      })
    })
  })

  describe('reorderable', () => {
    const handle = (pane: DOMWrapper<Element>, label: string) => row(pane, label).get('[data-slot="transfer-list-reorder-handle"]')
    const announcement = (w: VueWrapper) => w.get('[data-slot="transfer-list-announcement"]').text()
    const menuItems = () => [...document.querySelectorAll<HTMLElement>('[data-slot="transfer-list-reorder-menu"] [role="menuitem"]')]
    async function focusList(pane: DOMWrapper<Element>) {
      listbox(pane).element.focus()
      await listbox(pane).trigger('focus')
    }
    async function settle() {
      await flushPromises()
      await nextTick()
    }
    const activeId = (pane: DOMWrapper<Element>) => listbox(pane).attributes('aria-activedescendant')

    beforeEach(() => {
      setActivePinia(createPinia())
      addPopoverHost()
    })

    it('gives a handle to each row of the Chosen List only, Locked Items too', () => {
      const w = mountList({ modelValue: ['name', 'email'], reorderable: true })
      expect(chosen(w).findAll('[data-slot="transfer-list-reorder-handle"]')).toHaveLength(2)
      expect(handle(chosen(w), 'Name').attributes('aria-hidden')).toBe('true')
      expect(available(w).find('[data-slot="transfer-list-reorder-handle"]').exists()).toBe(false)
      expect(mountList({ modelValue: ['email'] }).find('[data-slot="transfer-list-reorder-handle"]').exists()).toBe(false)
    })

    it('moves the Active Option with Alt and an arrow, and announces the new position', async () => {
      const w = mountList({ modelValue: ['email', 'role', 'plan'], reorderable: true })
      await focusList(chosen(w))
      await listbox(chosen(w)).trigger('keydown', { key: 'ArrowDown', altKey: true })
      await settle()
      expect(lastModel(w)).toEqual(['role', 'email', 'plan'])
      expect(labels(chosen(w))).toEqual(['Role', 'Email', 'Plan'])
      expect(announcement(w)).toBe('Email moved to position 2 of 3')
      // The Active Option follows the row, so a second press moves it again.
      await listbox(chosen(w)).trigger('keydown', { key: 'ArrowDown', altKey: true })
      await settle()
      expect(lastModel(w)).toEqual(['role', 'plan', 'email'])
    })

    it('announces nothing when the parent refuses the new order', async () => {
      const w = mountList({ modelValue: ['email', 'role'], reorderable: true })
      await w.setProps({ 'onUpdate:modelValue': () => {} })
      await focusList(chosen(w))
      await listbox(chosen(w)).trigger('keydown', { key: 'ArrowDown', altKey: true })
      await settle()
      expect(lastModel(w)).toEqual(['role', 'email'])
      expect(labels(chosen(w))).toEqual(['Email', 'Role'])
      expect(announcement(w)).toBe('')
    })

    it('does nothing at the end of the list, and does not move the Active Option', async () => {
      const w = mountList({ modelValue: ['email', 'role'], reorderable: true })
      await focusList(chosen(w))
      await listbox(chosen(w)).trigger('keydown', { key: 'ArrowUp', altKey: true })
      await settle()
      expect(w.emitted('update:modelValue')).toBeUndefined()
      expect(activeId(chosen(w))).toBe(row(chosen(w), 'Email').attributes('id'))
    })

    it('does not Reorder the Available List with Alt and an arrow', async () => {
      const w = mountList({ modelValue: ['plan'], reorderable: true })
      await focusList(available(w))
      await listbox(available(w)).trigger('keydown', { key: 'ArrowDown', altKey: true })
      await settle()
      expect(w.emitted('update:modelValue')).toBeUndefined()
      expect(labels(available(w))).toEqual(['Name', 'Email', 'Company', 'Role'])
    })

    it('names the keys through aria-describedby on the Chosen List only', () => {
      const w = mountList({ modelValue: ['email'], reorderable: true })
      const ids = listbox(chosen(w)).attributes('aria-describedby')!.split(' ')
      expect(ids.map(id => document.getElementById(id)?.textContent)).toContain('Press Alt+Up or Alt+Down to move an item')
      expect(listbox(available(w)).attributes('aria-describedby')).toBeUndefined()
    })

    it('makes the row of the handle the Active Option on a press', async () => {
      const w = mountList({ modelValue: ['email', 'role', 'plan'], reorderable: true })
      await focusList(chosen(w))
      await handle(chosen(w), 'Role').trigger('mousedown')
      expect(activeId(chosen(w))).toBe(row(chosen(w), 'Role').attributes('id'))
    })

    it('keeps the default of a press on the handle, so a drag can start, and cancels a press on the row', async () => {
      const w = mountList({ modelValue: ['email', 'role'], reorderable: true })
      expect(isPressCancelled(handle(chosen(w), 'Role').element)).toBe(false)
      expect(isPressCancelled(row(chosen(w), 'Role').get('[data-slot="transfer-list-option"]').element)).toBe(true)
    })

    it('makes the Row of a Locked Item the Active Option on a press of its handle', async () => {
      const w = mountList({ modelValue: ['email', 'name'], reorderable: true })
      await focusList(chosen(w))
      await handle(chosen(w), 'Name').trigger('mousedown')
      expect(activeId(chosen(w))).toBe(row(chosen(w), 'Name').attributes('id'))
    })

    it('writes a Key that the model holds twice once', async () => {
      const w = mountList({ modelValue: ['email', 'role', 'email'], reorderable: true })
      await focusList(chosen(w))
      await listbox(chosen(w)).trigger('keydown', { key: 'ArrowDown', altKey: true })
      await settle()
      expect(lastModel(w)).toEqual(['role', 'email'])
    })

    it('moves a Locked Item', async () => {
      const w = mountList({ modelValue: ['name', 'email'], reorderable: true })
      await focusList(chosen(w))
      await listbox(chosen(w)).trigger('keydown', { key: 'ArrowDown', altKey: true })
      await settle()
      expect(lastModel(w)).toEqual(['email', 'name'])
    })

    it('moves a Locked Item from its menu', async () => {
      const w = mountList({ modelValue: ['name', 'email'], reorderable: true })
      await handle(chosen(w), 'Name').trigger('mousedown')
      await handle(chosen(w), 'Name').trigger('click')
      await settle()
      menuItems()[2]!.click()
      await settle()
      expect(lastModel(w)).toEqual(['email', 'name'])
    })

    it('moves a Locked Item by a drag', async () => {
      const w = mountList({ modelValue: ['name', 'email'], reorderable: true })
      const rows = chosen(w).findAll('.drag-container')
      await rows[0]!.trigger('dragstart')
      await rows[1]!.trigger('dragenter')
      await rows[0]!.trigger('dragend')
      await settle()
      expect(lastModel(w)).toEqual(['email', 'name'])
    })

    it('keeps a Key with no Item at its place in the model', async () => {
      const w = mountList({ modelValue: ['plan', 'gone', 'email', 'role'], reorderable: true })
      await focusList(chosen(w))
      await listbox(chosen(w)).trigger('keydown', { key: 'ArrowDown', altKey: true })
      await settle()
      expect(lastModel(w)).toEqual(['email', 'gone', 'plan', 'role'])
    })

    it('opens the Reorder menu from the handle, with the moves at the ends disabled', async () => {
      const w = mountList({ modelValue: ['email', 'role', 'plan'], reorderable: true })
      await handle(chosen(w), 'Email').trigger('mousedown')
      await handle(chosen(w), 'Email').trigger('click')
      await settle()
      expect(menuItems().map(item => item.textContent?.trim())).toEqual(['Move to top', 'Move up', 'Move down', 'Move to bottom'])
      expect(menuItems().map(item => item.getAttribute('aria-disabled'))).toEqual(['true', 'true', null, null])
      menuItems()[3]!.click()
      await settle()
      expect(lastModel(w)).toEqual(['role', 'plan', 'email'])
      expect(announcement(w)).toBe('Email moved to position 3 of 3')
    })

    it('does not Transfer the row on a click of the handle in click mode', async () => {
      const w = mountList({ modelValue: ['email', 'role'], reorderable: true, mode: 'click' })
      await handle(chosen(w), 'Email').trigger('click')
      await settle()
      expect(w.emitted('update:modelValue')).toBeUndefined()
      expect(menuItems()).toHaveLength(4)
    })

    it('cannot Reorder while the search hides an Item', async () => {
      const w = mountList({ modelValue: ['email', 'role', 'plan'], reorderable: true, searchable: true })
      await chosen(w).get('input[type="search"]').setValue('e')
      await settle()
      expect(handle(chosen(w), 'Email').attributes('data-disabled')).toBe('')
      await focusList(chosen(w))
      await listbox(chosen(w)).trigger('keydown', { key: 'ArrowDown', altKey: true })
      await handle(chosen(w), 'Email').trigger('click')
      await settle()
      expect(w.emitted('update:modelValue')).toBeUndefined()
      expect(menuItems()).toHaveLength(0)
    })

    it('Reorders while the search matches every Item', async () => {
      const w = mountList({ modelValue: ['email', 'role', 'plan'], reorderable: true, searchable: true })
      // Each Label has an `l`.
      await chosen(w).get('input[type="search"]').setValue('l')
      await settle()
      expect(handle(chosen(w), 'Email').attributes('data-disabled')).toBeUndefined()
      await focusList(chosen(w))
      await listbox(chosen(w)).trigger('keydown', { key: 'ArrowDown', altKey: true })
      await settle()
      expect(lastModel(w)).toEqual(['role', 'email', 'plan'])
    })

    it('cannot Reorder while the List Filter hides an Item', async () => {
      const w = mountList({ modelValue: ['email', 'role', 'plan'], reorderable: true, filter: (c: Column) => c.id !== 'role' })
      expect(handle(chosen(w), 'Email').attributes('data-disabled')).toBe('')
      await focusList(chosen(w))
      await listbox(chosen(w)).trigger('keydown', { key: 'ArrowDown', altKey: true })
      await settle()
      expect(w.emitted('update:modelValue')).toBeUndefined()
    })

    it('writes the order of a drag on the drop', async () => {
      const w = mountList({ modelValue: ['email', 'role', 'plan'], reorderable: true })
      const rows = chosen(w).findAll('.drag-container')
      await rows[0]!.trigger('dragstart')
      await rows[2]!.trigger('dragenter')
      expect(w.emitted('update:modelValue')).toBeUndefined()
      await rows[0]!.trigger('dragend')
      await settle()
      expect(lastModel(w)).toEqual(['role', 'plan', 'email'])
      expect(announcement(w)).toBe('Email moved to position 3 of 3')
    })

    it('puts the rows back when the drag ends with no drop', async () => {
      const w = mountList({ modelValue: ['email', 'role', 'plan'], reorderable: true })
      const rows = chosen(w).findAll('.drag-container')
      await rows[0]!.trigger('dragstart')
      await rows[2]!.trigger('dragenter')
      await rows[0]!.trigger('dragend', { dataTransfer: { dropEffect: 'none' } })
      await settle()
      expect(w.emitted('update:modelValue')).toBeUndefined()
      expect(labels(chosen(w))).toEqual(['Email', 'Role', 'Plan'])
    })
  })
})
