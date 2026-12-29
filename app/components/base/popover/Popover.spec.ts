/**
 * Click-outside, with the real directive. `Popover` passes its reference as the `anchor`, so a
 * click on the reference is inside: a text-field reference can take a click that places the
 * caret, and no host has to whitelist its own reference.
 */
import { flushPromises, mount } from '@vue/test-utils'
import { h } from 'vue'
import { realClickOutside } from '../../../../tests/utils/clickOutside'
import { keydown } from '../../../../tests/utils/keydown'
import { addPopoverHost } from '../../../../tests/utils/popoverHost'
import Popover from './Popover.vue'
import { POPOVER_HOST } from './usePopover'

// Removes the `.popovers` host and the outside button, so each test starts with an empty page.
afterEach(() => {
  document.body.innerHTML = ''
})

/** Mounts an open Popover and waits for click-outside, which attaches one frame later. */
async function mountOpen(props: Record<string, unknown> = {}) {
  addPopoverHost()
  const outside = document.createElement('button')
  document.body.appendChild(outside)

  const wrapper = mount(Popover, {
    props: { 'open': true, 'onUpdate:open': (value: boolean) => wrapper.setProps({ open: value }), ...props },
    slots: {
      default: '<div class="reference"><input></div>',
      popover: '<button class="inside" />',
    },
    attachTo: document.body,
    global: { directives: { clickOutside: realClickOutside() } },
  })
  await flushPromises()
  await new Promise(resolve => requestAnimationFrame(resolve))
  return { wrapper, outside }
}

describe('popover click-outside', () => {
  it('stays open on a click inside the reference', async () => {
    const { wrapper } = await mountOpen()
    await wrapper.get('.reference input').trigger('click')
    expect(wrapper.props('open')).toBe(true)
    wrapper.unmount()
  })

  it('dismisses on a click outside the reference and the surface', async () => {
    const { wrapper, outside } = await mountOpen()
    outside.click()
    await flushPromises()
    expect(wrapper.props('open')).toBe(false)
    wrapper.unmount()
  })

  it('stays open on a click outside when `dismissOnClickOutside` is off', async () => {
    const { wrapper, outside } = await mountOpen({ dismissOnClickOutside: false })
    outside.click()
    await flushPromises()
    expect(wrapper.props('open')).toBe(true)
    wrapper.unmount()
  })

  /** A Popover in the content of another one is teleported beside it, not inside it. */
  describe('with a Popover in its content', () => {
    async function mountNested() {
      addPopoverHost()
      const outside = document.createElement('button')
      document.body.appendChild(outside)
      const open = reactive({ outer: true, inner: true, innermost: true })
      const popover = (name: keyof typeof open, content: () => any) => {
        const setOpen = (value: boolean) => {
          open[name] = value
        }
        return h(Popover, { 'open': open[name], 'onUpdate:open': setOpen }, {
          default: () => h('button', { class: `${name}-reference` }),
          popover: () => [h('p', { class: `${name}-body` }), content()],
        })
      }
      const wrapper = mount({
        render: () => popover('outer', () => popover('inner', () => popover('innermost', () => null))),
      }, { attachTo: document.body, global: { directives: { clickOutside: realClickOutside() } } })
      await flushPromises()
      await new Promise(resolve => requestAnimationFrame(resolve))
      const click = async (el: HTMLElement) => {
        el.click()
        await flushPromises()
        return { ...open }
      }
      return { wrapper, open, outside, click, body: (name: string) => document.querySelector<HTMLElement>(`.${name}-body`)! }
    }

    it('stays open on a click in a Popover below it, at any depth', async () => {
      const { wrapper, click, body } = await mountNested()
      expect(await click(body('innermost'))).toEqual({ outer: true, inner: true, innermost: true })
      wrapper.unmount()
    })

    it('dismisses only the Popovers below the one that gets the click', async () => {
      const { wrapper, click, body } = await mountNested()
      expect(await click(body('inner'))).toEqual({ outer: true, inner: true, innermost: false })
      expect(await click(body('outer'))).toEqual({ outer: true, inner: false, innermost: false })
      wrapper.unmount()
    })

    it('dismisses all of them on a click outside', async () => {
      const { wrapper, click, outside } = await mountNested()
      expect(await click(outside)).toEqual({ outer: false, inner: false, innermost: false })
      wrapper.unmount()
    })

    it('stays open on a click that closes the Popover below it', async () => {
      const { wrapper, open, click, body } = await mountNested()
      body('innermost').addEventListener('click', () => {
        open.innermost = false
      })
      expect(await click(body('innermost'))).toEqual({ outer: true, inner: true, innermost: false })
      wrapper.unmount()
    })
  })
})

/**
 * The browser turns `Enter` into a click of a button or a submit of the form, and a cancelled key does neither.
 * `menu-held-key.spec.ts` and `calendar-examples.spec.ts` in `tests/playwright/e2e` show it.
 */
describe('popover — a held key on the reference', () => {
  /** Whether the Popover cancels the first event of the key, and then a repeat. */
  function cancelled(element: Element, key: string) {
    return [false, true].map(repeat => keydown(element, { key, repeat }).defaultPrevented)
  }

  it.each([
    ['Enter', 'button', true],
    ['Enter', 'a', true],
    ['Enter', 'input', true],
    ['Enter', 'textarea', false],
    [' ', 'button', true],
    [' ', 'input', false],
    ['ArrowDown', 'button', false],
  ])('cancels a repeat of "%s" on a %s: %s', (key, tag, isCancelled) => {
    const wrapper = mount(Popover, { slots: { default: `<${tag} />` } })
    expect(cancelled(wrapper.get(tag).element, key)).toEqual([false, isCancelled])
  })

  it('repeats in the content, which has its own keys', async () => {
    const { wrapper } = await mountOpen()
    expect(cancelled(document.querySelector(`${POPOVER_HOST} .inside`)!, 'Enter')).toEqual([false, false])
    wrapper.unmount()
  })
})

/**
 * Focus returns on close only when focus was inside the Popover or its anchor at that moment.
 * Focus that the user put on `<body>` or on another control stays there.
 */
describe('popover focus restore', () => {
  /** Mounts a closed Popover, focuses its reference input and opens it, as a user would. */
  async function openFromReference(content = '<button class="inside">Inside</button>') {
    addPopoverHost()
    const outside = document.createElement('button')
    document.body.appendChild(outside)
    const wrapper = mount(Popover, {
      props: { 'open': false, 'onUpdate:open': (value: boolean) => wrapper.setProps({ open: value }) },
      slots: {
        default: '<div class="reference"><input><input><button class="clear" tabindex="-1" /></div>',
        popover: content,
      },
      attachTo: document.body,
      global: { directives: { clickOutside: realClickOutside() } },
    })
    const reference = wrapper.get('.reference input').element as HTMLInputElement
    reference.focus()
    await wrapper.setProps({ open: true })
    await flushPromises()
    await new Promise(resolve => requestAnimationFrame(resolve))
    return { wrapper, reference, outside }
  }

  /** The restore runs on a timer after close. */
  const afterRestore = () => new Promise(resolve => setTimeout(resolve, 10))

  it('returns focus to the reference on Escape from inside the Popover', async () => {
    const { wrapper, reference } = await openFromReference()
    const inside = document.querySelector<HTMLButtonElement>(`${POPOVER_HOST} .inside`)!
    inside.focus()
    inside.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await flushPromises()
    await afterRestore()
    expect(wrapper.props('open')).toBe(false)
    expect(document.activeElement).toBe(reference)
    wrapper.unmount()
  })

  it('returns focus to the last tab stop of the reference that had it', async () => {
    const { wrapper } = await openFromReference()
    const second = wrapper.findAll<HTMLInputElement>('.reference input')[1]!.element
    second.focus()
    // No tab stop, such as the clear button of a Select, which also goes away with its click.
    wrapper.get<HTMLElement>('.reference .clear').element.focus()
    document.querySelector<HTMLButtonElement>(`${POPOVER_HOST} .inside`)!.focus()
    await wrapper.setProps({ open: false })
    await flushPromises()
    await afterRestore()
    expect(document.activeElement).toBe(second)
    wrapper.unmount()
  })

  it('leaves focus on the page after a click on empty space', async () => {
    const { wrapper, reference } = await openFromReference()
    // The press on empty space takes focus off the reference before the click lands.
    reference.blur()
    document.body.click()
    await flushPromises()
    await afterRestore()
    expect(wrapper.props('open')).toBe(false)
    expect(document.activeElement).not.toBe(reference)
    wrapper.unmount()
  })

  /** A popup inside this Popover's content is teleported beside it, not inside it. */
  it('returns focus to the reference when it closes with focus in a nested Popover', async () => {
    const { wrapper, reference } = await openFromReference()
    const nested = document.createElement('button')
    document.querySelector(POPOVER_HOST)!.appendChild(nested)
    nested.focus()
    await wrapper.setProps({ open: false })
    nested.remove() // the nested Popover closes with it, and focus falls to `<body>`
    await flushPromises()
    await afterRestore()
    expect(document.activeElement).toBe(reference)
    wrapper.unmount()
  })

  it('returns focus also when the Popover mounts open', async () => {
    addPopoverHost()
    const before = document.createElement('button')
    document.body.appendChild(before)
    before.focus()
    const wrapper = mount(Popover, {
      props: { open: true },
      slots: { default: '<span />', popover: '<button class="inside" />' },
      attachTo: document.body,
      global: { directives: { clickOutside: {} } },
    })
    await flushPromises()
    document.querySelector<HTMLButtonElement>(`${POPOVER_HOST} .inside`)!.focus()
    await wrapper.setProps({ open: false })
    await flushPromises()
    await afterRestore()
    expect(document.activeElement).toBe(before)
    wrapper.unmount()
  })

  it('leaves focus on the control that focus moved to after close', async () => {
    const { wrapper, outside } = await openFromReference()
    document.querySelector<HTMLButtonElement>(`${POPOVER_HOST} .inside`)!.focus()
    await wrapper.setProps({ open: false })
    outside.focus() // `Tab` moves focus on before the restore timer runs
    await afterRestore()
    expect(document.activeElement).toBe(outside)
    wrapper.unmount()
  })

  /** Focus on the reference at close is already where a restore would put it. */
  it('does not restore when focus leaves the reference after close', async () => {
    const { wrapper, reference } = await openFromReference()
    await wrapper.setProps({ open: false })
    reference.blur() // `Tab` out of the last control on the page puts focus on `<body>`
    await flushPromises()
    await afterRestore()
    expect(document.activeElement).not.toBe(reference)
    wrapper.unmount()
  })

  /** The browser then moves the focus. `popover-tab.spec.ts` in `tests/playwright/e2e` shows where it goes. */
  describe('a Tab in the content', () => {
    const CONTENT = '<p class="text" tabindex="-1">Text</p><button class="first" /><button class="last" />'
    const shiftKey = true

    const inside = (name: string) => document.querySelector<HTMLElement>(`${POPOVER_HOST} .${name}`)!

    function tabFrom(name: string, init: KeyboardEventInit = {}) {
      inside(name).focus()
      return keydown(inside(name), { key: 'Tab', ...init })
    }

    it.each([
      ['Tab on the last control', 'last', {}],
      ['Shift+Tab on the first control', 'first', { shiftKey }],
      ['Shift+Tab before the first control', 'text', { shiftKey }],
    ])('closes on %s, and the browser moves on from the reference', async (_name, from, init) => {
      const { wrapper, reference } = await openFromReference(CONTENT)
      const event = tabFrom(from, init)
      expect(document.activeElement).toBe(reference)
      expect(event.defaultPrevented).toBe(false)
      await flushPromises()
      expect(wrapper.props('open')).toBe(false)
      wrapper.unmount()
    })

    it.each([
      ['Tab on the first control', 'first', {}],
      ['Shift+Tab on the last control', 'last', { shiftKey }],
      ['Tab before the first control', 'text', {}],
      ['Tab in an IME composition', 'last', { isComposing: true }],
    ])('leaves %s to the browser, which stays in the content', async (_name, from, init) => {
      const { wrapper } = await openFromReference(CONTENT)
      expect(tabFrom(from, init).defaultPrevented).toBe(false)
      expect(document.activeElement).toBe(inside(from))
      await flushPromises()
      expect(wrapper.props('open')).toBe(true)
      wrapper.unmount()
    })

    it('stays open when the content uses the key, as a focus trap does', async () => {
      const { wrapper } = await openFromReference(CONTENT)
      inside('last').addEventListener('keydown', event => event.preventDefault())
      tabFrom('last')
      expect(document.activeElement).toBe(inside('last'))
      await flushPromises()
      expect(wrapper.props('open')).toBe(true)
      wrapper.unmount()
    })

    it('reaches a focus trap around the reference', async () => {
      const { wrapper, reference } = await openFromReference(CONTENT)
      const seen: [string, boolean][] = []
      reference.parentElement!.addEventListener('keydown', (event) => {
        seen.push([event.key, event.shiftKey])
        event.preventDefault()
      })
      expect(tabFrom('first', { shiftKey }).defaultPrevented).toBe(true)
      expect(seen).toEqual([['Tab', true]])
      wrapper.unmount()
    })
  })

  it('leaves focus on another control that the user clicked', async () => {
    const { wrapper, outside } = await openFromReference()
    outside.focus()
    outside.click()
    await flushPromises()
    await afterRestore()
    expect(wrapper.props('open')).toBe(false)
    expect(document.activeElement).toBe(outside)
    wrapper.unmount()
  })
})

describe('popover positioning', () => {
  it('gives the surface the height that Floating UI measured', async () => {
    const { wrapper } = await mountOpen()
    const surface = document.querySelector<HTMLElement>(`${POPOVER_HOST} > div`)!
    expect(surface.style.getPropertyValue('--available-height')).toMatch(/^\d+px$/)
    wrapper.unmount()
  })

  it('is `position: fixed` before Floating UI places it', async () => {
    // See DESIGN.md, "The strategy is `fixed`".
    addPopoverHost()
    const wrapper = mount(Popover, {
      props: { open: true },
      slots: { default: '<button>Reference</button>', popover: '<p>Body</p>' },
      attachTo: document.body,
    })
    await nextTick()
    const positioned = document.querySelector<HTMLElement>(`${POPOVER_HOST} > div`)!
    expect(positioned.style.position).toBe('fixed')
    wrapper.unmount()
  })
})
