import type { VueWrapper } from '@vue/test-utils'
import type { Ref } from 'vue'
import type { TreeDropTargetByKey, TreeExposed } from './Tree.vue'
import { flushPromises, mount } from '@vue/test-utils'
import { createSSRApp, defineComponent, h, nextTick, reactive, ref, shallowRef, watchEffect } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { isApplePlatform, readModifiers } from '~/utils/modifiers'
import { testI18n } from '../../../../tests/utils/i18n'
import Tree from './Tree.vue'
import { moveTreeItems } from './treeMove'

interface Entry {
  id: string
  label: string
  children?: Entry[]
  disabled?: boolean
}

/**
 * Two Parent Nodes have the Label `2000s`. They are different Nodes because their Keys differ.
 * `2010s` is an empty Parent Node.
 */
function makeItems(): Entry[] {
  return [
    {
      id: 'movies',
      label: 'Movies',
      children: [
        {
          id: 'action',
          label: 'Action',
          children: [
            { id: 'action-2000s', label: '2000s', children: [{ id: 'gladiator', label: 'Gladiator' }] },
            { id: 'action-2010s', label: '2010s', children: [] },
          ],
        },
        { id: 'comedy', label: 'Comedy', disabled: true, children: [{ id: 'superbad', label: 'Superbad' }] },
      ],
    },
    { id: 'music', label: 'Music', children: [{ id: 'rock', label: 'Rock' }] },
    { id: 'passwords', label: 'passwords.txt' },
  ]
}

/** The mount options of a Tree. Roving focus lives in the DOM, so each test attaches its mount. */
function attach(locale?: 'en' | 'ja') {
  return { attachTo: document.body, global: { plugins: [testI18n(locale)] } }
}

const mounted: VueWrapper<any>[] = []

afterEach(() => {
  while (mounted.length) mounted.pop()!.unmount()
  document.body.innerHTML = ''
})

interface HostOptions {
  /** Each render reads these again. `reactive({ items })` with a `ref` lets a test replace the array. */
  props?: Record<string, any>
  /** Binds `v-model` with this initial value. Omit for a Tree with no model. */
  model?: unknown
  expanded?: Key[]
  slots?: Record<string, (props: any) => any>
}

function mountTree(options: HostOptions = {}) {
  const model = ref(options.model)
  const expanded = ref<Key[]>(options.expanded ?? [])
  const hasModel = 'model' in options
  // One array for every render: a new array of Items that are not reactive makes every Node again.
  const items = makeItems()
  const wrapper = mount(defineComponent({
    render: () => h(Tree as any, {
      'aria-label': 'Library',
      'items': items,
      'itemKey': 'id',
      'itemDisabled': 'disabled',
      'expanded': expanded.value,
      'onUpdate:expanded': (value: Key[]) => {
        expanded.value = value
      },
      ...(hasModel && {
        'modelValue': model.value,
        'onUpdate:modelValue': (value: unknown) => {
          model.value = value
        },
      }),
      ...options.props,
    }, options.slots),
  }), attach())
  mounted.push(wrapper)
  return { wrapper, model, expanded }
}

function rows() {
  return [...document.querySelectorAll<HTMLElement>('[role="treeitem"]')]
}

function row(label: string, index = 0) {
  const found = rows().filter(el => el.querySelector('[data-slot="tree-label"]')?.textContent?.trim() === label)
  if (!found[index]) throw new Error(`No row "${label}" #${index}`)
  return found[index]
}

function checkbox(label: string) {
  return row(label).querySelector<HTMLElement>('[data-slot="tree-checkbox"]')!
}

/** The rows with `tabindex="0"`. */
function tabStops() {
  return rows().filter(el => el.tabIndex === 0)
}

function labels() {
  return rows().map(el => el.querySelector('[data-slot="tree-label"]')?.textContent?.trim())
}

function focusedLabel() {
  const active = document.activeElement as HTMLElement | null
  return active?.getAttribute('role') === 'treeitem'
    ? active.querySelector('[data-slot="tree-label"]')?.textContent?.trim()
    : undefined
}

async function press(key: string, init: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
  document.activeElement!.dispatchEvent(event)
  await settle()
  return event
}

/** The template ref of the Tree that a test mounted last. */
function exposed() {
  return mounted.at(-1)!.findComponent(Tree).vm as unknown as TreeExposed
}

/** The text of the live region. */
const announcement = () => document.querySelector('[role="status"]')!.textContent!.trim()

/** Two updates: the parent answers a write, and the Tree renders the answer. */
async function settle() {
  await nextTick()
  await nextTick()
}

function dataTransfer() {
  return { effectAllowed: '', dropEffect: '', setData: vi.fn(), setDragImage: vi.fn() }
}

function drag(type: string, target: Element, point: { x?: number, y?: number } = {}, transfer = dataTransfer()) {
  const event = new Event(type, { bubbles: true, cancelable: true }) as DragEvent
  Object.defineProperties(event, {
    clientX: { value: point.x ?? 100 },
    clientY: { value: point.y ?? 0 },
    dataTransfer: { value: transfer },
  })
  target.dispatchEvent(event)
  return event
}

/** Each row with a Drop Target, as `after Rock`. */
function dropPositions() {
  return rows()
    .filter(el => el.dataset.dropPosition)
    .map(el => `${el.dataset.dropPosition} ${el.querySelector('[data-slot="tree-label"]')!.textContent!.trim()}`)
}

async function focusRow(label: string) {
  row(label).focus()
  await nextTick()
}

describe('Tree — structure', () => {
  it('starts collapsed and shows only the root Nodes', () => {
    mountTree()
    expect(labels()).toEqual(['Movies', 'Music', 'passwords.txt'])
  })

  it('sets the ARIA tree attributes on each row', () => {
    mountTree({ expanded: ['movies', 'action'] })
    expect(document.querySelector('[role="tree"]')!.getAttribute('aria-label')).toBe('Library')
    const action = row('Action')
    expect(action.getAttribute('aria-level')).toBe('2')
    expect(action.getAttribute('aria-posinset')).toBe('1')
    expect(action.getAttribute('aria-setsize')).toBe('2')
    expect(action.getAttribute('aria-expanded')).toBe('true')
    expect(row('passwords.txt').hasAttribute('aria-expanded')).toBe(false)
  })

  it('treats an empty children array as a Parent Node', () => {
    mountTree({ expanded: ['movies', 'action'] })
    expect(row('2010s').getAttribute('aria-expanded')).toBe('false')
  })

  it('keeps two Nodes with the same Label apart by Key', async () => {
    const { expanded } = mountTree({ expanded: ['movies', 'action'] })
    row('2000s').click()
    await nextTick()
    expect(expanded.value).toContain('action-2000s')
    expect(labels()).toContain('Gladiator')
  })

  it('warns when it has no accessible name', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    mountTree({ props: { 'aria-label': ' ' } })
    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('[Tree] has no accessible name'))
  })

  it('has one tab stop, on the first Node by default', () => {
    mountTree()
    expect(tabStops().map(el => el.textContent?.trim())).toEqual(['Movies'])
  })
})

describe('Tree — expansion', () => {
  it('toggles a Parent Node on a click on its row when it is not bound', async () => {
    mountTree()
    row('Music').click()
    await nextTick()
    expect(labels()).toEqual(['Movies', 'Music', 'Rock', 'passwords.txt'])
    row('Music').click()
    await nextTick()
    expect(labels()).toEqual(['Movies', 'Music', 'passwords.txt'])
  })

  it('follows `expanded` from the parent', async () => {
    const { wrapper, expanded } = mountTree()
    expanded.value = ['music']
    await wrapper.vm.$nextTick()
    expect(labels()).toContain('Rock')
  })

  it('lets a disabled Parent Node expand', async () => {
    mountTree({ expanded: ['movies'] })
    row('Comedy').click()
    await nextTick()
    expect(labels()).toContain('Superbad')
  })
})

describe('Tree — keyboard', () => {
  it('moves over the Visible Nodes with Up, Down, Home and End', async () => {
    mountTree({ expanded: ['music'] })
    await focusRow('Movies')
    await press('ArrowDown')
    expect(focusedLabel()).toBe('Music')
    await press('ArrowDown')
    expect(focusedLabel()).toBe('Rock')
    await press('End')
    expect(focusedLabel()).toBe('passwords.txt')
    await press('ArrowDown')
    expect(focusedLabel()).toBe('passwords.txt')
    await press('Home')
    expect(focusedLabel()).toBe('Movies')
  })

  it('expands with Right, then moves to the first child', async () => {
    mountTree()
    await focusRow('Movies')
    await press('ArrowRight')
    expect(row('Movies').getAttribute('aria-expanded')).toBe('true')
    expect(focusedLabel()).toBe('Movies')
    await press('ArrowRight')
    expect(focusedLabel()).toBe('Action')
  })

  it('collapses with Left, then moves to the parent', async () => {
    mountTree({ expanded: ['movies', 'action'] })
    await focusRow('Action')
    await press('ArrowLeft')
    expect(row('Action').getAttribute('aria-expanded')).toBe('false')
    await press('ArrowLeft')
    expect(focusedLabel()).toBe('Movies')
  })

  it('swaps Right and Left in a right-to-left Tree', async () => {
    mountTree({ props: { style: 'direction: rtl' } })
    await focusRow('Movies')
    await press('ArrowLeft')
    expect(row('Movies').getAttribute('aria-expanded')).toBe('true')
    await press('ArrowLeft')
    expect(focusedLabel()).toBe('Action')
    await press('ArrowRight')
    expect(focusedLabel()).toBe('Movies')
    await press('ArrowRight')
    expect(row('Movies').getAttribute('aria-expanded')).toBe('false')
  })

  it('does nothing on Right on a Leaf Node', async () => {
    mountTree()
    await focusRow('passwords.txt')
    await press('ArrowRight')
    expect(focusedLabel()).toBe('passwords.txt')
  })

  it('expands every sibling Parent Node with `*`', async () => {
    const { expanded } = mountTree()
    await focusRow('Movies')
    await press('*')
    expect(new Set(expanded.value)).toEqual(new Set(['movies', 'music']))
  })

  it('moves to the next Visible Node whose Label starts with a typed character', async () => {
    mountTree({ expanded: ['music'] })
    await focusRow('Movies')
    await press('r')
    expect(focusedLabel()).toBe('Rock')
  })

  it('does not select on Space inside a Typeahead buffer', async () => {
    const { model } = mountTree({ model: null })
    await focusRow('Movies')
    await press('m')
    expect(focusedLabel()).toBe('Music')
    await press(' ')
    expect(model.value).toBeNull()
  })

  it('leaves PageDown and PageUp to the browser', async () => {
    mountTree()
    await focusRow('Movies')
    const event = await press('PageDown')
    expect(focusedLabel()).toBe('Movies')
    expect(event.defaultPrevented).toBe(false)
  })

  it('keeps a disabled Node focusable', async () => {
    mountTree({ expanded: ['movies'] })
    await focusRow('Action')
    await press('ArrowDown')
    expect(focusedLabel()).toBe('Comedy')
  })
})

describe('Tree — selection', () => {
  it('selects with Enter, and the arrow keys do not select', async () => {
    const { model } = mountTree({ model: null })
    await focusRow('Movies')
    await press('ArrowDown')
    expect(model.value).toBeNull()
    await press('Enter')
    expect(model.value).toEqual(expect.objectContaining({ id: 'music' }))
    expect(row('Music').getAttribute('aria-selected')).toBe('true')
    expect(row('Movies').getAttribute('aria-selected')).toBe('false')
  })

  it('selects and toggles a Parent Node on a click on its row', async () => {
    const { model, expanded } = mountTree({ model: null })
    row('Music').click()
    await nextTick()
    expect(model.value).toEqual(expect.objectContaining({ id: 'music' }))
    expect(expanded.value).toEqual(['music'])
  })

  it('only expands or collapses on a click on the Expander', async () => {
    const { model, expanded } = mountTree({ model: null })
    row('Music').querySelector<HTMLElement>('[data-slot="tree-expander"]')!.click()
    await nextTick()
    expect(model.value).toBeNull()
    expect(expanded.value).toEqual(['music'])
  })

  it('holds the `itemValue` of a Node when it is given', async () => {
    const { model } = mountTree({ model: null, props: { itemValue: 'id', itemKey: undefined } })
    row('passwords.txt').click()
    await nextTick()
    expect(model.value).toBe('passwords')
  })

  it('does not select a disabled Node', async () => {
    const { model } = mountTree({ model: null, expanded: ['movies'] })
    await focusRow('Comedy')
    await press('Enter')
    expect(model.value).toBeNull()
  })

  it('toggles each Node on its own when multiple', async () => {
    const { model } = mountTree({ model: [], props: { multiple: true }, expanded: ['music'] })
    row('Rock').click()
    await nextTick()
    row('passwords.txt').click()
    await nextTick()
    expect((model.value as Entry[]).map(e => e.id)).toEqual(['rock', 'passwords'])
    // The parent is not selected with its child.
    expect(row('Music').getAttribute('aria-selected')).toBe('false')
    row('Rock').click()
    await nextTick()
    expect((model.value as Entry[]).map(e => e.id)).toEqual(['passwords'])
    expect(document.querySelector('[role="tree"]')!.getAttribute('aria-multiselectable')).toBe('true')
  })

  it('casts a bare `multiple` attribute to true', async () => {
    const { model } = mountTree({ model: [], props: { multiple: '' } })
    row('passwords.txt').click()
    await nextTick()
    expect(Array.isArray(model.value)).toBe(true)
  })

  it.each(['Enter', ' '])('toggles a Parent Node one time while the user holds "%s"', async (key) => {
    const onActivate = vi.fn()
    const { expanded } = mountTree({ props: { onActivate } })
    await focusRow('Music')
    await press(key)
    expect((await press(key, { repeat: true })).defaultPrevented).toBe(true)
    expect(expanded.value).toEqual(['music'])
    expect(onActivate).toHaveBeenCalledTimes(key === 'Enter' ? 1 : 0)
  })

  it('only toggles a Parent Node under `selectParents: false`', async () => {
    const { model, expanded } = mountTree({ model: null, props: { selectParents: false } })
    expect(row('Music').hasAttribute('aria-selected')).toBe(false)
    await focusRow('Music')
    await press('Enter')
    expect(model.value).toBeNull()
    expect(expanded.value).toEqual(['music'])
  })

  it('has no Selected Node and no `aria-selected` without a model', async () => {
    mountTree()
    expect(rows().some(el => el.hasAttribute('aria-selected'))).toBe(false)
  })
})

describe('Tree — focus', () => {
  it('puts the tab stop on the Selected Node', () => {
    mountTree({ model: { id: 'passwords' } })
    expect(row('passwords.txt').tabIndex).toBe(0)
    expect(row('Movies').tabIndex).toBe(-1)
  })

  it('puts the tab stop on the nearest ancestor of a hidden Selected Node that is a Visible Node', () => {
    const { expanded } = mountTree({ model: { id: 'gladiator' }, expanded: ['movies'] })
    expect(row('Action').tabIndex).toBe(0)
    // The Tree does not expand anything by itself.
    expect(expanded.value).toEqual(['movies'])
  })

  it('skips a Selected Node without a selection state for the tab stop', () => {
    // The model holds a Parent Node, which `selectParents: false` shows as not selected.
    mountTree({ model: [{ id: 'movies' }, { id: 'passwords' }], props: { multiple: true, selectParents: false } })
    expect(row('passwords.txt').tabIndex).toBe(0)
    expect(row('Movies').tabIndex).toBe(-1)
  })

  it('moves focus to the parent when the parent of the Focused Node collapses', async () => {
    const { wrapper, expanded } = mountTree({ expanded: ['music'] })
    await focusRow('Rock')
    expanded.value = []
    await wrapper.vm.$nextTick()
    await nextTick()
    expect(focusedLabel()).toBe('Music')
  })

  it('keeps focus on a control in a row slot when `items` changes', async () => {
    const props = reactive<Record<string, any>>({})
    mountTree({ props, slots: { 'item-trailing': () => h('button', { type: 'button' }, 'act') } })
    await focusRow('passwords.txt')
    const button = row('passwords.txt').querySelector('button')!
    button.focus()
    props.items = makeItems()
    await settle()
    expect(document.activeElement).toBe(button)
  })

  it('takes no focus when the Tree is disabled', () => {
    mountTree({ props: { disabled: true } })
    // No `tabindex` at all, so a click does not focus a row either.
    expect(rows().every(el => !el.hasAttribute('tabindex'))).toBe(true)
  })
})

describe('Tree — the tab stop after focus leaves', () => {
  /** Moves focus to a button outside the Tree. */
  async function leaveTree() {
    const outside = document.createElement('button')
    document.body.append(outside)
    outside.focus()
    await nextTick()
  }

  it('returns to the last Focused Node when no Node is selected', async () => {
    mountTree({ model: null })
    await focusRow('Music')
    await leaveTree()
    expect(tabStops()).toEqual([row('Music')])
  })

  it('returns to the Selected Node when there is one', async () => {
    mountTree({ model: 'passwords', props: { itemValue: 'id' } })
    await focusRow('Music')
    await leaveTree()
    expect(tabStops()).toEqual([row('passwords.txt')])
  })

  it('returns to the nearest ancestor of a hidden last Focused Node that is a Visible Node', async () => {
    const { expanded } = mountTree({ expanded: ['movies', 'action'] })
    await focusRow('2000s')
    await leaveTree()
    expanded.value = []
    await nextTick()
    expect(tabStops()).toEqual([row('Movies')])
  })
})

describe('Tree — a Node that changes its parent', () => {
  function mountMoving() {
    const items = ref(makeItems())
    mountTree({
      expanded: ['movies'],
      props: reactive({ items }),
    })
    /** Puts `Action` into `Music`, which is collapsed. */
    async function moveAction() {
      const [movies, music] = makeItems()
      const action = movies!.children!.shift()!
      music!.children!.push(action)
      items.value = [movies!, music!]
      await settle()
    }
    return { moveAction }
  }

  it('moves focus to its new parent and not to the old one', async () => {
    const { moveAction } = mountMoving()
    await focusRow('Action')
    await moveAction()
    expect(focusedLabel()).toBe('Music')
  })

  it('puts the tab stop on its new parent when focus is outside', async () => {
    const { moveAction } = mountMoving()
    await focusRow('Action')
    row('Action').blur()
    await nextTick()
    await moveAction()
    expect(tabStops()).toEqual([row('Music')])
  })

  /** `Gladiator` keeps its level and its direct parent, so it stays the same Node. */
  async function mountWithMovedAncestor(options: HostOptions = {}) {
    const items = ref(makeItems())
    const [movies, music] = items.value
    const host = mountTree({
      expanded: ['movies', 'action', 'action-2000s', 'music'],
      ...options,
      props: { ...options.props, items: items.value },
    })
    await focusRow('Gladiator')
    // With `v-model`, `Gladiator` is the Anchor Node too.
    await click('Gladiator')
    const [action] = movies!.children!.splice(0, 1)
    music!.children!.push(action!)
    await settle()
    async function removeAction() {
      music!.children!.pop()
      await settle()
    }
    return { ...host, removeAction }
  }

  it('keeps focus when an ancestor above its parent moves', async () => {
    await mountWithMovedAncestor()
    expect(labels()).toEqual(['Movies', 'Comedy', 'Music', 'Rock', 'Action', '2000s', 'Gladiator', '2010s', 'passwords.txt'])
    expect(focusedLabel()).toBe('Gladiator')
  })

  it('knows the new ancestors of the Focused Node when its row keeps focus', async () => {
    // In a virtual Tree, the row of `Music` moves up and the row of `Gladiator` stays.
    const { removeAction } = await mountWithMovedAncestor({ props: { virtual: true } })
    expect(focusedLabel()).toBe('Gladiator')
    // `Gladiator` leaves with its ancestors up to `Action`. The nearest one that stays is the new one.
    await removeAction()
    expect(focusedLabel()).toBe('Music')
  })

  it('knows the new ancestors of the Anchor Node after a Range', async () => {
    const { model, removeAction } = await mountWithMovedAncestor({ model: [], props: { multiple: true, itemValue: 'id' } })
    await click('2010s', { shiftKey: true })
    expect(model.value).toEqual(['gladiator', 'action-2010s'])
    await removeAction()
    // The Range starts at `Music`, and not at `Movies`.
    await click('Rock', { shiftKey: true })
    expect(model.value).toEqual(['gladiator', 'action-2010s', 'music', 'rock'])
  })

  it('starts a Range at the nearest ancestor that stays when the Anchor Node leaves `items`', async () => {
    const items = ref(makeItems())
    const { model } = mountTree({
      model: [],
      expanded: ['movies', 'action', 'action-2000s', 'music'],
      props: { items: items.value, multiple: true, itemValue: 'id' },
    })
    await click('Gladiator')
    items.value[0]!.children![0]!.children!.splice(0, 1)
    await nextTick()
    await click('Rock', { shiftKey: true })
    // `Comedy` is disabled. `gladiator` has no Node, and its Value stays.
    expect(model.value).toEqual(['gladiator', 'action', 'action-2010s', 'music', 'rock'])
  })
})

describe('Tree — exposed methods', () => {
  it('focuses the tab stop without a Key, and a Node with one', async () => {
    mountTree({ model: 'music', props: { itemValue: 'id' } })
    exposed().focus()
    expect(focusedLabel()).toBe('Music')
    exposed().focus('passwords')
    expect(focusedLabel()).toBe('passwords.txt')
  })

  it('focuses the nearest Visible ancestor of a hidden Node, and does nothing for an unknown Key', async () => {
    mountTree({ expanded: ['movies'] })
    exposed().focus('gladiator')
    expect(focusedLabel()).toBe('Action')
    exposed().focus('nothing')
    expect(focusedLabel()).toBe('Action')
  })

  it('focuses the root of an empty Tree, and nothing in a disabled Tree', async () => {
    const { wrapper } = mountTree({ props: { items: [] } })
    exposed().focus()
    expect(document.activeElement).toBe(document.querySelector('[role="tree"]'))
    wrapper.unmount()
    mountTree({ props: { disabled: true } })
    exposed().focus('music')
    expect(document.activeElement).toBe(document.body)
  })

  it('focuses a row that renders later in the same tick', async () => {
    mountTree()
    exposed().expandAll()
    exposed().focus('rock')
    await nextTick()
    expect(focusedLabel()).toBe('Rock')
  })

  it('takes no focus later when a row cannot take it now, as in a hidden Tree', async () => {
    const items = ref(makeItems())
    mountTree({
      props: reactive({ items }),
    })
    const focus = vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(() => {})
    exposed().focus('music')
    focus.mockRestore()
    items.value = makeItems()
    await settle()
    expect(document.activeElement).toBe(document.body)
  })

  it.each([
    ['no Items', { items: [] }],
    ['a search with no match', { searchQuery: 'zzz' }],
  ])('keeps focus in a field of the `empty` slot when the parent renders again: %s', async (_name, emptied) => {
    const props = reactive<Record<string, any>>({ itemLabel: (item: Entry) => item.label })
    mountTree({ props, slots: { empty: () => h('input') } })
    await focusRow('Movies')
    Object.assign(props, emptied)
    await settle()
    const field = document.querySelector<HTMLElement>('[data-slot="tree-empty"] input')!
    field.focus()
    // An inline accessor is a new function on each render of the parent.
    props.itemLabel = (item: Entry) => item.label
    await settle()
    expect(document.activeElement).toBe(field)
  })

  it('does not take focus back in an effect that calls `focus`', async () => {
    mountTree()
    const tree = exposed()
    onTestFinished(watchEffect(() => tree.focus('music')))
    await settle()
    expect(focusedLabel()).toBe('Music')
    await press('ArrowDown')
    expect(focusedLabel()).toBe('passwords.txt')
  })

  it('scrolls to a Node that already has focus', async () => {
    mountTree()
    await exposed().reveal('rock')
    const scroll = vi.spyOn(HTMLElement.prototype, 'scrollIntoView')
    await exposed().reveal('rock')
    expect(scroll.mock.contexts).toEqual([row('Rock')])
  })

  it('reveals a Node: expands its ancestors and focuses it', async () => {
    const { expanded } = mountTree({ expanded: ['music'] })
    expect(await exposed().reveal('gladiator')).toBe(true)
    expect(expanded.value.toSorted()).toEqual(['action', 'action-2000s', 'movies', 'music'])
    expect(focusedLabel()).toBe('Gladiator')
  })

  it('expands without the animation, which would move the row after the scroll', async () => {
    mountTree()
    const animates = (label: string) => row(label).closest('transition-stub')!.getAttribute('css')
    await exposed().reveal('rock')
    expect(animates('Rock')).toBe('false')
    await click('Movies')
    expect(animates('Action')).toBe('true')
  })

  it('leaves focus and scrolls the row with `focus: false`', async () => {
    mountTree()
    const scrolled: Element[] = []
    vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(function (this: Element) {
      scrolled.push(this)
    })
    expect(await exposed().reveal('rock', { focus: false })).toBe(true)
    expect(scrolled).toEqual([row('Rock')])
    expect(document.activeElement).toBe(document.body)
  })

  it('reveals two Nodes in one tick', async () => {
    const { expanded } = mountTree()
    const results = await Promise.all([exposed().reveal('rock'), exposed().reveal('superbad')])
    expect(results).toEqual([true, true])
    expect(expanded.value.toSorted()).toEqual(['comedy', 'movies', 'music'])
    expect(focusedLabel()).toBe('Superbad')
  })

  it('reveals a Node that arrives or moves in the same tick', async () => {
    const items = ref(makeItems())
    mountTree({
      props: reactive({ items }),
    })
    items.value = [...items.value, { id: 'new', label: 'New', children: [{ id: 'child', label: 'Child' }] }]
    expect(await exposed().reveal('child')).toBe(true)
    expect(focusedLabel()).toBe('Child')
    // `Child` is known now, and it gets another parent.
    items.value = [...makeItems(), { id: 'other', label: 'Other', children: [{ id: 'child', label: 'Child' }] }]
    expect(await exposed().reveal('child')).toBe(true)
    expect(labels().slice(-2)).toEqual(['Other', 'Child'])
  })

  it('resolves to `false` for an unknown Key and when the parent refuses the expansion', async () => {
    mountTree({ props: { 'expanded': [], 'onUpdate:expanded': () => {} } })
    expect(await exposed().reveal('rock')).toBe(false)
    expect(await exposed().reveal('nothing')).toBe(false)
    expect(labels()).toEqual(['Movies', 'Music', 'passwords.txt'])
  })

  it('does not change the expansion for a Node that a search hides', async () => {
    mountTree({ props: { searchQuery: 'superbad' } })
    exposed().collapseAll()
    await nextTick()
    // `Movies` is above the hidden Node, and it must not expand.
    expect(await exposed().reveal('gladiator')).toBe(false)
    expect(labels()).toEqual(['Movies'])
  })

  it('reveals a Node below a Matching Node during a search', async () => {
    mountTree({ props: { searchQuery: 'music' } })
    // `Music` has no Matching Node below it, so it shows its children when it expands.
    expect(await exposed().reveal('rock')).toBe(true)
    expect(focusedLabel()).toBe('Rock')
  })

  it('expands and collapses every Parent Node', async () => {
    const { expanded } = mountTree({ expanded: ['music', 'not-loaded-yet'] })
    exposed().expandAll()
    await nextTick()
    expect(labels()).toHaveLength(10)
    exposed().collapseAll()
    await nextTick()
    expect(expanded.value).toEqual([])
  })

  it('collapses every Parent Node during a search, and keeps `expanded`', async () => {
    const { expanded } = mountTree({ expanded: ['music'], props: { searchQuery: 'gladiator' } })
    exposed().collapseAll()
    await nextTick()
    expect(labels()).toEqual(['Movies'])
    exposed().expandAll()
    await nextTick()
    expect(labels()).toEqual(['Movies', 'Action', '2000s', 'Gladiator'])
    expect(expanded.value).toEqual(['music'])
  })
})

describe('Tree — rendering', () => {
  /** Counts how often each row calls its `item-label` slot, which runs when the row re-renders. */
  function mountCounting() {
    const calls: string[] = []
    mountTree({
      model: null,
      expanded: ['movies', 'action', 'music'],
      slots: {
        'item-label': ({ node }: any) => {
          calls.push(node.label)
          return node.label
        },
      },
    })
    return calls
  }

  it('re-renders only the two rows a focus move touches', async () => {
    const calls = mountCounting()
    await focusRow('Movies')
    calls.length = 0
    await press('ArrowDown')
    expect(calls.toSorted()).toEqual(['Action', 'Movies'])
  })

  it('re-renders only the row a selection touches', async () => {
    const calls = mountCounting()
    await focusRow('Rock')
    calls.length = 0
    await press('Enter')
    expect(calls).toEqual(['Rock'])
  })

  /** 40 Expanded Parent Nodes with 50 children each. `items` can be a `ref` or a `shallowRef`. */
  function mountMany(items: Ref<Entry[]>, label = (node: any) => node.label) {
    const calls: string[] = []
    mountTree({
      expanded: items.value.map(item => item.id),
      props: reactive({ items }),
      slots: {
        'item-label': ({ node }: any) => {
          calls.push(node.key)
          return label(node)
        },
      },
    })
    return calls
  }

  function manyItems(): Entry[] {
    return Array.from({ length: 40 }, (_, parent) => ({
      id: `p${parent}`,
      label: `Parent ${parent}`,
      children: Array.from({ length: 50 }, (_, child) => ({ id: `p${parent}c${child}`, label: `Child ${parent}.${child}` })),
    }))
  }

  it('re-renders only the rows that a change of `items` touches', async () => {
    const items = ref(manyItems())
    const calls = mountMany(items)
    expect(calls).toHaveLength(2040)

    calls.length = 0
    items.value[3]!.children!.push({ id: 'new', label: 'New' })
    await nextTick()
    // The new row, its 50 siblings, whose `aria-setsize` changes, and the row of the Parent Node.
    expect(calls).toHaveLength(52)

    calls.length = 0
    items.value[5]!.children![7]!.label = 'Renamed'
    await nextTick()
    expect(calls.toSorted()).toEqual(['p5', 'p5c7'])
    expect(row('Renamed')).toBeDefined()

    calls.length = 0
    items.value.unshift({ id: 'first', label: 'First' })
    await nextTick()
    // Only the root rows change their position.
    expect(calls).toHaveLength(41)
  })

  it('shows a change that only a slot reads in an Item that is not reactive', async () => {
    const items = shallowRef<(Entry & { size?: number })[]>(makeItems())
    mountMany(items, node => `${node.label} ${node.item.size ?? ''}`)
    items.value[2]!.size = 5
    items.value = [...items.value]
    await nextTick()
    expect(row('passwords.txt 5')).toBeDefined()
  })

  it('shows a change of the Parent Node in a row that reads `node.parent`', async () => {
    const items = ref(makeItems())
    mountMany(items, node => `${node.label} in ${node.parent?.label ?? 'nothing'}`)
    items.value[1]!.label = 'Audio'
    await nextTick()
    expect(labels()).toContain('Rock in Audio')
  })
})

// ------------------------------------------------------------------ selection gestures

/** Ctrl, or ⌘ on an Apple platform, as `readModifiers` reads it. */
function primaryKey(): KeyboardEventInit {
  return isApplePlatform() ? { metaKey: true } : { ctrlKey: true }
}

function stubPlatform(platform: string) {
  vi.spyOn(navigator, 'platform', 'get').mockReturnValue(platform)
}

async function click(target: string | HTMLElement, init: MouseEventInit = {}) {
  const el = typeof target === 'string' ? row(target) : target
  el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...init }))
  await settle()
}

function ids(model: { value: unknown }) {
  return (model.value as Entry[]).map(e => e.id).toSorted()
}

describe('Tree — toggle Selection Behavior', () => {
  it('selects a Range on Shift+click, and does not expand', async () => {
    const { model, expanded } = mountTree({ model: [], props: { multiple: true }, expanded: ['music'] })
    await click('Rock')
    await click('Movies', { shiftKey: true })
    expect(ids(model)).toEqual(['movies', 'music', 'rock'])
    expect(expanded.value).toEqual(['music'])
  })

  it('gives the Range the new state of the target', async () => {
    const { model } = mountTree({ model: [{ id: 'movies' }, { id: 'music' }, { id: 'rock' }], props: { multiple: true }, expanded: ['music'] })
    // The click on Rock deselects it and makes it the Anchor Node.
    await click('Rock')
    // Movies is selected, so the click deselects it, and the whole Range with it.
    await click('Movies', { shiftKey: true })
    expect(ids(model)).toEqual([])
  })

  it('treats Shift+click as a click when there is no Anchor Node and no Focused Node', async () => {
    const { model } = mountTree({ model: [], props: { multiple: true } })
    await click('passwords.txt', { shiftKey: true })
    expect(ids(model)).toEqual(['passwords'])
  })

  it('leaves out of a Range the Nodes inside a collapsed Parent Node and the disabled Nodes', async () => {
    const { model } = mountTree({ model: [], props: { multiple: true }, expanded: ['movies'] })
    await click('Movies', primaryKey())
    await click('passwords.txt', { shiftKey: true })
    // Comedy is disabled, and Rock is inside the collapsed Music.
    expect(ids(model)).toEqual(['action', 'movies', 'music', 'passwords'])
  })

  it('gives the Nodes passed by Shift+Arrow the state of the Anchor Node, and the run does not shrink', async () => {
    const { model } = mountTree({ model: [], props: { multiple: true }, expanded: ['music'] })
    await focusRow('Movies')
    await press(' ')
    await press('ArrowDown', { shiftKey: true })
    await press('ArrowDown', { shiftKey: true })
    expect(ids(model)).toEqual(['movies', 'music', 'rock'])
    await press('ArrowUp', { shiftKey: true })
    expect(ids(model)).toEqual(['movies', 'music', 'rock'])
  })

  it('gives the Range the new state of the Focused Node on Shift+Space', async () => {
    const { model } = mountTree({ model: [], props: { multiple: true }, expanded: ['music'] })
    await focusRow('Movies')
    await press(' ')
    await press('ArrowDown')
    await press('ArrowDown')
    await press(' ', { shiftKey: true })
    expect(ids(model)).toEqual(['movies', 'music', 'rock'])
  })

  it('selects a Range to the last Node on Ctrl+Shift+End', async () => {
    const { model } = mountTree({ model: [], props: { multiple: true }, expanded: ['music'] })
    await focusRow('Music')
    await press(' ')
    await press('End', { shiftKey: true, ...primaryKey() })
    expect(ids(model)).toEqual(['music', 'passwords', 'rock'])
  })

  it('moves focus only on the arrow keys', async () => {
    const { model } = mountTree({ model: [], props: { multiple: true } })
    await focusRow('Movies')
    await press('ArrowDown')
    expect(ids(model)).toEqual([])
  })
})

describe('Tree — replace Selection Behavior', () => {
  const props = { multiple: true, selectionBehavior: 'replace', expandOnClick: false }

  it('selects only the clicked Node, and Ctrl+click toggles one Node', async () => {
    const { model } = mountTree({ model: [{ id: 'music' }], props })
    await click('passwords.txt')
    expect(ids(model)).toEqual(['passwords'])
    await click('Movies', primaryKey())
    expect(ids(model)).toEqual(['movies', 'passwords'])
    await click('Movies', primaryKey())
    expect(ids(model)).toEqual(['passwords'])
  })

  it('replaces the selection with the Range on Shift+click, and adds it on Ctrl+Shift+click', async () => {
    const { model } = mountTree({ model: [], props, expanded: ['music'] })
    await click('Movies')
    await click('Music', { shiftKey: true })
    expect(ids(model)).toEqual(['movies', 'music'])
    await click('passwords.txt', primaryKey())
    await click('Rock', { shiftKey: true, ...primaryKey() })
    // The Anchor Node is passwords.txt now, from the Ctrl+click.
    expect(ids(model)).toEqual(['movies', 'music', 'passwords', 'rock'])
  })

  it('moves the selection with focus, and Ctrl+Arrow moves focus only', async () => {
    const { model } = mountTree({ model: [], props })
    await focusRow('Movies')
    await press('ArrowDown')
    expect(ids(model)).toEqual(['music'])
    await press('ArrowDown', primaryKey())
    expect(ids(model)).toEqual(['music'])
    expect(focusedLabel()).toBe('passwords.txt')
  })

  it('makes the Range shrink on Shift+Arrow back towards the Anchor Node', async () => {
    const { model } = mountTree({ model: [], props })
    await focusRow('Movies')
    await press(' ')
    await press('ArrowDown', { shiftKey: true })
    await press('ArrowDown', { shiftKey: true })
    expect(ids(model)).toEqual(['movies', 'music', 'passwords'])
    await press('ArrowUp', { shiftKey: true })
    expect(ids(model)).toEqual(['movies', 'music'])
  })

  it('keeps the selection when an arrow key moves focus to a Node that cannot be selected', async () => {
    const { model } = mountTree({ model: [], props, expanded: ['movies'] })
    await focusRow('Action')
    await press('ArrowUp')
    await press('ArrowDown')
    expect(ids(model)).toEqual(['action'])
    await press('ArrowDown')
    expect(focusedLabel()).toBe('Comedy')
    expect(ids(model)).toEqual(['action'])
  })

  it('moves the selection with focus in a single Tree', async () => {
    const { model } = mountTree({ model: null, props: { selectionBehavior: 'replace' } })
    await focusRow('Movies')
    await press('ArrowDown')
    expect(model.value).toEqual(expect.objectContaining({ id: 'music' }))
  })

  it('resolves a hidden Anchor Node to its nearest Visible ancestor', async () => {
    const { model, expanded, wrapper } = mountTree({ model: [], props, expanded: ['music'] })
    await click('Rock')
    expanded.value = []
    await wrapper.vm.$nextTick()
    await click('passwords.txt', { shiftKey: true })
    expect(ids(model)).toEqual(['music', 'passwords'])
  })
})

describe('Tree — clicks', () => {
  it('does not expand on a click when `expandOnClick` is off', async () => {
    const { model, expanded } = mountTree({ model: null, props: { expandOnClick: false } })
    await click('Music')
    expect(model.value).toEqual(expect.objectContaining({ id: 'music' }))
    expect(expanded.value).toEqual([])
  })

  it('expands a Node that cannot be selected even when `expandOnClick` is off', async () => {
    const { expanded } = mountTree({ model: null, props: { expandOnClick: false, selectParents: false } })
    await click('Music')
    expect(expanded.value).toEqual(['music'])
  })

  it('does not expand on a Ctrl+click', async () => {
    const { model, expanded } = mountTree({ model: [], props: { multiple: true } })
    await click('Music', primaryKey())
    expect(ids(model)).toEqual(['music'])
    expect(expanded.value).toEqual([])
  })

  describe('activate', () => {
    const key = (call: any[]) => call[0].node.key

    it('fires for a click and for Enter, and then the default runs', async () => {
      const onActivate = vi.fn()
      const { model, expanded } = mountTree({ model: null, props: { itemValue: 'id', onActivate } })
      await click('Music')
      expect(model.value).toBe('music')
      expect(expanded.value).toEqual(['music'])
      await focusRow('passwords.txt')
      expect((await press('Enter')).defaultPrevented).toBe(true)
      expect(model.value).toBe('passwords')
      expect(onActivate.mock.calls.map(key)).toEqual(['music', 'passwords'])
      expect(onActivate.mock.calls.map(call => call[0].event.type)).toEqual(['click', 'keydown'])
    })

    it('cancels the selection and the expansion with `preventDefault`', async () => {
      const onActivate = vi.fn(({ event }: { event: Event }) => event.preventDefault())
      const { model, expanded } = mountTree({ model: null, props: { onActivate } })
      await click('Music')
      await focusRow('Music')
      await press('Enter')
      expect(onActivate).toHaveBeenCalledTimes(2)
      expect(model.value).toBeNull()
      expect(expanded.value).toEqual([])
    })

    it('fires in a Tree without `v-model`', async () => {
      const onActivate = vi.fn()
      mountTree({ props: { onActivate } })
      await focusRow('passwords.txt')
      await press('Enter')
      expect(onActivate.mock.calls.map(key)).toEqual(['passwords'])
    })

    it('does not fire for a gesture that only changes the selection', async () => {
      const onActivate = vi.fn()
      const { model } = mountTree({ model: [], props: { itemValue: 'id', multiple: true, checkboxes: true, onActivate } })
      await click(checkbox('Music'))
      await click('Movies', primaryKey())
      await click('passwords.txt', { shiftKey: true })
      await focusRow('Movies')
      await press(' ')
      await press('Enter', primaryKey())
      await press('Enter', { shiftKey: true })
      expect(model.value).not.toEqual([])
      expect(onActivate).not.toHaveBeenCalled()
    })

    it('does not fire for a disabled Node, which still expands', async () => {
      const onActivate = vi.fn()
      const { expanded } = mountTree({ expanded: ['movies'], props: { onActivate } })
      await click('Comedy')
      expect(expanded.value).toEqual(['movies', 'comedy'])
      await focusRow('Comedy')
      await press('Enter')
      expect(expanded.value).toEqual(['movies'])
      expect(onActivate).not.toHaveBeenCalled()
    })

    it('does not fire for a click that a control in the row canceled', async () => {
      const onActivate = vi.fn()
      const { model } = mountTree({
        model: null,
        props: { onActivate },
        slots: { 'item-trailing': () => h('a', { href: '#', onClick: (event: Event) => event.preventDefault() }, 'Open') },
      })
      await click(row('Music').querySelector('a')!)
      expect(onActivate).not.toHaveBeenCalled()
      expect(model.value).toBeNull()
    })
  })

  it('emits `expander-click`, and `preventDefault` cancels the expansion', async () => {
    const onExpanderClick = vi.fn(({ event }: { event: MouseEvent }) => event.preventDefault())
    const { expanded } = mountTree({ props: { onExpanderClick } })
    await click(row('Music').querySelector<HTMLElement>('[data-slot="tree-expander"]')!)
    expect(onExpanderClick).toHaveBeenCalledOnce()
    expect(expanded.value).toEqual([])
  })
})

describe('Tree — checkboxes', () => {
  it('shows a hidden checkbox that follows the selection', () => {
    mountTree({ model: [{ id: 'music' }], props: { multiple: true, checkboxes: true } })
    expect(checkbox('Music')!.getAttribute('aria-hidden')).toBe('true')
    expect(checkbox('Music')!.querySelector('input')!.checked).toBe(true)
    expect(checkbox('Movies')!.querySelector('input')!.checked).toBe(false)
  })

  it('selects on a click on the checkbox, and does not expand', async () => {
    const { model, expanded } = mountTree({ model: [], props: { multiple: true, checkboxes: true } })
    await click(checkbox('Music')!)
    expect(ids(model)).toEqual(['music'])
    expect(expanded.value).toEqual([])
  })

  it('leaves the checkbox empty on a Node without a selection state', () => {
    mountTree({ model: [], props: { multiple: true, checkboxes: true, selectParents: false } })
    expect(checkbox('Music')!.querySelector('input')).toBeNull()
    expect(checkbox('passwords.txt')!.querySelector('input')).not.toBeNull()
  })

  it('shows no checkbox under `replace`, and warns', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    mountTree({ model: [], props: { multiple: true, checkboxes: true, selectionBehavior: 'replace' } })
    expect(checkbox('Music')).toBeNull()
    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('`checkboxes` requires'))
  })

  it('renders the `item-checkbox` slot instead of the built-in checkbox', () => {
    mountTree({
      model: [{ id: 'music' }],
      props: { multiple: true, checkboxes: true },
      slots: { 'item-checkbox': ({ selected }: any) => h('span', selected ? 'on' : 'off') },
    })
    expect(checkbox('Music')!.textContent).toBe('on')
  })
})

describe('Tree — slot actions', () => {
  /** A button in `item-trailing` that calls one slot action. It stops the click, so the row does not see it. */
  function actionButton(action: 'toggleSelected' | 'toggleExpanded') {
    return {
      'item-trailing': (slotProps: any) => h('button', {
        'data-action': slotProps.node.key,
        'onClick': (event: Event) => {
          event.stopPropagation()
          slotProps[action]()
        },
      }),
    }
  }

  function actionOf(key: string) {
    return document.querySelector<HTMLElement>(`[data-action="${key}"]`)!
  }

  it('toggles one Node from `toggleSelected`, under replace too', async () => {
    const { model } = mountTree({
      model: [{ id: 'passwords' }],
      props: { multiple: true, selectionBehavior: 'replace' },
      slots: actionButton('toggleSelected'),
    })
    actionOf('music').click()
    await nextTick()
    expect(ids(model)).toEqual(['music', 'passwords'])
  })

  it('expands from `toggleExpanded`', async () => {
    const { expanded } = mountTree({ slots: actionButton('toggleExpanded') })
    actionOf('music').click()
    await nextTick()
    expect(expanded.value).toEqual(['music'])
  })

  it('expands both Nodes of two actions in one tick', async () => {
    const { expanded } = mountTree({ slots: actionButton('toggleExpanded') })
    actionOf('movies').click()
    actionOf('music').click()
    await nextTick()
    expect(expanded.value).toEqual(['movies', 'music'])
  })

  it('selects both Nodes of two actions in one tick', async () => {
    const { model } = mountTree({ model: [], props: { multiple: true }, slots: actionButton('toggleSelected') })
    actionOf('music').click()
    actionOf('passwords').click()
    await nextTick()
    expect(ids(model)).toEqual(['music', 'passwords'])
  })

  it('returns to the start after two toggles of one Node in one tick', async () => {
    const { expanded } = mountTree({ slots: actionButton('toggleExpanded') })
    actionOf('music').click()
    actionOf('music').click()
    await nextTick()
    expect(expanded.value).toEqual([])
  })
})

describe('Tree — controls in a row', () => {
  /** A control in every row, found by the Key of its Node. */
  function control(tag: string, attrs: Record<string, any> = {}) {
    return { 'item-trailing': ({ node, focused }: any) => h(tag, { 'data-control': node.key, 'data-focused': focused, ...attrs }) }
  }

  function controlOf(key: string) {
    return document.querySelector<HTMLElement>(`[data-control="${key}"]`)!
  }

  it('leaves Enter, Space and the characters to a button', async () => {
    const { model } = mountTree({ model: [], props: { multiple: true, draggable: true }, slots: control('button') })
    const button = controlOf('music')
    button.focus()
    for (const key of ['Enter', ' ', 'p', '*']) expect((await press(key)).defaultPrevented).toBe(false)
    expect((await press('x', primaryKey())).defaultPrevented).toBe(false)
    expect(ids(model)).toEqual([])
    expect(document.activeElement).toBe(button)
    expect(document.querySelector('[data-moving]')).toBeNull()
  })

  it('moves with the arrow keys from the row of the button that has focus', async () => {
    mountTree({ slots: control('button') })
    await focusRow('Movies')
    controlOf('music').focus()
    expect((await press('ArrowDown')).defaultPrevented).toBe(true)
    expect(focusedLabel()).toBe('passwords.txt')
  })

  it.each([
    ['input', {}],
    ['textarea', {}],
    ['select', {}],
    ['div', { contenteditable: 'true', tabindex: 0 }],
  ])('leaves every key to a %s', async (tag, attrs) => {
    const { model, expanded } = mountTree({ model: [], props: { multiple: true, draggable: true }, slots: control(tag, attrs) })
    const field = controlOf('music')
    field.focus()
    for (const key of ['p', ' ', 'Enter', 'ArrowDown', 'ArrowRight', 'Home', 'End']) expect((await press(key)).defaultPrevented).toBe(false)
    expect((await press('x', primaryKey())).defaultPrevented).toBe(false)
    expect(document.activeElement).toBe(field)
    expect(ids(model)).toEqual([])
    expect(expanded.value).toEqual([])
  })

  it('leaves the arrow keys to the Tree on a checkbox', async () => {
    mountTree({ slots: control('input', { type: 'checkbox' }) })
    controlOf('movies').focus()
    expect((await press(' ')).defaultPrevented).toBe(false)
    expect((await press('ArrowDown')).defaultPrevented).toBe(true)
    expect(focusedLabel()).toBe('Music')
  })

  it('ignores a key that the control already handled', async () => {
    mountTree({ slots: control('button', { onKeydown: (event: Event) => event.preventDefault() }) })
    controlOf('movies').focus()
    await press('ArrowDown')
    expect(document.activeElement).toBe(controlOf('movies'))
  })

  it('makes the row of the control the Focused Node and the tab stop', async () => {
    mountTree({ slots: control('button') })
    controlOf('music').focus()
    await nextTick()
    expect(controlOf('music').dataset.focused).toBe('true')
    expect(controlOf('movies').dataset.focused).toBe('false')
    expect(tabStops()).toEqual([row('Music')])
  })

  it('cancels a keyboard Move when a control takes focus', async () => {
    mountTree({ props: { draggable: true }, slots: control('input') })
    await focusRow('passwords.txt')
    await press('x', primaryKey())
    expect(row('passwords.txt').dataset.moving).toBe('true')
    controlOf('music').focus()
    await nextTick()
    expect(document.querySelector('[data-moving]')).toBeNull()
  })
})

describe('Tree — an outside change of the selection', () => {
  it('starts the next Range at the Focused Node', async () => {
    const { model } = mountTree({ model: [], props: { multiple: true } })
    await click('Movies')
    model.value = []
    await nextTick()
    await focusRow('Music')
    await press('ArrowDown', { shiftKey: true })
    // With Movies as the Anchor Node, the walk would copy its empty state.
    expect(ids(model)).toEqual(['passwords'])
  })

  it('selects on a walk from an ancestor that stands for a hidden Anchor Node', async () => {
    const { model } = mountTree({ model: [{ id: 'passwords' }], props: { multiple: true }, expanded: ['movies'] })
    await focusRow('Action')
    await press(' ')
    // The first key moves to Movies, and the second one collapses it.
    await press('ArrowLeft')
    await press('ArrowLeft')
    await press('ArrowDown', { shiftKey: true })
    expect(ids(model)).toEqual(['action', 'music', 'passwords'])
    await press('ArrowDown', { shiftKey: true })
    expect(ids(model)).toEqual(['action', 'music', 'passwords'])
  })

  it('forgets the Anchor Node after a change inside the array', async () => {
    const { model } = mountTree({ model: [], props: { multiple: true, selectionBehavior: 'replace' } })
    await click('Movies')
    ;(model.value as Entry[]).splice(0)
    await nextTick()
    await focusRow('Music')
    await click('passwords.txt', { shiftKey: true })
    expect(ids(model)).toEqual(['music', 'passwords'])
  })

  it('keeps the Anchor Node when the parent answers with other objects of the same Keys', async () => {
    const { model } = mountTree({ model: [], props: { 'multiple': true, 'selectionBehavior': 'replace', 'expandOnClick': false, 'onUpdate:modelValue': (value: Entry[]) => {
      model.value = value.map(item => ({ ...item }))
    } } })
    await click('Movies')
    await focusRow('Music')
    await click('passwords.txt', { shiftKey: true })
    expect(ids(model)).toEqual(['movies', 'music', 'passwords'])
  })
})

describe('Tree — Range edges', () => {
  it('makes a Range on Shift+End when focus is already on the last Node', async () => {
    const { model } = mountTree({ model: [], props: { multiple: true, selectionBehavior: 'replace' } })
    await focusRow('Movies')
    await press(' ')
    await press('ArrowDown', primaryKey())
    await press('ArrowDown', primaryKey())
    expect(focusedLabel()).toBe('passwords.txt')
    expect(ids(model)).toEqual(['movies'])
    await press('End', { shiftKey: true })
    expect(ids(model)).toEqual(['movies', 'music', 'passwords'])
  })

  it('keeps the selection when a Range has no Node that can be selected', async () => {
    const { model } = mountTree({
      model: [{ id: 'rock' }],
      props: { multiple: true, selectionBehavior: 'replace', selectParents: false },
      expanded: ['movies'],
    })
    await focusRow('Movies')
    // Movies and Action are both Parent Nodes, which cannot be selected here.
    await press('ArrowDown', { shiftKey: true })
    expect(focusedLabel()).toBe('Action')
    expect(ids(model)).toEqual(['rock'])
  })

  it('selects on a Shift+Arrow walk from an Anchor Node without a selection state', async () => {
    const { model } = mountTree({ model: [], props: { multiple: true, selectParents: false }, expanded: ['music'] })
    await focusRow('Music')
    await press('ArrowDown', { shiftKey: true })
    expect(ids(model)).toEqual(['rock'])
  })

  it('does not extend a Range on Shift with a letter, which is Typeahead', async () => {
    const { model } = mountTree({ model: [], props: { multiple: true }, expanded: ['music'] })
    await focusRow('Movies')
    await press(' ')
    await press('R', { shiftKey: true })
    expect(focusedLabel()).toBe('Rock')
    expect(ids(model)).toEqual(['movies'])
  })

  it('selects on a Shift+Arrow walk from a disabled Anchor Node', async () => {
    const { model } = mountTree({ model: [{ id: 'superbad' }], props: { multiple: true }, expanded: ['movies', 'comedy'] })
    await focusRow('Comedy')
    await press('ArrowDown', { shiftKey: true })
    expect(ids(model)).toEqual(['superbad'])
  })

  it('keeps the selection on a plain arrow key that does not move focus under replace', async () => {
    const { model } = mountTree({ model: [{ id: 'movies' }, { id: 'passwords' }], props: { multiple: true, selectionBehavior: 'replace' } })
    await focusRow('passwords.txt')
    await press('ArrowDown')
    expect(focusedLabel()).toBe('passwords.txt')
    expect(ids(model)).toEqual(['movies', 'passwords'])
  })

  it('adds the Range on Ctrl+Shift+Arrow and Ctrl+Shift+Home under replace', async () => {
    const { model } = mountTree({ model: [], props: { multiple: true, selectionBehavior: 'replace' }, expanded: ['music'] })
    await focusRow('Movies')
    await press(' ')
    await press('ArrowDown', primaryKey())
    await press('ArrowDown', primaryKey())
    // Rock is a separate Selected Node, made with Ctrl. It is the Anchor Node now.
    await press(' ', primaryKey())
    expect(ids(model)).toEqual(['movies', 'rock'])
    await press('ArrowDown', { shiftKey: true, ...primaryKey() })
    expect(ids(model)).toEqual(['movies', 'passwords', 'rock'])
    await press('Home', { shiftKey: true, ...primaryKey() })
    // From the Anchor Node, Rock, to the first Node. passwords.txt stays.
    expect(focusedLabel()).toBe('Movies')
    expect(ids(model)).toEqual(['movies', 'music', 'passwords', 'rock'])
  })

  it('adds the Range on Ctrl+Shift+Space under replace', async () => {
    const { model } = mountTree({ model: [], props: { multiple: true, selectionBehavior: 'replace' } })
    await focusRow('Movies')
    await press(' ')
    await press('ArrowDown', primaryKey())
    await press('ArrowDown', primaryKey())
    await press(' ', primaryKey())
    await press('ArrowUp', primaryKey())
    await press(' ', { shiftKey: true, ...primaryKey() })
    expect(ids(model)).toEqual(['movies', 'music', 'passwords'])
  })

  it('treats Ctrl+Shift+Space as Shift+Space under toggle', async () => {
    const { model } = mountTree({ model: [], props: { multiple: true } })
    await focusRow('Movies')
    await press(' ')
    await press('ArrowDown')
    await press('ArrowDown')
    await press(' ', { shiftKey: true, ...primaryKey() })
    expect(ids(model)).toEqual(['movies', 'music', 'passwords'])
  })

  it('keeps the Anchor Node when `items` is replaced by a new array with the same Keys', async () => {
    const props = reactive({ items: makeItems(), multiple: true, selectionBehavior: 'replace', expandOnClick: false })
    const { model } = mountTree({ model: [], props })
    await click('Movies')
    props.items = makeItems()
    await nextTick()
    await click('passwords.txt', { shiftKey: true })
    expect(ids(model)).toEqual(['movies', 'music', 'passwords'])
  })
})

describe('Tree — click origin', () => {
  function pointerdown(label: string) {
    row(label).dispatchEvent(new Event('pointerdown', { bubbles: true }))
  }

  it('uses the Focused Node at pointerdown as the Anchor Node of a Shift+click', async () => {
    const { model } = mountTree({ model: [], props: { multiple: true } })
    await focusRow('Movies')
    pointerdown('passwords.txt')
    // The browser moves focus to the row before `click`.
    await focusRow('passwords.txt')
    await click('passwords.txt', { shiftKey: true, detail: 1 })
    expect(ids(model)).toEqual(['movies', 'music', 'passwords'])
  })

  it('uses the Focused Node, not an older pointerdown, for a click from the keyboard', async () => {
    const { model } = mountTree({ model: [], props: { multiple: true } })
    await focusRow('Movies')
    // A pointerdown that ends without a click.
    pointerdown('Movies')
    await focusRow('Music')
    await click('passwords.txt', { shiftKey: true, detail: 0 })
    expect(ids(model)).toEqual(['music', 'passwords'])
  })

  it('forgets the pointer origin on pointercancel', async () => {
    const { model } = mountTree({ model: [], props: { multiple: true } })
    await focusRow('Movies')
    pointerdown('Music')
    row('Music').dispatchEvent(new Event('pointercancel', { bubbles: true }))
    // No Anchor Node and no origin: the Shift+click acts as a click.
    await click('passwords.txt', { shiftKey: true, detail: 1 })
    expect(ids(model)).toEqual(['passwords'])
  })

  it('does not emit `activate` for a click with the other platform modifier', async () => {
    const onActivate = vi.fn()
    const { model } = mountTree({ model: [], props: { multiple: true, onActivate } })
    await click('passwords.txt', isApplePlatform() ? { ctrlKey: true } : { metaKey: true })
    expect(onActivate).not.toHaveBeenCalled()
    expect(ids(model)).toEqual([])
  })
})

describe('readModifiers', () => {
  it('reads ⌘ as the primary modifier and ignores Ctrl on an Apple platform', () => {
    stubPlatform('MacIntel')
    expect(readModifiers(new MouseEvent('click', { metaKey: true }))).toEqual({ shift: false, primary: true })
    expect(readModifiers(new MouseEvent('click', { ctrlKey: true }))).toBeNull()
  })

  it('reads Ctrl as the primary modifier and ignores ⌘ elsewhere', () => {
    stubPlatform('Win32')
    expect(readModifiers(new MouseEvent('click', { ctrlKey: true, shiftKey: true }))).toEqual({ shift: true, primary: true })
    expect(readModifiers(new MouseEvent('click', { metaKey: true }))).toBeNull()
  })

  // `Tree` sets `platformKeys` to `false`, so ⌘+arrow keeps its Tree meaning on an Apple platform.
  it('moves the focus one row on ⌘+ArrowDown on an Apple platform, and does not select', async () => {
    stubPlatform('MacIntel')
    const { model } = mountTree({ model: [], props: { multiple: true } })
    await focusRow('Movies')
    await press('ArrowDown', { metaKey: true })
    expect(focusedLabel()).toBe('Music')
    expect(ids(model)).toEqual([])
  })

  // macOS keeps ⌘+Space for Spotlight, so ⌘+Enter is the key that toggles one Node there.
  it('toggles one Node on ⌘+Enter under replace on an Apple platform', async () => {
    stubPlatform('MacIntel')
    const { model } = mountTree({ model: [], props: { multiple: true, selectionBehavior: 'replace' } })
    await focusRow('Movies')
    await press(' ')
    await press('ArrowDown', { metaKey: true })
    await press('Enter', { metaKey: true })
    expect(ids(model)).toEqual(['movies', 'music'])
  })
})

describe('Tree — Cascade', () => {
  const cascade = { multiple: true, checkboxes: true, cascade: true }

  function state(label: string) {
    return row(label).getAttribute('aria-checked')
  }

  /** A Parent Node with an enabled and a disabled Leaf Node. */
  const docs = [{ id: 'docs', label: 'Docs', children: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B', disabled: true }] }]

  it('selects every Node below a Parent Node, through a disabled Parent Node', async () => {
    const { model } = mountTree({ model: [], props: cascade })
    await click(checkbox('Movies'))
    // Comedy is disabled, and the Cascade still reaches Superbad below it.
    expect(ids(model)).toEqual(['action', 'action-2000s', 'action-2010s', 'comedy', 'gladiator', 'movies', 'superbad'])
  })

  it('writes the model in tree order, not in the order of the clicks', async () => {
    const { model } = mountTree({ model: [], props: cascade })
    await click(checkbox('passwords.txt'))
    await click(checkbox('Movies'))
    expect((model.value as Entry[]).map(e => e.id))
      .toEqual(['movies', 'action', 'action-2000s', 'gladiator', 'action-2010s', 'comedy', 'superbad', 'passwords'])
  })

  it('uses `aria-checked` and not `aria-selected`, with `mixed` on a Partly Selected Node', () => {
    mountTree({ model: [{ id: 'gladiator' }], expanded: ['movies', 'action'], props: cascade })
    expect(row('Movies').hasAttribute('aria-selected')).toBe(false)
    expect(state('Movies')).toBe('mixed')
    expect(state('Action')).toBe('mixed')
    expect(state('2000s')).toBe('true')
    expect(state('2010s')).toBe('false')
    expect(checkbox('Action').querySelector('input')!.indeterminate).toBe(true)
    expect(checkbox('2000s').querySelector('input')!.indeterminate).toBe(false)
  })

  it('selects a Parent Node when its last leaf is selected', async () => {
    const { model } = mountTree({ model: [{ id: 'gladiator' }], expanded: ['movies', 'action'], props: cascade })
    await click(checkbox('2010s'))
    expect(ids(model)).toEqual(['action', 'action-2000s', 'action-2010s', 'gladiator'])
    expect(state('Movies')).toBe('mixed')
  })

  it('selects every Node below a Partly Selected Node on a click', async () => {
    const { model } = mountTree({ model: [{ id: 'gladiator' }], props: cascade })
    await click(checkbox('Movies'))
    expect(ids(model)).toContain('superbad')
    expect(state('Movies')).toBe('true')
  })

  it('keeps the state of a disabled Leaf Node, and ignores it for the state of its parent', async () => {
    const { model } = mountTree({ model: [], props: { ...cascade, items: docs } })
    await click(checkbox('Docs'))
    expect(ids(model)).toEqual(['a', 'docs'])
    expect(state('Docs')).toBe('true')
  })

  it('makes a parent Partly Selected when only a disabled leaf is selected', async () => {
    const { model } = mountTree({ model: [{ id: 'b' }], props: { ...cascade, items: docs } })
    expect(state('Docs')).toBe('mixed')
    await click(checkbox('Docs'))
    expect(ids(model)).toEqual(['a', 'b', 'docs'])
    await click(checkbox('Docs'))
    expect(ids(model)).toEqual(['b'])
  })

  it('holds only Leaf Nodes under `selectParents: false`, and still shows a Parent Node', async () => {
    const { model } = mountTree({ model: [], props: { ...cascade, selectParents: false } })
    expect(checkbox('Music').querySelector('input')).not.toBeNull()
    await click(checkbox('Movies'))
    // An empty Parent Node counts as a Leaf Node.
    expect(ids(model)).toEqual(['action-2010s', 'gladiator', 'superbad'])
    expect(state('Movies')).toBe('true')
  })

  it('reads a Parent Node in the model as every enabled Node below it, and writes only on a gesture', async () => {
    const { model } = mountTree({ model: [{ id: 'movies' }], expanded: ['movies', 'action'], props: cascade })
    expect(state('Action')).toBe('true')
    expect(state('2010s')).toBe('true')
    expect(ids(model)).toEqual(['movies'])
    await click(checkbox('2010s'))
    expect(ids(model)).toEqual(['action-2000s', 'comedy', 'gladiator', 'superbad'])
  })

  it('keeps a Value that matches no Node, after the Values in tree order', async () => {
    const { model } = mountTree({ model: [{ id: 'ghost' }], props: cascade })
    await click(checkbox('Music'))
    expect((model.value as Entry[]).map(e => e.id)).toEqual(['music', 'rock', 'ghost'])
  })

  it('cascades from each Parent Node in a Range', async () => {
    const { model } = mountTree({ model: [], props: cascade })
    await click('passwords.txt')
    await click('Music', { shiftKey: true })
    expect(ids(model)).toEqual(['music', 'passwords', 'rock'])
  })

  it('cascades from a Parent Node that a Shift+Arrow walk passes', async () => {
    const { model } = mountTree({ model: [], props: cascade })
    await focusRow('passwords.txt')
    await press(' ')
    await press('ArrowUp', { shiftKey: true })
    expect(ids(model)).toEqual(['music', 'passwords', 'rock'])
  })

  it('clears the Nodes that a Shift+Arrow walk passes from a Partly Selected Anchor Node', async () => {
    const items = [
      { id: 'docs', label: 'Docs', children: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B', disabled: true }] },
      { id: 'z', label: 'Z' },
    ]
    const { model } = mountTree({ model: [{ id: 'b' }, { id: 'z' }], props: { ...cascade, items } })
    await focusRow('Docs')
    await press(' ')
    await press(' ')
    expect(state('Docs')).toBe('mixed')
    // The walk gives Z the state of the Anchor Node. A Partly Selected Node is not selected.
    await press('ArrowDown', { shiftKey: true })
    expect(ids(model)).toEqual(['b'])
  })

  it('cascades on Enter and from `toggleSelected`', async () => {
    const { model } = mountTree({
      model: [],
      props: cascade,
      slots: {
        'item-trailing': (slotProps: any) => h('button', {
          'data-action': slotProps.node.key,
          'onClick': (event: Event) => {
            event.stopPropagation()
            slotProps.toggleSelected()
          },
        }),
      },
    })
    await focusRow('Music')
    await press('Enter')
    expect(ids(model)).toEqual(['music', 'rock'])
    document.querySelector<HTMLElement>('[data-action="music"]')!.click()
    await nextTick()
    expect(ids(model)).toEqual([])
  })

  it('passes a Range through a disabled Parent Node to the Nodes below it', async () => {
    const items = [
      { id: 'o', label: 'O' },
      { id: 'p', label: 'P', disabled: true, children: [{ id: 'x', label: 'X' }] },
      { id: 'q', label: 'Q' },
    ]
    const { model } = mountTree({ model: [], props: { ...cascade, items } })
    await click('O')
    await click('Q', { shiftKey: true })
    expect(ids(model)).toEqual(['o', 'p', 'q', 'x'])
    // A click on the disabled Parent Node itself still does nothing.
    await click(checkbox('P'))
    expect(ids(model)).toEqual(['o', 'p', 'q', 'x'])
  })

  it('keeps the state of a Parent Node with only disabled leaves below it', async () => {
    const items = [
      { id: 'd', label: 'D', disabled: true, children: [{ id: 'dl', label: 'DL', disabled: true }] },
      { id: 'e', label: 'E' },
    ]
    const { model } = mountTree({ model: [{ id: 'd' }], props: { ...cascade, items } })
    expect(state('D')).toBe('true')
    await click(checkbox('E'))
    expect(ids(model)).toEqual(['d', 'e'])
  })

  it('puts the tab stop on the nearest Visible ancestor of the first selected Node', () => {
    mountTree({ model: [{ id: 'rock' }], props: cascade })
    expect(row('Music').getAttribute('tabindex')).toBe('0')
  })

  it('does not cascade in a single Tree', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { model } = mountTree({ model: null, props: { cascade: true } })
    await click('Music')
    expect((model.value as Entry).id).toBe('music')
    expect(row('Music').getAttribute('aria-selected')).toBe('true')
  })

  it('re-renders only the rows whose state changes', async () => {
    const calls: string[] = []
    mountTree({
      model: [],
      expanded: ['movies', 'action', 'action-2000s', 'music'],
      props: cascade,
      slots: {
        'item-label': ({ node }: any) => {
          calls.push(node.label)
          return node.label
        },
      },
    })
    await focusRow('Gladiator')
    calls.length = 0
    await press('Enter')
    expect(calls.toSorted()).toEqual(['2000s', 'Action', 'Gladiator', 'Movies'])
  })
})

describe('Tree — Unloaded Parent Nodes', () => {
  interface RemoteEntry {
    id: string
    label: string
    hasChildren?: boolean
    children?: RemoteEntry[]
  }

  /** A load that the test resolves or rejects. */
  function deferred() {
    let resolve!: () => void
    let reject!: (error: unknown) => void
    const promise = new Promise<void>((res, rej) => {
      resolve = res
      reject = rej
    })
    return { promise, resolve, reject }
  }

  function remoteItems(): RemoteEntry[] {
    return [
      { id: 'remote', label: 'Remote', hasChildren: true },
      { id: 'local', label: 'Local' },
      { id: 'remote-2', label: 'Remote 2', hasChildren: true },
    ]
  }

  /**
   * `Remote` and `Remote 2` are Unloaded Parent Nodes. `items` is reactive, because the consumer
   * writes the children into the Item, and the Tree must see it. A test can also replace it.
   */
  function mountRemote(options: HostOptions = {}) {
    const items = ref<RemoteEntry[]>(remoteItems())
    const loads: ReturnType<typeof deferred>[] = []
    const loadChildren = vi.fn(() => {
      const load = deferred()
      loads.push(load)
      return load.promise
    })
    const searchQuery = ref('')
    const mounted = mountTree({
      ...options,
      props: reactive({ items, searchQuery, itemHasChildren: 'hasChildren', loadChildren, ...options.props }),
    })
    /** Writes the children of `Remote`, as a consumer does, and resolves the last load. */
    async function finish(children: RemoteEntry[] | undefined) {
      if (children) items.value[0]!.children = children
      loads.at(-1)!.resolve()
      await flushPromises()
    }
    async function fail() {
      loads.at(-1)!.reject(new Error('offline'))
      await flushPromises()
    }
    return { ...mounted, items, searchQuery, loads, loadChildren, finish, fail }
  }

  function expander(label: string) {
    return row(label).querySelector<HTMLElement>('[data-slot="tree-expander"]')!
  }

  it('shows an Unloaded Parent Node as a collapsed Parent Node', () => {
    const { loadChildren } = mountRemote()
    expect(row('Remote').getAttribute('aria-expanded')).toBe('false')
    expect(row('Local').hasAttribute('aria-expanded')).toBe(false)
    expect(loadChildren).not.toHaveBeenCalled()
  })

  it('expands at once, shows that it loads, then shows the children', async () => {
    const { loadChildren, finish } = mountRemote()
    await click(expander('Remote'))
    expect(loadChildren).toHaveBeenCalledOnce()
    expect(loadChildren.mock.calls[0]).toEqual([expect.objectContaining({ key: 'remote' }), { signal: expect.any(AbortSignal) }])
    expect(row('Remote').getAttribute('aria-expanded')).toBe('true')
    expect(row('Remote').getAttribute('aria-busy')).toBe('true')
    expect(document.querySelector('[role="group"]')).toBeNull()

    await finish([{ id: 'r1', label: 'R1' }])
    expect(row('Remote').hasAttribute('aria-busy')).toBe(false)
    expect(labels()).toEqual(['Remote', 'R1', 'Local', 'Remote 2'])
  })

  it('loads on ArrowRight and from an initial `expanded`', async () => {
    const first = mountRemote()
    await focusRow('Remote')
    await press('ArrowRight')
    expect(first.loadChildren).toHaveBeenCalledOnce()
    first.wrapper.unmount()

    const second = mountRemote({ expanded: ['remote'] })
    expect(second.loadChildren).toHaveBeenCalledOnce()
  })

  it('starts no second load while one runs, and a collapse does not cancel it', async () => {
    const { loadChildren, finish } = mountRemote()
    await click(expander('Remote'))
    await click(expander('Remote'))
    await click(expander('Remote'))
    expect(loadChildren).toHaveBeenCalledOnce()
    await click(expander('Remote'))
    await finish([{ id: 'r1', label: 'R1' }])
    expect(row('Remote').getAttribute('aria-expanded')).toBe('false')
    expect(labels()).toEqual(['Remote', 'Local', 'Remote 2'])
  })

  it('collapses when the load fails, and the next expand loads again', async () => {
    const { loadChildren, fail } = mountRemote()
    await click(expander('Remote'))
    await fail()
    expect(row('Remote').getAttribute('aria-expanded')).toBe('false')
    expect(row('Remote').hasAttribute('aria-busy')).toBe(false)
    await click(expander('Remote'))
    expect(loadChildren).toHaveBeenCalledTimes(2)
  })

  it('collapses in `expanded` when the load fails during a search, so that the end of the search does not load again', async () => {
    const { loadChildren, fail, searchQuery, expanded } = mountRemote()
    await click(expander('Remote'))
    searchQuery.value = 'local'
    await nextTick()
    await fail()
    expect(expanded.value).toEqual([])
    searchQuery.value = ''
    await flushPromises()
    expect(row('Remote').getAttribute('aria-expanded')).toBe('false')
    expect(loadChildren).toHaveBeenCalledOnce()
  })

  it('emits `update:expanded` one time when a load fails without a search', async () => {
    const { fail, wrapper } = mountRemote()
    await click(expander('Remote'))
    const emitted = () => wrapper.findComponent(Tree).emitted('update:expanded') ?? []
    const before = emitted().length
    await fail()
    expect(emitted().length - before).toBe(1)
  })

  it('does not load again at the end of a search when the load wrote no children', async () => {
    const { loadChildren, finish, searchQuery } = mountRemote()
    await click(expander('Remote'))
    await finish(undefined)
    searchQuery.value = 'local'
    await flushPromises()
    searchQuery.value = ''
    await flushPromises()
    expect(row('Remote').getAttribute('aria-expanded')).toBe('true')
    expect(loadChildren).toHaveBeenCalledOnce()
  })

  it('loads at the end of a search a Node that entered `expanded` during the search', async () => {
    const { loadChildren, searchQuery, expanded } = mountRemote()
    searchQuery.value = 'local'
    await flushPromises()
    expanded.value = ['remote']
    await flushPromises()
    expect(loadChildren).not.toHaveBeenCalled()
    searchQuery.value = ''
    await flushPromises()
    expect(loadChildren).toHaveBeenCalledOnce()
  })

  it('becomes an empty Parent Node when the load writes an empty array', async () => {
    const { loadChildren, finish } = mountRemote()
    await click(expander('Remote'))
    await finish([])
    expect(row('Remote').getAttribute('aria-expanded')).toBe('true')
    expect(document.querySelector('[role="group"]')).toBeNull()
    await click(expander('Remote'))
    await click(expander('Remote'))
    expect(loadChildren).toHaveBeenCalledOnce()
  })

  it('stays an Unloaded Parent Node when the load writes no children, and loads again on the next expand', async () => {
    const { loadChildren, finish } = mountRemote()
    await click(expander('Remote'))
    await finish(undefined)
    expect(row('Remote').getAttribute('aria-expanded')).toBe('true')
    expect(row('Remote').hasAttribute('aria-busy')).toBe(false)
    expect(loadChildren).toHaveBeenCalledOnce()
    await click(expander('Remote'))
    await click(expander('Remote'))
    expect(loadChildren).toHaveBeenCalledTimes(2)
  })

  it('gives the slots `loading`', async () => {
    const { finish } = mountRemote({
      slots: { 'item-trailing': ({ node, loading }: any) => h('span', { 'data-loading': node.key }, String(loading)) },
    })
    const state = () => document.querySelector('[data-loading="remote"]')!.textContent
    expect(state()).toBe('false')
    await click(expander('Remote'))
    expect(state()).toBe('true')
    await finish([])
    expect(state()).toBe('false')
  })

  it('selects an Unloaded Parent Node under a Cascade as a leaf, and its children when they arrive', async () => {
    const { model, finish } = mountRemote({ model: [{ id: 'remote' }], props: { multiple: true, cascade: true } })
    expect(row('Remote').getAttribute('aria-checked')).toBe('true')
    await click(expander('Remote'))
    await finish([{ id: 'r1', label: 'R1' }, { id: 'r2', label: 'R2' }])
    expect(row('R1').getAttribute('aria-checked')).toBe('true')
    expect(row('Remote').getAttribute('aria-checked')).toBe('true')
    expect(ids(model)).toEqual(['remote'])
  })

  it('loads on a click on the row, and from `toggleExpanded`', async () => {
    const { loadChildren } = mountRemote({
      slots: {
        'item-trailing': (slotProps: any) => h('button', {
          'data-action': slotProps.node.key,
          'onClick': (event: Event) => {
            event.stopPropagation()
            slotProps.toggleExpanded()
          },
        }),
      },
    })
    await click('Remote')
    expect(loadChildren).toHaveBeenCalledOnce()
    document.querySelector<HTMLElement>('[data-action="remote-2"]')!.click()
    await nextTick()
    expect(loadChildren).toHaveBeenCalledTimes(2)
  })

  it('skips the Unloaded Parent Nodes on `*` and in `expandAll`', async () => {
    const { items, loadChildren, expanded } = mountRemote()
    items.value.push({ id: 'loaded', label: 'Loaded', children: [{ id: 'sub', label: 'Sub', hasChildren: true }] })
    await nextTick()
    await focusRow('Remote')
    await press('*')
    expect(expanded.value).toEqual(['loaded'])
    expanded.value = []
    await nextTick()
    exposed().expandAll()
    await nextTick()
    expect(expanded.value).toEqual(['loaded'])
    expect(loadChildren).not.toHaveBeenCalled()
  })

  it('loads when `v-model:expanded` changes from outside', async () => {
    const { loadChildren, expanded } = mountRemote()
    expanded.value = ['remote-2']
    await nextTick()
    expect(loadChildren).toHaveBeenCalledOnce()
    expect(loadChildren.mock.calls[0]).toEqual([expect.objectContaining({ key: 'remote-2' }), expect.anything()])
  })

  it('starts no second load when `items` is replaced during a load', async () => {
    const { loadChildren, items, finish } = mountRemote()
    await click(expander('Remote'))
    items.value = remoteItems()
    await nextTick()
    expect(loadChildren).toHaveBeenCalledOnce()
    await finish([{ id: 'r1', label: 'R1' }])
    expect(labels()).toEqual(['Remote', 'R1', 'Local', 'Remote 2'])
  })

  it('changes nothing when a load settles after an unmount', async () => {
    const { wrapper, expanded, fail } = mountRemote()
    await click(expander('Remote'))
    wrapper.unmount()
    await fail()
    expect(expanded.value).toEqual(['remote'])
  })

  it('loads an Expanded Node that becomes an Unloaded Parent Node after a change of `items`', async () => {
    const { loadChildren, items, finish } = mountRemote()
    await click(expander('Remote'))
    await finish([])
    expect(loadChildren).toHaveBeenCalledOnce()
    items.value = remoteItems()
    await nextTick()
    expect(loadChildren).toHaveBeenCalledTimes(2)
  })

  it('loads an Expanded Key when its Unloaded Parent Node first appears in `items`', async () => {
    const { loadChildren, items } = mountRemote({ expanded: ['remote-3'] })
    expect(loadChildren).not.toHaveBeenCalled()
    items.value = [...remoteItems(), { id: 'remote-3', label: 'Remote 3', hasChildren: true }]
    await nextTick()
    expect(loadChildren).toHaveBeenCalledOnce()
    expect(loadChildren.mock.calls[0]).toEqual([expect.objectContaining({ key: 'remote-3' }), expect.anything()])
  })

  it('marks a failed load until the next load of the Node', async () => {
    const { fail, finish } = mountRemote({ slots: { 'item-trailing': ({ loadFailed }) => loadFailed ? 'failed' : '' } })
    await click(expander('Remote'))
    await fail()
    expect(row('Remote').hasAttribute('data-load-failed')).toBe(true)
    expect(row('Remote').textContent).toContain('failed')
    await click(expander('Remote'))
    expect(row('Remote').hasAttribute('data-load-failed')).toBe(false)
    await finish([{ id: 'r1', label: 'R1' }])
    expect(row('Remote').hasAttribute('data-load-failed')).toBe(false)
  })

  it('aborts a load when its Node leaves `items`, and does not collapse or mark it', async () => {
    const { loadChildren, items, expanded } = mountRemote()
    await click(expander('Remote 2'))
    const { signal } = (loadChildren.mock.calls[0] as unknown as [unknown, { signal: AbortSignal }])[1]
    items.value = items.value.slice(0, 2)
    await nextTick()
    expect(signal.aborted).toBe(true)
    expect(expanded.value).toEqual(['remote-2'])
  })

  it('aborts a running load on unmount, but not on a collapse', async () => {
    const { loadChildren, wrapper } = mountRemote()
    await click(expander('Remote'))
    const { signal } = (loadChildren.mock.calls[0] as unknown as [unknown, { signal: AbortSignal }])[1]
    await click(expander('Remote'))
    expect(signal.aborted).toBe(false)
    wrapper.unmount()
    expect(signal.aborted).toBe(true)
  })

  it('steps into a loading Node on a second ArrowRight when the children arrive', async () => {
    const { finish } = mountRemote()
    await focusRow('Remote')
    await press('ArrowRight')
    await press('ArrowRight')
    expect(focusedLabel()).toBe('Remote')
    await finish([{ id: 'r1', label: 'R1' }])
    await nextTick()
    expect(focusedLabel()).toBe('R1')
  })

  it('does not step into a loading Node after focus moves away', async () => {
    const { finish } = mountRemote()
    await focusRow('Remote')
    await press('ArrowRight')
    await press('ArrowRight')
    await press('ArrowDown')
    await press('ArrowUp')
    await finish([{ id: 'r1', label: 'R1' }])
    await nextTick()
    expect(focusedLabel()).toBe('Remote')
  })

  it('does not step into a Node whose load wrote no children', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { finish, items } = mountRemote()
    await focusRow('Remote')
    await press('ArrowRight')
    await press('ArrowRight')
    items.value[0]!.children = []
    await finish(undefined)
    await nextTick()
    expect(focusedLabel()).toBe('Remote')
    items.value[0]!.children = [{ id: 'r1', label: 'R1' }]
    await settle()
    expect(focusedLabel()).toBe('Remote')
  })

  it('collapses both Nodes when two loads fail in one tick', async () => {
    const { expanded, loads } = mountRemote()
    await click(expander('Remote'))
    await click(expander('Remote 2'))
    for (const load of loads) load.reject(new Error('offline'))
    await flushPromises()
    expect(expanded.value).toEqual([])
    expect(row('Remote').dataset.loadFailed).toBe('true')
    expect(row('Remote 2').dataset.loadFailed).toBe('true')
  })

  it('does not load when the parent refuses the expansion', async () => {
    const { loadChildren } = mountRemote({ props: { 'expanded': [], 'onUpdate:expanded': () => {} } })
    await click(expander('Remote'))
    expect(row('Remote').getAttribute('aria-expanded')).toBe('false')
    expect(loadChildren).not.toHaveBeenCalled()
  })

  describe('status', () => {
    beforeEach(() => {
      vi.useFakeTimers()
    })

    afterEach(() => {
      vi.useRealTimers()
    })

    it('announces a failed load in a region that was already in the document', async () => {
      const { loads } = mountRemote()
      const region = document.querySelector('[role="status"]')!
      expect(region.textContent!.trim()).toBe('')
      await click(expander('Remote'))
      loads[0]!.reject(new Error('offline'))
      await vi.advanceTimersByTimeAsync(100)
      expect(document.querySelector('[role="status"]')).toBe(region)
      expect(announcement()).toBe('Could not load Remote.')
    })

    it('names the loads that fail together in one text', async () => {
      const { loads } = mountRemote({ expanded: ['remote', 'remote-2'] })
      loads[0]!.reject(new Error('offline'))
      await vi.advanceTimersByTimeAsync(50)
      expect(announcement()).toBe('')
      loads[1]!.reject(new Error('offline'))
      await vi.advanceTimersByTimeAsync(50)
      expect(announcement()).toBe('Could not load 2 items.')
    })

    it('marks the row with an icon and a text until the next load', async () => {
      const { loads } = mountRemote()
      await click(expander('Remote'))
      loads[0]!.reject(new Error('offline'))
      await vi.advanceTimersByTimeAsync(0)
      expect(expander('Remote').querySelector('.tree-expander-failed')).not.toBeNull()
      expect(row('Remote').querySelector('.sr-only')!.textContent).toBe('Could not load')
      await click(expander('Remote'))
      expect(expander('Remote').querySelector('.tree-expander-failed')).toBeNull()
      expect(row('Remote').querySelector('.sr-only')).toBeNull()
    })

    it('announces a load only when it is slow, and removes the text after it', async () => {
      const { items, loads } = mountRemote()
      await click(expander('Remote'))
      await vi.advanceTimersByTimeAsync(499)
      expect(announcement()).toBe('')
      await vi.advanceTimersByTimeAsync(1)
      expect(announcement()).toBe('Loading Remote…')
      items.value[0]!.children = []
      loads[0]!.resolve()
      await vi.advanceTimersByTimeAsync(500)
      expect(announcement()).toBe('')

      await click(expander('Remote 2'))
      items.value[2]!.children = []
      loads[1]!.resolve()
      await vi.advanceTimersByTimeAsync(1000)
      expect(announcement()).toBe('')
    })

    it('announces a slow load while other loads start and end', async () => {
      const { items, loads, expanded } = mountRemote()
      expanded.value = ['remote']
      await vi.advanceTimersByTimeAsync(400)
      expanded.value = ['remote', 'remote-2']
      await vi.advanceTimersByTimeAsync(50)
      items.value[2]!.children = []
      loads[1]!.resolve()
      await vi.advanceTimersByTimeAsync(50)
      expect(announcement()).toBe('Loading Remote…')
    })

    it('does not announce a load again after another one fails', async () => {
      const { loads } = mountRemote({ expanded: ['remote', 'remote-2'] })
      await vi.advanceTimersByTimeAsync(500)
      expect(announcement()).toBe('Loading 2 items…')
      loads[0]!.reject(new Error('offline'))
      await vi.advanceTimersByTimeAsync(2000)
      expect(announcement()).toBe('Could not load Remote.')
    })

    it('leaves time for the text of a failure before it announces a new load', async () => {
      const { loads, expanded } = mountRemote({ expanded: ['remote'] })
      expanded.value = ['remote', 'remote-2']
      await vi.advanceTimersByTimeAsync(300)
      loads[0]!.reject(new Error('offline'))
      await vi.advanceTimersByTimeAsync(100)
      expect(announcement()).toBe('Could not load Remote.')
      await vi.advanceTimersByTimeAsync(499)
      expect(announcement()).toBe('Could not load Remote.')
      await vi.advanceTimersByTimeAsync(1)
      expect(announcement()).toBe('Loading Remote 2…')
    })

    it('keeps the text of a failure after a slow load', async () => {
      const { loads } = mountRemote()
      await click(expander('Remote'))
      await vi.advanceTimersByTimeAsync(500)
      loads[0]!.reject(new Error('offline'))
      await vi.advanceTimersByTimeAsync(1000)
      expect(announcement()).toBe('Could not load Remote.')
    })
  })

  it('does not load during a server render', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const loadChildren = vi.fn(() => Promise.resolve())
    const app = createSSRApp(() => h(Tree as any, {
      'aria-label': 'Library',
      'items': remoteItems(),
      'itemKey': 'id',
      'itemHasChildren': 'hasChildren',
      'loadChildren': loadChildren,
      'expanded': ['remote'],
    }))
    app.use(testI18n())
    const html = await renderToString(app)
    expect(loadChildren).not.toHaveBeenCalled()
    expect(html).toContain('aria-expanded="true"')
    expect(html).not.toContain('aria-busy')
  })
})

describe('Tree — Move', () => {
  /** A Tree whose `move` handler changes `items`, as the README shows. */
  function mountMovable(options: { locale?: 'en' | 'ja', model?: unknown, expanded?: Key[], props?: Record<string, any>, slots?: Record<string, (props: any) => any> } = {}) {
    const items = reactive(makeItems())
    const model = ref(options.model)
    const expanded = ref<Key[]>(options.expanded ?? ['movies', 'music'])
    const onMove = vi.fn((event: any) => moveTreeItems(items, event))
    const wrapper = mount(defineComponent({
      render: () => h(Tree as any, {
        'aria-label': 'Library',
        items,
        'itemKey': 'id',
        'itemValue': 'id',
        'draggable': true,
        'expanded': expanded.value,
        'onUpdate:expanded': (value: Key[]) => {
          expanded.value = value
        },
        ...('model' in options && {
          'multiple': true,
          'modelValue': model.value,
          'onUpdate:modelValue': (value: unknown) => {
            model.value = value
          },
        }),
        onMove,
        ...options.props,
      }, options.slots),
    }), attach(options.locale))
    mounted.push(wrapper)
    return { items, model, expanded, onMove }
  }

  const cut = () => press('x', primaryKey())
  const moving = () => rows().filter(el => el.dataset.moving).map(el => el.textContent?.trim())

  describe('keyboard', () => {
    it('cancels a keyboard Move when a search starts', async () => {
      const props = reactive<Record<string, any>>({})
      const { onMove } = mountMovable({ props })
      await focusRow('Rock')
      await cut()
      expect(moving()).toEqual(['Rock'])
      props.searchQuery = 'rock'
      await settle()
      expect(moving()).toEqual([])
      await press('Enter')
      expect(onMove).not.toHaveBeenCalled()
    })

    it('starts with Ctrl+X, steps with the arrow keys and drops with Enter', async () => {
      const { onMove, items } = mountMovable()
      await focusRow('Rock')
      await cut()
      expect(moving()).toEqual(['Rock'])
      // The Move starts at the place of Rock, so no row is a Drop Target yet.
      expect(dropPositions()).toEqual([])
      expect(announcement()).toMatch(/^Moving Rock\. Press the arrow keys/)

      // Rock is the last child of Music, so the next place is after Music.
      await press('ArrowDown')
      expect(dropPositions()).toEqual(['after Music'])
      expect(announcement()).toBe('After Music, level 1.')

      await press('ArrowDown')
      expect(dropPositions()).toEqual(['after passwords.txt'])
      expect(announcement()).toBe('After passwords.txt, level 1.')

      await press('Enter')
      expect(onMove).toHaveBeenCalledOnce()
      const event = onMove.mock.calls[0]![0]
      expect(event.nodes.map((n: any) => n.key)).toEqual(['rock'])
      expect(event.parent).toBeNull()
      expect(event.index).toBe(3)
      expect(event.target).toMatchObject({ position: 'after', node: { key: 'passwords' } })
      expect(items.map(i => i.id)).toEqual(['movies', 'music', 'passwords', 'rock'])
      await nextTick()
      expect(labels().at(-1)).toBe('Rock')
      expect(focusedLabel()).toBe('Rock')
      expect(moving()).toEqual([])
      expect(announcement()).toBe('Moved Rock after passwords.txt.')
    })

    it('cancels with Escape and emits nothing', async () => {
      const { onMove } = mountMovable()
      await focusRow('Rock')
      await cut()
      await press('ArrowDown')
      await press('Escape')
      expect(onMove).not.toHaveBeenCalled()
      expect(dropPositions()).toEqual([])
      expect(announcement()).toBe('Move cancelled.')
    })

    it('cancels on Tab and leaves Tab to the browser', async () => {
      mountMovable()
      await focusRow('Rock')
      await cut()
      const event = await press('Tab')
      expect(event.defaultPrevented).toBe(false)
      expect(moving()).toEqual([])
    })

    it('ignores the other Tree keys during a Move', async () => {
      const { expanded } = mountMovable()
      await focusRow('Rock')
      await cut()
      await press('*')
      await press('m')
      expect(expanded.value).toEqual(['movies', 'music'])
      expect(focusedLabel()).toBe('Rock')
    })

    it('expands and collapses an "on" target with Right and Left', async () => {
      const { expanded } = mountMovable()
      await focusRow('Rock')
      await cut()
      // "On Music" is the place of Rock, so the steps up are after Movies, after Comedy, on Comedy.
      for (let i = 0; i < 3; i++) await press('ArrowUp')
      expect(dropPositions()).toEqual(['on Comedy'])
      await press('ArrowRight')
      expect(expanded.value).toContain('comedy')
      expect(labels()).toContain('Superbad')
      await press('ArrowLeft')
      expect(expanded.value).not.toContain('comedy')
    })

    it('drops "on" a Parent Node after its last child, and expands it', async () => {
      const { onMove, expanded } = mountMovable()
      await focusRow('passwords.txt')
      await cut()
      for (let i = 0; i < 6 && dropPositions()[0] !== 'on Comedy'; i++) await press('ArrowUp')
      expect(dropPositions()).toEqual(['on Comedy'])
      await press('Enter')
      expect(onMove.mock.calls[0]![0]).toMatchObject({ parent: { key: 'comedy' }, index: 1 })
      expect(expanded.value).toContain('comedy')
      await nextTick()
      expect(focusedLabel()).toBe('passwords.txt')
    })

    it('changes nothing on Enter right after Ctrl+X', async () => {
      const { onMove, items } = mountMovable()
      await focusRow('Rock')
      await cut()
      await press('Enter')
      expect(onMove).not.toHaveBeenCalled()
      expect(items[1]!.children!.map(i => i.id)).toEqual(['rock'])
      expect(announcement()).toBe('Move cancelled.')
    })

    it('skips the Drop Targets that leave every Moved Node at its place', async () => {
      mountMovable()
      await focusRow('Rock')
      await cut()
      await press('ArrowUp')
      // "On Music" puts Rock where it is.
      expect(dropPositions()).toEqual(['after Movies'])
    })

    it('does not collapse a Parent Node above a Moved Node', async () => {
      const { expanded } = mountMovable({ expanded: ['movies', 'action', 'action-2000s'] })
      await focusRow('Gladiator')
      await cut()
      for (let i = 0; i < 12 && dropPositions()[0] !== 'on Movies'; i++) await press('ArrowUp')
      expect(dropPositions()).toEqual(['on Movies'])
      await press('ArrowLeft')
      expect(expanded.value).toContain('movies')
      expect(focusedLabel()).toBe('Gladiator')
      expect(moving()).toEqual(['Gladiator'])
    })

    it('moves the Selected Nodes when the Focused Node is selected, without the ones below another', async () => {
      const { onMove } = mountMovable({ model: ['music', 'rock', 'passwords'] })
      await focusRow('passwords.txt')
      await cut()
      // Rock goes with Music. The row of Music dims its children.
      expect(moving()).toEqual(['Music', 'passwords.txt'])
      for (let i = 0; i < 6 && dropPositions()[0] !== 'on Comedy'; i++) await press('ArrowUp')
      await press('Enter')
      const event = onMove.mock.calls[0]![0]
      expect(event.nodes.map((n: any) => n.key)).toEqual(['music', 'passwords'])
    })

    it('moves only the Focused Node when it is not selected', async () => {
      mountMovable({ model: ['music'] })
      await focusRow('passwords.txt')
      await cut()
      expect(moving()).toEqual(['passwords.txt'])
    })

    it('does not start on a Node that `itemDraggable` refuses, and leaves it out of a selection', async () => {
      const canMove = (item: Entry) => item.id !== 'rock'
      const { onMove } = mountMovable({ model: ['rock', 'passwords'], props: { itemDraggable: canMove } })
      await focusRow('Rock')
      await cut()
      expect(moving()).toEqual([])
      await focusRow('passwords.txt')
      await cut()
      expect(moving()).toEqual(['passwords.txt'])
      for (let i = 0; i < 6 && dropPositions()[0] !== 'on Comedy'; i++) await press('ArrowUp')
      await press('Enter')
      expect(onMove.mock.calls[0]![0].nodes.map((n: any) => n.key)).toEqual(['passwords'])
    })

    it('skips the Drop Targets that `canDrop` refuses', async () => {
      const canDrop = vi.fn((_nodes: unknown, target: any) => target.position !== 'on')
      mountMovable({ props: { canDrop } })
      await focusRow('Rock')
      await cut()
      await press('ArrowUp')
      // "on Music" is next without `canDrop`.
      expect(dropPositions()).toEqual(['after Movies'])
      expect(canDrop).toHaveBeenCalled()
    })

    it('does nothing with Ctrl+X without `draggable`', async () => {
      mountMovable({ props: { draggable: false } })
      await focusRow('Rock')
      const event = await cut()
      expect(event.defaultPrevented).toBe(false)
      expect(moving()).toEqual([])
      expect(announcement()).toBe('')
    })

    it('steps from the nearest Visible ancestor when a collapse hides the Focused Node', async () => {
      const { expanded } = mountMovable()
      await focusRow('Rock')
      await cut()
      expanded.value = ['movies']
      await settle()
      // Music holds Rock, so "on Music" changes nothing, and the next place is after Music.
      await press('ArrowDown')
      expect(dropPositions()).toEqual(['after Music'])
    })

    it('clears a Drop Target that a collapse hides, and steps from its nearest Visible ancestor', async () => {
      const { expanded, onMove } = mountMovable()
      await focusRow('passwords.txt')
      await cut()
      await press('ArrowUp')
      expect(dropPositions()).toEqual(['after Rock'])
      expanded.value = ['movies']
      await settle()
      expect(dropPositions()).toEqual([])
      await press('Enter')
      expect(onMove).not.toHaveBeenCalled()

      expanded.value = ['movies', 'music']
      await settle()
      await cut()
      await press('ArrowUp')
      expect(dropPositions()).toEqual(['after Rock'])
      expanded.value = ['movies']
      await settle()
      // The step starts at Music, the nearest Visible ancestor of Rock.
      await press('ArrowUp')
      expect(dropPositions()).toEqual(['after Movies'])
    })

    it('keeps Escape during a Move from a Popover or a dialog around the Tree', async () => {
      mountMovable()
      const onKeydown = vi.fn()
      document.body.addEventListener('keydown', onKeydown)
      onTestFinished(() => document.body.removeEventListener('keydown', onKeydown))
      await focusRow('Rock')
      await cut()
      onKeydown.mockClear()
      await press('Escape')
      expect(onKeydown).not.toHaveBeenCalled()
      // Without a Move, the key belongs to whatever is around the Tree.
      await press('Escape')
      expect(onKeydown).toHaveBeenCalledOnce()
    })

    it('speaks the language of the app, with `moveMessages` as the override', async () => {
      mountMovable({ locale: 'ja', props: { moveMessages: { cancel: () => 'custom' } } })
      await focusRow('Rock')
      await cut()
      expect(announcement()).toMatch(/^Rockを移動します。/)
      await press('ArrowDown')
      expect(announcement()).toBe('Musicの後、レベル1。')
      await press('Escape')
      expect(announcement()).toBe('custom')
    })

    it('cancels when a Moved Node leaves `items`', async () => {
      const { items } = mountMovable()
      await focusRow('Rock')
      await cut()
      items[1]!.children = []
      await flushPromises()
      expect(announcement()).toBe('Move cancelled.')
      expect(dropPositions()).toEqual([])
    })
  })

  describe('moveNodes', () => {
    it('moves as a drop does: the event, the live region and focus', async () => {
      const { items, onMove } = mountMovable()
      expect(exposed().moveNodes(['rock'], { key: 'passwords', position: 'before' })).toBe(true)
      expect(onMove.mock.calls[0]![0]).toMatchObject({ nodes: [{ key: 'rock' }], parent: null, index: 2 })
      await flushPromises()
      expect(items.map(item => item.id)).toEqual(['movies', 'music', 'rock', 'passwords'])
      expect(announcement()).toBe('Moved Rock before passwords.txt.')
      expect(focusedLabel()).toBe('Rock')
    })

    it('reveals a Node that it moves into a collapsed Parent Node', async () => {
      mountMovable({ expanded: [] })
      expect(exposed().moveNodes(['passwords'], { key: 'gladiator', position: 'after' })).toBe(true)
      await flushPromises()
      expect(focusedLabel()).toBe('passwords.txt')
      expect(row('passwords.txt').getAttribute('aria-level')).toBe('4')
    })

    it('expands an "on" target without the animation, which would move the row after the scroll', async () => {
      mountMovable({ expanded: [] })
      exposed().moveNodes(['passwords'], { key: 'music', position: 'on' })
      await flushPromises()
      expect(focusedLabel()).toBe('passwords.txt')
      expect(row('passwords.txt').closest('transition-stub')!.getAttribute('css')).toBe('false')
    })

    it('moves in tree order, and a Node below another one goes with it', () => {
      const { onMove } = mountMovable()
      exposed().moveNodes(['passwords', 'gladiator', 'action'], { key: 'music', position: 'on' })
      expect(onMove.mock.calls[0]![0].nodes.map((node: any) => node.key)).toEqual(['action', 'passwords'])
    })

    it.each<[string, Key[], TreeDropTargetByKey, Record<string, any>]>([
      ['no Key', [], { key: 'music', position: 'on' }, {}],
      ['an unknown Key', ['rock', 'nothing'], { key: 'movies', position: 'on' }, {}],
      ['an unknown target', ['rock'], { key: 'nothing', position: 'on' }, {}],
      ['the same place', ['rock'], { key: 'music', position: 'on' }, {}],
      ['a target below a Moved Node', ['movies'], { key: 'action', position: 'on' }, {}],
      ['"on" a Leaf Node', ['rock'], { key: 'passwords', position: 'on' }, {}],
      ['a Node that `itemDraggable` refuses', ['rock', 'passwords'], { key: 'movies', position: 'on' }, { itemDraggable: (item: Entry) => item.id !== 'rock' }],
      ['a target that `canDrop` refuses', ['rock'], { key: 'movies', position: 'on' }, { canDrop: () => false }],
      ['a Tree without `draggable`', ['rock'], { key: 'movies', position: 'on' }, { draggable: false }],
      ['a disabled Tree', ['rock'], { key: 'movies', position: 'on' }, { disabled: true }],
      ['a search', ['rock'], { key: 'movies', position: 'on' }, { searchQuery: 'r' }],
    ])('returns `false` and emits nothing for %s', (_name, keys, target, props) => {
      const { onMove } = mountMovable({ props })
      expect(exposed().moveNodes(keys, target)).toBe(false)
      expect(onMove).not.toHaveBeenCalled()
      expect(moving()).toEqual([])
    })

    it('leaves a keyboard Move of the user alone', async () => {
      const { onMove } = mountMovable()
      await focusRow('Rock')
      await cut()
      expect(exposed().moveNodes(['passwords'], { key: 'movies', position: 'before' })).toBe(false)
      await flushPromises()
      expect(moving()).toEqual(['Rock'])
      expect(onMove).not.toHaveBeenCalled()
    })

    it('moves nothing until the Tree has the new `items` of the last Move', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      const items = shallowRef(['a', 'b', 'c', 'd'].map(id => ({ id, label: id })))
      const props = reactive({
        items,
        onMove: (event: any) => {
          moveTreeItems(items.value, event)
          items.value = [...items.value]
        },
      })
      mountMovable({ props })
      expect(exposed().moveNodes(['a'], { key: 'd', position: 'after' })).toBe(true)
      expect(exposed().moveNodes(['b'], { key: 'c', position: 'after' })).toBe(false)
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('`moveNodes`'))
      await nextTick()
      expect(exposed().moveNodes(['b'], { key: 'c', position: 'after' })).toBe(true)
      expect(items.value.map(item => item.id)).toEqual(['c', 'b', 'd', 'a'])
    })

    it('moves two times in one tick when `items` changes in place', () => {
      const { items } = mountMovable()
      expect(exposed().moveNodes(['passwords'], { key: 'movies', position: 'before' })).toBe(true)
      expect(exposed().moveNodes(['music'], { key: 'movies', position: 'before' })).toBe(true)
      expect(items.map(item => item.id)).toEqual(['passwords', 'music', 'movies'])
    })

    it('does not expand the old place when the handler changes nothing', async () => {
      const { expanded } = mountMovable({ expanded: [], props: { onMove: () => {} } })
      exposed().moveNodes(['rock'], { key: 'passwords', position: 'after' })
      await flushPromises()
      expect(expanded.value).toEqual([])
      expect(focusedLabel()).toBe('Music')
    })

    it('focuses the new parent when the handler changes `items` later', async () => {
      let save = () => {}
      const { items } = mountMovable({
        expanded: [],
        props: {
          onMove: (event: any) => {
            save = () => moveTreeItems(items, event)
          },
        },
      })
      exposed().moveNodes(['passwords'], { key: 'rock', position: 'after' })
      await flushPromises()
      expect(focusedLabel()).toBe('passwords.txt')
      save()
      await flushPromises()
      expect(focusedLabel()).toBe('Music')
    })
  })

  describe('hint', () => {
    function description() {
      const ids = document.querySelector('[role="tree"]')!.getAttribute('aria-describedby')
      return ids?.split(' ').map(id => document.getElementById(id)?.textContent)
    }

    it('names the key of a keyboard Move, after the description of the consumer', async () => {
      const note = document.createElement('p')
      note.id = 'note'
      note.textContent = 'Two levels'
      document.body.append(note)
      mountMovable({ props: { 'aria-describedby': 'note' } })
      expect(description()).toEqual(['Two levels', 'Press Ctrl+X to move an item'])
    })

    it('names the key of an Apple platform', async () => {
      stubPlatform('MacIntel')
      mountMovable()
      await nextTick()
      expect(description()).toEqual(['Press Command+X to move an item'])
    })

    it('is not there when no Move can start', async () => {
      const props = reactive<Record<string, any>>({ searchQuery: 'r' })
      mountMovable({ props })
      expect(description()).toBeUndefined()
      props.searchQuery = ''
      await nextTick()
      expect(description()).toHaveLength(1)
      props.draggable = false
      await nextTick()
      expect(description()).toBeUndefined()
    })
  })

  describe('pointer', () => {
    const ROW = 28
    const INDENT = 16

    /** jsdom has no layout. Each Visible Node gets a row box from its index and its level. */
    function layout() {
      const tree = document.querySelector<HTMLElement>('[role="tree"]')!
      const visible = rows()
      tree.getBoundingClientRect = () => DOMRect.fromRect({ x: 0, y: 0, width: 300, height: visible.length * ROW + 40 })
      visible.forEach((el, index) => {
        const level = Number(el.getAttribute('aria-level'))
        const x = (level - 1) * INDENT
        el.getBoundingClientRect = () => DOMRect.fromRect({ x, y: index * ROW, width: 300 - x, height: ROW })
      })
    }

    /** The pointer at `fraction` of the height of the row of `label`. */
    function over(label: string, fraction: number, x = 200) {
      const rect = row(label).getBoundingClientRect()
      return drag('dragover', row(label), { x, y: rect.top + rect.height * fraction })
    }

    it('drops "on" a Parent Node from the middle of its row', async () => {
      const { onMove } = mountMovable()
      await nextTick()
      layout()
      const transfer = dataTransfer()
      drag('dragstart', row('Rock'), {}, transfer)
      expect(transfer.effectAllowed).toBe('move')
      expect(transfer.setData).toHaveBeenCalledWith('text/plain', 'Rock')
      await nextTick()
      expect(moving()).toEqual(['Rock'])

      const event = over('Action', 0.5)
      expect(event.defaultPrevented).toBe(true)
      await nextTick()
      expect(dropPositions()).toEqual(['on Action'])

      drag('drop', row('Action'))
      expect(onMove.mock.calls[0]![0]).toMatchObject({ parent: { key: 'action' }, index: 2 })
    })

    it('reads before and after from the edges of a row, and the level from the inline position', async () => {
      mountMovable()
      await nextTick()
      layout()
      drag('dragstart', row('passwords.txt'))
      over('Action', 0.1)
      await nextTick()
      expect(dropPositions()).toEqual(['before Action'])
      over('Rock', 0.9, 4)
      await nextTick()
      // Left of the row of Rock, below the last child of Music: after Music.
      expect(dropPositions()).toEqual(['after Music'])
      over('Rock', 0.9, 40)
      await nextTick()
      expect(dropPositions()).toEqual(['after Rock'])
    })

    it('refuses a Moved Node as a Drop Target', async () => {
      mountMovable()
      await nextTick()
      layout()
      drag('dragstart', row('Music'))
      const event = over('Rock', 0.5)
      expect(event.defaultPrevented).toBe(false)
      await nextTick()
      expect(dropPositions()).toEqual([])
    })

    it('drops after the last root Node below the last row', async () => {
      const { onMove } = mountMovable()
      await nextTick()
      layout()
      drag('dragstart', row('Action'))
      const tree = document.querySelector('[role="tree"]')!
      drag('dragover', tree, { y: rows().length * ROW + 20 })
      await nextTick()
      expect(dropPositions()).toEqual(['after passwords.txt'])
      drag('drop', tree)
      expect(onMove.mock.calls[0]![0]).toMatchObject({ parent: null, index: 3 })
    })

    it('expands a collapsed Parent Node after a hover on the middle of its row', async () => {
      vi.useFakeTimers()
      try {
        const { expanded } = mountMovable({ expanded: ['music'] })
        await nextTick()
        layout()
        drag('dragstart', row('Rock'))
        over('Movies', 0.5)
        vi.advanceTimersByTime(700)
        expect(expanded.value).not.toContain('movies')
        over('Movies', 0.55)
        vi.advanceTimersByTime(100)
        expect(expanded.value).toContain('movies')
      } finally {
        vi.useRealTimers()
      }
    })

    it('does not expand when the pointer leaves the middle first', async () => {
      vi.useFakeTimers()
      try {
        const { expanded } = mountMovable({ expanded: ['music'] })
        await nextTick()
        layout()
        drag('dragstart', row('Rock'))
        over('Movies', 0.5)
        over('Movies', 0.9)
        vi.advanceTimersByTime(1000)
        expect(expanded.value).not.toContain('movies')
      } finally {
        vi.useRealTimers()
      }
    })

    it('does not expand a Parent Node that `canDrop` refuses "on"', async () => {
      vi.useFakeTimers()
      try {
        const canDrop = (_nodes: unknown, target: any) => !(target.position === 'on' && target.node.key === 'movies')
        const { expanded } = mountMovable({ expanded: ['music'], props: { canDrop } })
        await nextTick()
        layout()
        drag('dragstart', row('Rock'))
        over('Movies', 0.5)
        vi.advanceTimersByTime(1000)
        expect(expanded.value).not.toContain('movies')
      } finally {
        vi.useRealTimers()
      }
    })

    it('keeps the Move when a hover expansion loads children, and takes "on" after the load', async () => {
      const { items, expanded } = mountMovable({
        expanded: ['music'],
        props: {
          itemHasChildren: 'hasChildren',
          loadChildren: async (node: any) => {
            node.item.children = [{ id: 'remote-1', label: 'Remote 1' }]
          },
        },
      })
      items.push({ id: 'remote', label: 'Remote', hasChildren: true } as unknown as Entry)
      await nextTick()
      layout()
      drag('dragstart', row('Rock'))
      // An Unloaded Parent Node has no "on" yet.
      over('Remote', 0.5)
      await nextTick()
      expect(dropPositions()).toEqual(['after Remote'])
      await new Promise(resolve => setTimeout(resolve, 850))
      expect(expanded.value).toContain('remote')
      await flushPromises()
      await nextTick()
      layout()
      expect(moving()).toEqual(['Rock'])
      over('Remote', 0.5)
      await nextTick()
      expect(dropPositions()).toEqual(['on Remote'])
    })

    it('clears a Drop Target whose Node leaves `items`, and does not bring it back', async () => {
      const { items } = mountMovable()
      await nextTick()
      layout()
      drag('dragstart', row('Rock'))
      over('Action', 0.5)
      await nextTick()
      expect(dropPositions()).toEqual(['on Action'])
      const [action] = items[0]!.children!.splice(0, 1)
      await nextTick()
      items[0]!.children!.unshift(action!)
      await settle()
      expect(dropPositions()).toEqual([])
      expect(moving()).toEqual(['Rock'])
    })

    it('ends the Move on `dragend` without a drop', async () => {
      const { onMove } = mountMovable()
      await nextTick()
      layout()
      drag('dragstart', row('Rock'))
      over('Action', 0.5)
      drag('dragend', row('Rock'))
      await nextTick()
      expect(onMove).not.toHaveBeenCalled()
      expect(dropPositions()).toEqual([])
      expect(moving()).toEqual([])
    })

    it('starts no drag on a Node that `itemDraggable` refuses', async () => {
      mountMovable({ props: { itemDraggable: (item: Entry) => item.id !== 'rock' } })
      await nextTick()
      expect(row('Rock').getAttribute('draggable')).toBeNull()
      expect(row('Music').getAttribute('draggable')).toBe('true')
      const event = drag('dragstart', row('Rock'))
      expect(event.defaultPrevented).toBe(true)
    })

    it('uses a chip as the drag image of several Nodes', async () => {
      mountMovable({ model: ['rock', 'passwords'] })
      await nextTick()
      const transfer = dataTransfer()
      drag('dragstart', row('Rock'), {}, transfer)
      expect(transfer.setDragImage).toHaveBeenCalledOnce()
      expect((transfer.setDragImage.mock.calls[0]![0] as HTMLElement).textContent).toBe('2 items')
    })

    it('gives `moving` and `dropPosition` to the slots', async () => {
      const seen: Record<string, string> = {}
      mountMovable({
        slots: {
          'item-trailing': (props: any) => {
            seen[props.node.key] = `${props.moving} ${props.dropPosition}`
            return null
          },
        },
      })
      await nextTick()
      layout()
      drag('dragstart', row('Rock'))
      over('Movies', 0.5)
      await nextTick()
      expect(seen.rock).toBe('true null')
      expect(seen.movies).toBe('false on')
    })

    it('reads the row under the pointer from the layout in a virtual Tree, and draws one line', async () => {
      const { onMove } = mountMovable({ props: { virtual: true } })
      await nextTick()
      const tree = document.querySelector<HTMLElement>('[role="tree"]')!
      tree.getBoundingClientRect = () => DOMRect.fromRect({ x: 0, y: 0, width: 300, height: 400 })
      drag('dragstart', row('Action'))
      await nextTick()
      // Visible Nodes: Movies, Action, Comedy, Music, Rock, passwords.txt. Rock is index 4, and
      // the pointer is left of its row, below the last child of Music.
      drag('dragover', tree, { x: 4, y: 4 * 28 + 25 })
      await nextTick()
      expect(dropPositions()).toEqual(['after Music'])
      // Below Rock, the last descendant of Music that is a Visible Node, at the level of Music.
      const line = document.querySelector<HTMLElement>('.tree-drop-line')!
      expect(line.style.getPropertyValue('--tree-index')).toBe('5')
      expect(line.style.getPropertyValue('--tree-level')).toBe('1')
      drag('drop', tree)
      expect(onMove.mock.calls[0]![0]).toMatchObject({ parent: null, index: 2 })
    })
  })

  describe('virtual', () => {
    it('dims each row at or below a Moved Node, and draws the line of the Drop Target', async () => {
      mountMovable({ props: { virtual: true } })
      await nextTick()
      await focusRow('Music')
      await cut()
      expect(rows().filter(el => el.closest('[data-dimmed]')).map(el => el.textContent?.trim())).toEqual(['Music', 'Rock'])
      await press('Escape')
      expect(document.querySelector('[data-dimmed]')).toBeNull()
      await focusRow('passwords.txt')
      await cut()
      await press('ArrowUp')
      expect(dropPositions()).toEqual(['after Rock'])
      const line = document.querySelector<HTMLElement>('.tree-drop-line')!
      expect(line.style.getPropertyValue('--tree-index')).toBe('5')
      expect(line.style.getPropertyValue('--tree-level')).toBe('2')
    })

    it('draws no line for an "on" Drop Target', async () => {
      mountMovable({ props: { virtual: true } })
      await nextTick()
      await focusRow('passwords.txt')
      await cut()
      while (!dropPositions()[0]?.startsWith('on')) await press('ArrowUp')
      expect(document.querySelector('.tree-drop-line')).toBeNull()
    })
  })
})

describe('Tree — virtual', () => {
  const ROW = 28
  const VIEW = 280

  beforeEach(() => {
    // the test DOM has no layout: ten rows are in view
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(VIEW)
  })

  /** 50 root Nodes, `Node 0` to `Node 49`. */
  function mountLong(props: Record<string, any> = {}) {
    const items = Array.from({ length: 50 }, (_, index) => ({ id: `n${index}`, label: `Node ${index}` }))
    const wrapper = mount(defineComponent({
      render: () => h(Tree as any, { 'aria-label': 'Long', items, 'itemKey': 'id', 'virtual': true, ...props }),
    }), attach())
    mounted.push(wrapper)
    return document.querySelector<HTMLElement>('[role="tree"]')!
  }

  async function scrollTo(tree: HTMLElement, top: number) {
    tree.scrollTop = top
    tree.dispatchEvent(new Event('scroll'))
    await nextTick()
  }

  it('renders the rows in view and four on each side, at their positions', async () => {
    const tree = mountLong()
    await nextTick()
    // 10 rows in view, 1 for a row in view in part after a scroll, and 4 below; none above the first.
    expect(labels()).toEqual(Array.from({ length: 15 }, (_, index) => `Node ${index}`))
    expect(tree.style.getPropertyValue('--tree-height')).toBe(`${50 * ROW}px`)
    expect(tree.style.getPropertyValue('--tree-row-height')).toBe(`${ROW}px`)
    expect(row('Node 3').closest('li')!.style.getPropertyValue('--tree-index')).toBe('3')
    expect(row('Node 3').getAttribute('aria-posinset')).toBe('4')
    expect(row('Node 3').getAttribute('aria-setsize')).toBe('50')
  })

  it('renders `overscan` rows on each side', async () => {
    const tree = mountLong({ virtual: { overscan: 1 } })
    await nextTick()
    await scrollTo(tree, 25 * ROW)
    // rows 24 to 36, and Node 0, the row that Tab enters
    expect(labels()).toEqual(['Node 0', ...Array.from({ length: 13 }, (_, index) => `Node ${24 + index}`)])
  })

  it('renders other rows after a scroll', async () => {
    const tree = mountLong()
    await nextTick()
    await scrollTo(tree, 25 * ROW)
    // Index 25 is at the top of the view: rows 21 to 39, and Node 0, the row that Tab enters.
    expect(labels()).toEqual(['Node 0', ...Array.from({ length: 19 }, (_, index) => `Node ${21 + index}`)])
  })

  it('keeps the row of the Focused Node when it scrolls out of view', async () => {
    const tree = mountLong()
    await nextTick()
    await focusRow('Node 0')
    await scrollTo(tree, 25 * ROW)
    expect(labels()[0]).toBe('Node 0')
    expect(labels()[1]).toBe('Node 21')
    expect(focusedLabel()).toBe('Node 0')
  })

  it('scrolls to a row that is not rendered, then focuses it', async () => {
    const tree = mountLong()
    await nextTick()
    await focusRow('Node 0')
    await press('End')
    expect(focusedLabel()).toBe('Node 49')
    expect(tree.scrollTop).toBe(50 * ROW - VIEW)
    await press('Home')
    expect(focusedLabel()).toBe('Node 0')
    expect(tree.scrollTop).toBe(0)
  })

  it('has the row of a revealed Node, with focus, when the promise resolves', async () => {
    mountLong()
    expect(await exposed().reveal('n40')).toBe(true)
    expect(focusedLabel()).toBe('Node 40')
    expect(await exposed().reveal('n3', { focus: false })).toBe(true)
    expect(labels()).toContain('Node 3')
    expect(focusedLabel()).toBe('Node 40')
  })

  it('keeps the row that started a drag', async () => {
    const tree = mountLong({ draggable: true })
    await nextTick()
    // Not Node 0, which is kept as the row that Tab enters.
    drag('dragstart', row('Node 1'))
    await scrollTo(tree, 25 * ROW)
    expect(labels().slice(0, 2)).toEqual(['Node 0', 'Node 1'])
    row('Node 1').dispatchEvent(new Event('dragend', { bubbles: true }))
    await nextTick()
    expect(labels().slice(0, 2)).toEqual(['Node 0', 'Node 21'])
  })

  it('gives the rows the indentation that a pointer Move reads the level from', async () => {
    const tree = mountLong({ items: makeItems(), expanded: ['music'], draggable: true })
    await nextTick()
    const indent = Number.parseFloat(tree.style.getPropertyValue('--tree-indent'))
    expect(indent).toBeGreaterThan(0)
    // `Rock` is the last child of `Music`, at index 2 and level 2. Its row starts at one indentation.
    const y = 2.9 * ROW
    drag('dragstart', row('Movies'))
    drag('dragover', row('Rock'), { x: indent - 1, y })
    await nextTick()
    expect(dropPositions()).toEqual(['after Music'])
    drag('dragover', row('Rock'), { x: indent, y })
    await nextTick()
    expect(dropPositions()).toEqual(['after Rock'])
  })

  it('gives a nested Tree the same indentation', async () => {
    const indentOf = (tree: HTMLElement) => tree.style.getPropertyValue('--tree-indent')
    const virtual = indentOf(mountLong())
    expect(virtual).not.toBe('')
    mounted.pop()!.unmount()
    expect(indentOf(mountLong({ virtual: false }))).toBe(virtual)
  })

  it('renders flat rows with no nested group', async () => {
    mountLong({ items: makeItems(), expanded: ['movies'] })
    await nextTick()
    expect(document.querySelector('[role="group"]')).toBeNull()
    expect(labels()).toEqual(['Movies', 'Action', 'Comedy', 'Music', 'passwords.txt'])
    expect(row('Action').closest('li')!.style.getPropertyValue('--tree-level')).toBe('2')
  })

  it('keeps the row that Tab enters when it is out of view', async () => {
    const tree = mountLong()
    await nextTick()
    await scrollTo(tree, 25 * ROW)
    const stops = () => [...tree.querySelectorAll<HTMLElement>('[role="treeitem"][tabindex="0"]')]
    expect(stops().map(el => el.textContent?.trim())).toEqual(['Node 0'])
  })

  it('keeps the row of the Selected Node for Tab after focus leaves', async () => {
    const tree = mountLong({ itemValue: 'id', modelValue: 'n40' })
    await nextTick()
    await focusRow('Node 0')
    ;(document.activeElement as HTMLElement).blur()
    // A `focusout` without `relatedTarget` takes effect after the next update.
    await nextTick()
    await nextTick()
    const stops = [...tree.querySelectorAll<HTMLElement>('[role="treeitem"][tabindex="0"]')]
    expect(stops.map(el => el.textContent?.trim())).toEqual(['Node 40'])
  })

  it('keeps the row that has focus until the row of the new Focused Node takes focus', async () => {
    mountLong()
    await nextTick()
    await focusRow('Node 0')
    const holder = row('Node 0')
    const original = HTMLElement.prototype.focus
    const holderConnected: boolean[] = []
    vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(function (this: HTMLElement, options) {
      holderConnected.push(holder.isConnected)
      original.call(this, options)
    })
    await press('End')
    expect(focusedLabel()).toBe('Node 49')
    // Without the Kept Row of the focus holder, focus would go to `<body>` before `Node 49` mounts.
    expect(holderConnected).toEqual([true])
    await nextTick()
    expect(holder.isConnected).toBe(false)
  })

  it('does not take focus back in an effect that calls `focus` for a row that is not rendered', async () => {
    mountLong()
    await nextTick()
    const tree = exposed()
    onTestFinished(watchEffect(() => tree.focus('n40')))
    await settle()
    expect(focusedLabel()).toBe('Node 40')
    await press('ArrowDown')
    expect(focusedLabel()).toBe('Node 41')
  })

  it('scrolls to the top when the Search Query changes', async () => {
    const props = reactive({ searchQuery: '' })
    const tree = mountLong(props)
    await nextTick()
    await scrollTo(tree, 25 * ROW)
    props.searchQuery = 'Node 4'
    await settle()
    expect(tree.scrollTop).toBe(0)
    // Node 4, and Node 40 to Node 49.
    expect(labels()).toHaveLength(11)
  })

  it('scrolls to a Drop Target of a keyboard Move whose row is not rendered', async () => {
    const tree = mountLong({ draggable: true })
    await nextTick()
    await focusRow('Node 0')
    await scrollTo(tree, 25 * ROW)
    expect(labels()).not.toContain('Node 1')
    await press('x', primaryKey())
    await press('ArrowDown')
    // The Drop Target is after `Node 1`, at index 1.
    expect(document.querySelector('[data-drop-position="after"]')!.textContent!.trim()).toBe('Node 1')
    expect(tree.scrollTop).toBe(1 * ROW)
    expect(focusedLabel()).toBe('Node 0')
  })
})

describe('Tree — search', () => {
  /** `props` is reactive, so that a test can change the Search Query. */
  function mountSearch(searchQuery: string, options: HostOptions = {}) {
    const props = reactive<Record<string, any>>({ searchQuery, ...options.props })
    return { props, ...mountTree({ ...options, props }) }
  }

  it('shows the Matching Nodes and their ancestors, Expanded, and does not write `expanded`', () => {
    const { expanded } = mountSearch('glad')
    expect(labels()).toEqual(['Movies', 'Action', '2000s', 'Gladiator'])
    expect(row('Movies').getAttribute('aria-expanded')).toBe('true')
    expect(expanded.value).toEqual([])
  })

  it('counts only the siblings that the search shows in `aria-posinset` and `aria-setsize`', async () => {
    const { props } = mountSearch('glad')
    expect(row('Movies').getAttribute('aria-posinset')).toBe('1')
    expect(row('Movies').getAttribute('aria-setsize')).toBe('1')
    expect(row('Action').getAttribute('aria-setsize')).toBe('1')
    props.searchQuery = 'm'
    await settle()
    // `passwords.txt` does not match, so `Music` is the second of two roots that the search leaves.
    expect(row('Music').getAttribute('aria-posinset')).toBe('2')
    expect(row('Music').getAttribute('aria-setsize')).toBe('2')
    props.searchQuery = ''
    await settle()
    expect(row('Music').getAttribute('aria-posinset')).toBe('2')
    expect(row('Music').getAttribute('aria-setsize')).toBe('3')
  })

  it('trims the Search Query and matches the Label in any case', () => {
    mountSearch('  GLAD ')
    expect(labels()).toEqual(['Movies', 'Action', '2000s', 'Gladiator'])
  })

  it('shows every Node for a blank Search Query', () => {
    mountSearch('   ')
    expect(labels()).toEqual(['Movies', 'Music', 'passwords.txt'])
  })

  it('matches with `filterFn`, which gets the Item and the trimmed Search Query', () => {
    const filterFn = vi.fn((item: Entry, query: string) => item.id === query)
    mountSearch(' rock ', { props: { filterFn } })
    expect(labels()).toEqual(['Music', 'Rock'])
    expect(filterFn).toHaveBeenCalledWith(expect.objectContaining({ id: 'movies' }), 'rock')
  })

  it('shows every child of a Matching Node with no Matching Node below it, after it expands', async () => {
    mountSearch('action')
    expect(labels()).toEqual(['Movies', 'Action'])
    expect(row('Action').getAttribute('aria-expanded')).toBe('false')
    await focusRow('Action')
    await press('ArrowRight')
    expect(labels()).toEqual(['Movies', 'Action', '2000s', '2010s'])
    // A Node in that subtree starts collapsed.
    expect(row('2000s').getAttribute('aria-expanded')).toBe('false')
  })

  it('keeps an expansion during a search apart from `expanded`, and starts again for a new Search Query', async () => {
    const { props, expanded } = mountSearch('glad', { expanded: ['music'] })
    expect(labels()).toEqual(['Movies', 'Action', '2000s', 'Gladiator'])
    await focusRow('Action')
    await press('ArrowLeft')
    expect(labels()).toEqual(['Movies', 'Action'])
    expect(expanded.value).toEqual(['music'])

    props.searchQuery = 'gladi'
    await settle()
    expect(labels()).toEqual(['Movies', 'Action', '2000s', 'Gladiator'])

    props.searchQuery = ''
    await settle()
    expect(labels()).toEqual(['Movies', 'Music', 'Rock', 'passwords.txt'])
  })

  it('discards the expansion during a search when the Search Query returns to an earlier one', async () => {
    const { props } = mountSearch('glad')
    await focusRow('Action')
    await press('ArrowLeft')
    expect(labels()).toEqual(['Movies', 'Action'])
    props.searchQuery = 'gladi'
    await settle()
    props.searchQuery = 'glad'
    await settle()
    expect(labels()).toEqual(['Movies', 'Action', '2000s', 'Gladiator'])
  })

  it('marks the rows that only lead to a Matching Node, and gives `matched` to the slots', () => {
    mountSearch('glad', {
      slots: { 'item-trailing': ({ matched }: { matched: boolean }) => (matched ? 'match' : '') },
    })
    expect(row('Movies').hasAttribute('data-context-node')).toBe(true)
    expect(row('Gladiator').hasAttribute('data-context-node')).toBe(false)
    expect(row('Gladiator').textContent).toContain('match')
    expect(row('Action').textContent).not.toContain('match')
  })

  it('does not mark the Nodes below a Matching Node with no Matching Node below it', async () => {
    mountSearch('action')
    await focusRow('Action')
    await press('ArrowRight')
    expect(row('2000s').hasAttribute('data-context-node')).toBe(false)
  })

  it('shows the `empty` slot and puts the Tree in the tab order when nothing matches', () => {
    mountSearch(' zzz ', { slots: { empty: ({ query }: { query: string }) => `No results for ${query}` } })
    const tree = document.querySelector<HTMLElement>('[role="tree"]')!
    expect(rows()).toEqual([])
    expect(tree.textContent).toContain('No results for zzz')
    expect(tree.getAttribute('tabindex')).toBe('0')
  })

  it('takes the root out of the tab order while a row is the tab stop', () => {
    mountSearch('glad', { slots: { empty: () => 'No results' } })
    const tree = document.querySelector<HTMLElement>('[role="tree"]')!
    expect(tree.hasAttribute('tabindex')).toBe(false)
    expect(tree.textContent).not.toContain('No results')
  })

  it('exposes the number of Matching Nodes', async () => {
    const { props } = mountSearch('2000s')
    const tree = exposed()
    expect(tree.matchCount).toBe(1)
    props.searchQuery = 'o'
    await settle()
    // Movies, Action, Comedy, Gladiator, Rock and passwords.txt.
    expect(tree.matchCount).toBe(6)
    props.searchQuery = ''
    await settle()
    expect(tree.matchCount).toBe(0)
  })

  it('moves to the first child that the search leaves on ArrowRight when the search hides the first child', async () => {
    mountSearch('comedy')
    expect(labels()).toEqual(['Movies', 'Comedy'])
    await focusRow('Movies')
    await press('ArrowRight')
    expect(focusedLabel()).toBe('Comedy')
  })

  it('starts no Move', () => {
    mountSearch('glad', { props: { draggable: true } })
    expect(rows().some(el => el.hasAttribute('draggable'))).toBe(false)
  })

  it('moves focus to the first Visible Node when a search hides the Focused Node and its ancestors', async () => {
    const { props } = mountSearch('')
    await focusRow('passwords.txt')
    props.searchQuery = 'glad'
    await settle()
    expect(focusedLabel()).toBe('Movies')
  })

  it('moves focus to the root when a search hides every Node, and back to a row after', async () => {
    const { props } = mountSearch('')
    await focusRow('passwords.txt')
    props.searchQuery = 'zzz'
    await settle()
    expect(document.activeElement).toBe(document.querySelector('[role="tree"]'))
    props.searchQuery = 'glad'
    await settle()
    expect(focusedLabel()).toBe('Movies')
  })

  it('moves focus from the root to the tab stop when Tab reached the empty root and rows come back', async () => {
    const { props } = mountSearch('zzz', { model: { id: 'rock', label: 'Rock' } })
    document.querySelector<HTMLElement>('[role="tree"]')!.focus()
    props.searchQuery = 'r'
    await settle()
    expect(focusedLabel()).toBe('Rock')
  })

  it('makes the first Visible Node the tab stop when a search hides the Selected Node', () => {
    mountSearch('glad', { model: { id: 'rock', label: 'Rock' } })
    expect(row('Movies').getAttribute('tabindex')).toBe('0')
  })

  it('keeps a Selected Node that the search hides, and a Cascade reaches it', async () => {
    const { model } = mountSearch('music', { model: [], props: { multiple: true, checkboxes: true, cascade: true } })
    expect(labels()).toEqual(['Music'])
    await click(checkbox('Music'))
    expect(ids(model)).toEqual(['music', 'rock'])
  })
})
