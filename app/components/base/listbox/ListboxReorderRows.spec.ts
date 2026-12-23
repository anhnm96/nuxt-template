import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { mountGlobal } from '../../../../tests/utils/mountGlobal'
import { addPopoverHost } from '../../../../tests/utils/popoverHost'
import Listbox from './Listbox.vue'
import ListboxReorderMenu from './ListboxReorderMenu.vue'
import { reorderRowsComponent } from './reorderRows'

const items = Array.from({ length: 5 }, (_, i) => ({ id: i, name: `Item ${i}` }))

const mounted: { unmount: () => void }[] = []

function mountListbox() {
  setActivePinia(createPinia())
  addPopoverHost()
  const w = mount(Listbox as any, {
    props: { items, itemLabel: 'name', itemValue: 'id', reorderable: true, modelValue: 3, autofocus: true },
    attrs: { 'aria-label': 'Items' },
    attachTo: document.body,
    global: mountGlobal(),
  })
  mounted.push(w)
  return w
}

// The first list that can Reorder loads the Rows for every list after it.
beforeEach(() => {
  reorderRowsComponent.value = undefined
})

afterEach(() => {
  while (mounted.length) mounted.pop()!.unmount()
  document.body.innerHTML = ''
})

it('shows the ordinary Rows until the draggable ones arrive', async () => {
  const w = mountListbox()
  const labels = () => w.findAll('[role="option"]').map(row => row.text())
  const activeLabel = () => document.getElementById(w.get('[role="listbox"]').attributes('aria-activedescendant')!)?.textContent?.trim()
  const before = labels()
  expect(before).toEqual(items.map(item => item.name))
  expect(w.findAll('[data-slot="listbox-reorder-handle"]')).toHaveLength(items.length)
  await nextTick()
  expect(w.find('[data-slot="listbox-drag-list"]').exists()).toBe(false)
  expect(activeLabel()).toBe('Item 3')

  await vi.waitFor(() => expect(w.find('[data-slot="listbox-drag-list"]').exists()).toBe(true))
  expect(labels()).toEqual(before)
  expect(activeLabel()).toBe('Item 3')
})

it('keeps an open Reorder menu beside its Row when the draggable Rows arrive', async () => {
  const w = mountListbox()
  await w.findAll('[data-slot="listbox-reorder-handle"]')[1]!.trigger('click')
  const anchor = () => w.getComponent(ListboxReorderMenu).props('anchor') as HTMLElement
  const before = anchor()
  await vi.waitFor(() => expect(w.find('[data-slot="listbox-drag-list"]').exists()).toBe(true))
  await nextTick()
  expect(before.isConnected).toBe(false)
  expect(anchor().closest('[role="option"]')?.textContent?.trim()).toBe('Item 1')
  expect(anchor().isConnected).toBe(true)
})
