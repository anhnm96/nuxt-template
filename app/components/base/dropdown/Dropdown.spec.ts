import { mount } from '@vue/test-utils'
import { h } from 'vue'
import Menu from '~/components/base/menu/Menu.vue'
import MenuItem from '~/components/base/menu/MenuItem.vue'
import Popover from '~/components/base/popover/Popover.vue'
import { keydown } from '../../../../tests/utils/keydown'
import { addPopoverHost, removePopoverHosts } from '../../../../tests/utils/popoverHost'
import Dropdown from './Dropdown.vue'

/**
 * `dismissOnClickOutside` and `restoreFocus` are both `boolean` props that default to `true`,
 * which makes their `withDefaults` entries load-bearing. Vue casts an absent `type: Boolean`
 * prop to `false` unless the props object carries a `default` key — and when that regressed,
 * click-outside dismissal silently died for *every* consumer while every other test in the
 * repo stayed green.
 */

const clickOutside = {}

function mountDropdown(props: Record<string, any> = {}, slots: Record<string, any> = {}) {
  addPopoverHost()
  return mount(Dropdown, {
    props,
    attachTo: document.body,
    global: { directives: { clickOutside } },
    slots: { default: '<button type="button">open</button>', ...slots },
  })
}

afterEach(removePopoverHosts)

describe('dropdown — boolean prop defaults survive Vue Boolean casting', () => {
  it('defaults `dismissOnClickOutside` to true', () => {
    const wrapper = mountDropdown()
    expect(wrapper.props('dismissOnClickOutside')).toBe(true)
  })

  it('still honours an explicit false', () => {
    const wrapper = mountDropdown({ dismissOnClickOutside: false })
    expect(wrapper.props('dismissOnClickOutside')).toBe(false)
  })

  it('defaults `restoreFocus` to true', () => {
    const wrapper = mountDropdown()
    expect(wrapper.props('restoreFocus')).toBe(true)
  })
})

describe('dropdown — a held key on the trigger', () => {
  // The browser turns the key into a click, and a cancelled key sends none.
  const isCancelled = (trigger: Element, init: KeyboardEventInit) => keydown(trigger, init).defaultPrevented

  it.each(['Enter', ' '])('cancels each repeat of "%s", and not the first event', (key) => {
    const trigger = mountDropdown().get('button').element
    expect(isCancelled(trigger, { key })).toBe(false)
    expect(isCancelled(trigger, { key, repeat: true })).toBe(true)
  })

  it('leaves the key to a field, which types a space for each repeat', () => {
    const field = mountDropdown({}, { default: '<input>' }).get('input').element
    expect(isCancelled(field, { key: ' ', repeat: true })).toBe(false)
  })
})

describe('dropdown — click-outside dismissal', () => {
  /**
   * The directive is a Nuxt plugin that unit mounts never run, so read what reaches `Popover`
   * instead. `Popover.spec.ts` covers the dismissal itself, with the real directive.
   */
  function clickOutsideIsWired(wrapper: ReturnType<typeof mountDropdown>) {
    return wrapper.findComponent(Popover).props('dismissOnClickOutside')
  }

  it('is wired by default', () => {
    expect(clickOutsideIsWired(mountDropdown())).toBe(true)
  })

  it('can be switched off', () => {
    expect(clickOutsideIsWired(mountDropdown({ dismissOnClickOutside: false }))).toBe(false)
  })
})

describe('dropdown — the trigger', () => {
  it('opens and closes on a click', async () => {
    const wrapper = mountDropdown()
    const trigger = wrapper.get('button')
    expect(trigger.attributes('aria-expanded')).toBe('false')
    await trigger.trigger('click')
    expect(trigger.attributes('aria-expanded')).toBe('true')
    await trigger.trigger('click')
    expect(trigger.attributes('aria-expanded')).toBe('false')
  })

  it('moves the focus to the first control on ArrowDown in an open Popover', async () => {
    const wrapper = mountDropdown({ open: true }, { popover: '<button disabled /><button class="first" /><button />' })
    await nextTick()
    keydown(wrapper.get('button').element, { key: 'ArrowDown' })
    expect(document.activeElement?.className).toBe('first')
  })

  // Safari, and Firefox on macOS, do not focus a button on a click. A scripted click does not either.
  it('takes the focus on a click, so the keys reach it and `Tab` leaves from it', async () => {
    const trigger = mountDropdown().get('button')
    await trigger.trigger('click')
    expect(document.activeElement).toBe(trigger.element)
  })

  it('does not open on hover or focus', async () => {
    const wrapper = mountDropdown()
    const trigger = wrapper.get('button')
    await trigger.trigger('mouseenter')
    await trigger.trigger('focus')
    expect(trigger.attributes('aria-expanded')).toBe('false')
  })
})

/** The browser then moves the focus. `popover-tab.spec.ts` in `tests/playwright/e2e` shows where it goes. */
describe('dropdown — Tab in the content', () => {
  it('closes a Menu and leaves from the trigger', async () => {
    const wrapper = mountDropdown({}, {
      popover: () => h(Menu, { label: 'Actions' }, () => h(MenuItem, null, () => 'Add')),
    })
    const trigger = wrapper.get('button')
    trigger.element.focus()
    await trigger.trigger('click')
    await vi.waitFor(() => expect(document.activeElement?.getAttribute('role')).toBe('menuitem'))
    const event = keydown(document.activeElement!, { key: 'Tab' })
    expect(document.activeElement).toBe(trigger.element)
    expect(event.defaultPrevented).toBe(false)
    await nextTick()
    expect(trigger.attributes('aria-expanded')).toBe('false')
  })

  it('leaves each Dropdown around it, when nothing follows in it', async () => {
    const button = (id: string) => () => h('button', { id })
    const wrapper = mountDropdown({}, {
      popover: () => h(Dropdown, null, { default: button('inner'), popover: button('innermost') }),
    })
    const trigger = wrapper.get('button').element
    const open = async (element: HTMLElement) => {
      element.focus()
      element.click()
      await nextTick()
    }
    await open(trigger)
    const inner = document.getElementById('inner')!
    await open(inner)
    const innermost = document.getElementById('innermost')!
    innermost.focus()
    expect(keydown(innermost, { key: 'Tab' }).defaultPrevented).toBe(false)
    expect(document.activeElement).toBe(trigger)
    await nextTick()
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    expect(document.querySelector('[data-slot="dropdown-popover"]')).toBeNull()
  })
})

describe('dropdown — stable styling hooks', () => {
  /**
   * `Popover` names both hooks from one prop, and that prop must not be reachable as a plain
   * `data-slot` attribute: a consumer setting one on `<Dropdown>` is documented to reach the
   * wrapper only, and once bound the popover hook would be renamed with it.
   */
  it('keeps `dropdown-popover` when the consumer sets their own `data-slot`', async () => {
    const host = addPopoverHost()
    const wrapper = mount(Dropdown, {
      attrs: { 'data-slot': 'my-thing' },
      props: { open: true },
      attachTo: document.body,
      global: { directives: { clickOutside } },
      slots: { default: () => h('button', 'open'), popover: () => h('div', 'body') },
    })
    await nextTick()

    expect(wrapper.find('div').attributes('data-slot')).toBe('my-thing')
    expect(host.querySelector('[data-slot="dropdown-popover"]')).not.toBeNull()

    wrapper.unmount()
  })
})
