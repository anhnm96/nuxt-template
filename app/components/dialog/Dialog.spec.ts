import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { mountGlobal } from '../../../tests/utils/mountGlobal'
import { addPopoverHost, removePopoverHosts } from '../../../tests/utils/popoverHost'
import Popover from '../base/popover/Popover.vue'
import Dialog from './Dialog.vue'
import DialogTrigger from './DialogTrigger.vue'

const options = { attachTo: document.body, global: mountGlobal() }

/** Mounts one open dialog for each entry of `dialogs`. The later one opens later. `content` is in each. */
async function mountDialogs(content: () => any, dialogs: Record<string, unknown>[] = [{}]) {
  const open = ref(dialogs.map(() => false))
  const wrapper = mount(defineComponent({
    render: () => dialogs.map((props, index) => h(Dialog, {
      'open': open.value[index],
      'onUpdate:open': (value: boolean) => {
        open.value[index] = value
      },
      ...props,
    }, { default: content })),
  }), options)
  onTestFinished(() => wrapper.unmount())
  for (const index of dialogs.keys()) {
    open.value[index] = true
    await nextTick()
  }
  return open
}

async function escapeOn(selector: string, init: KeyboardEventInit = {}) {
  document.querySelector(selector)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, ...init }))
  await flushPromises()
}

describe('Dialog — Escape', () => {
  it('closes a dialog that its trigger opened', async () => {
    const teleport = document.body.appendChild(document.createElement('div'))
    teleport.id = 'teleport'
    const wrapper = mount(Dialog, { ...options, slots: { trigger: () => h(DialogTrigger, { id: 'trigger' }), default: () => h('p', 'content') } })
    onTestFinished(() => {
      wrapper.unmount()
      teleport.remove()
    })
    document.getElementById('trigger')!.click()
    await flushPromises()
    expect(document.querySelector('[role="dialog"]')).not.toBeNull()
    await escapeOn('[role="dialog"]')
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  })

  it('closes the dialog that opened last, and then the one below it', async () => {
    const open = await mountDialogs(() => h('button'), [{}, {}])
    await escapeOn('body')
    expect(open.value).toEqual([true, false])
    await escapeOn('body')
    expect(open.value).toEqual([false, false])
  })

  it('leaves the key to an element that stops it', async () => {
    const open = await mountDialogs(() => h('input', { onKeydown: (event: Event) => event.stopPropagation() }))
    await escapeOn('input')
    expect(open.value).toEqual([true])
  })

  // `TimePicker` and `DatePicker` keep the focus in a field that has no `aria-expanded`.
  it('closes an open Popover first, from a field outside the popup', async () => {
    addPopoverHost()
    onTestFinished(removePopoverHosts)
    const popup = ref(true)
    const open = await mountDialogs(() => h(Popover, {
      'open': popup.value,
      'onUpdate:open': (value: boolean) => {
        popup.value = value
      },
    }, { default: () => h('input'), popover: () => 'popup' }))
    await escapeOn('input')
    expect(popup.value).toBe(false)
    expect(open.value).toEqual([true])
    await escapeOn('input')
    expect(open.value).toEqual([false])
  })

  it('closes from an expanded control that is not a popup', async () => {
    const open = await mountDialogs(() => h('button', { 'aria-expanded': 'true' }))
    await escapeOn('button')
    expect(open.value).toEqual([false])
  })

  it('closes from an editor that cancels every key', async () => {
    const open = await mountDialogs(() => h('input', { onKeydown: (event: Event) => event.preventDefault() }))
    await escapeOn('input')
    expect(open.value).toEqual([false])
  })

  it('ignores the Escape that ends an IME composition', async () => {
    const open = await mountDialogs(() => h('input'))
    await escapeOn('input', { isComposing: true })
    expect(open.value).toEqual([true])
  })

  it('stays open with `closeOnEscape: false`, and closes no dialog below it', async () => {
    const open = await mountDialogs(() => h('button'), [{}, { closeOnEscape: false }])
    await escapeOn('body')
    expect(open.value).toEqual([true, true])
  })
})

describe('Dialog — scroll lock', () => {
  const overflow = () => document.documentElement.style.overflow

  it('unlocks the page after the last dialog closes', async () => {
    const open = await mountDialogs(() => h('p'), [{}, {}])
    expect(overflow()).toBe('hidden')
    open.value[1] = false
    await nextTick()
    expect(overflow()).toBe('hidden')
    open.value[0] = false
    await nextTick()
    expect(overflow()).toBe('')
  })

  it('unlocks the page when an open dialog unmounts', () => {
    const wrapper = mount(Dialog, { ...options, props: { open: true } })
    expect(overflow()).toBe('hidden')
    wrapper.unmount()
    expect(overflow()).toBe('')
  })
})
