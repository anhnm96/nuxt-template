import { enableAutoUnmount, mount } from '@vue/test-utils'
import { h, reactive } from 'vue'
import Tooltip from './Tooltip.client.vue'
import { TAP_SLOP_PX } from './useTouchPress'

const DELAY = 250

/**
 * An Anchor button holding a Tooltip, the way consumers write it. The slot
 * renders a Delete button that calls `hide`, like an Interactive Tooltip's
 * actions will. `props` stays reactive, so a test can change them.
 *
 * The Anchor also holds a `.handle` that stops both pointerdown and click, like
 * the schedule's resize handles do.
 */
async function mountAnchor(initialProps: Record<string, any> = {}, { id = 'anchor', transition = false } = {}) {
  const props = reactive(initialProps)
  const onAnchorClick = vi.fn()
  const onDelete = vi.fn()
  const wrapper = mount({
    render: () => h('button', { id, onClick: onAnchorClick }, [
      'Event',
      h('span', { class: 'handle', onPointerdown: (e: Event) => e.stopPropagation(), onClick: (e: Event) => e.stopPropagation() }),
      h(Tooltip, props, {
        default: ({ hide }: { hide: () => void }) => [
          h('span', 'Details'),
          h('button', { class: 'delete', onClick: () => {
            onDelete()
            hide()
          } }, 'Delete'),
        ],
      }),
    ]),
  }, { attachTo: document.body, global: { stubs: { transition: !transition } } })
  const anchor = document.getElementById(id)!
  // the Anchor's listeners attach once it has been found, after mount
  await nextTick()
  return { wrapper, props, anchor, onAnchorClick, onDelete }
}

/** The tooltip surface, found wherever it teleported to. */
function surfaces() {
  return [...document.querySelectorAll<HTMLElement>('.tooltip')]
}
function surface() {
  return surfaces()[0]
}

function pointer(type: string, el: EventTarget, init: PointerEventInit = {}) {
  el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, ...init }))
}

/** A finger press on `el`, optionally travelling before it lifts. */
function touch(el: HTMLElement, { travel = 0, hold = 0 } = {}) {
  const at = { clientX: 10, clientY: 10, pointerType: 'touch' }
  pointer('pointerdown', el, at)
  if (hold) vi.advanceTimersByTime(hold)
  if (travel) pointer('pointermove', el, { ...at, clientX: 10 + travel })
  pointer('pointerup', el, { ...at, clientX: 10 + travel })
  // browsers follow a touch with a synthetic click on the element under it
  el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
}

async function settle() {
  vi.runOnlyPendingTimers()
  await nextTick()
}

// an open tooltip left mounted would keep its document listeners — and its
// Escape handler stops the event from reaching the next test's
enableAutoUnmount(afterEach)

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})

describe('tooltip — keyboard', () => {
  async function enterSurface(anchor: HTMLElement) {
    anchor.focus()
    const event = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })
    anchor.dispatchEvent(event)
    await nextTick()
    return event
  }

  it('enters an interactive surface before the focus delay and returns on Escape', async () => {
    const { anchor, onAnchorClick } = await mountAnchor({ interactive: true })
    anchor.setAttribute('aria-describedby', 'keyboard-hint')

    expect((await enterSurface(anchor)).defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(surface())
    expect(onAnchorClick).not.toHaveBeenCalled()

    const action = surface()!.querySelector<HTMLElement>('.delete')!
    action.focus()
    pointer('pointerleave', surface()!, { pointerType: 'mouse' })
    await settle()
    expect(document.activeElement).toBe(action)

    action.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    await settle()
    expect(document.activeElement).toBe(anchor)
    expect(surface()).toBeUndefined()
    expect(anchor.getAttribute('aria-describedby')).toBe('keyboard-hint')
  })

  it('returns focus on Escape even when a child already prevented it', async () => {
    const { anchor } = await mountAnchor({ interactive: true })
    await enterSurface(anchor)
    const action = surface()!.querySelector<HTMLElement>('.delete')!
    action.focus()
    action.addEventListener('keydown', event => event.preventDefault())

    action.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    await settle()
    expect(document.activeElement).toBe(anchor)
    expect(surface()).toBeUndefined()
  })

  it('returns focus when a focused action dismisses the surface', async () => {
    const { anchor, onDelete } = await mountAnchor({ interactive: true })
    await enterSurface(anchor)
    const action = surface()!.querySelector<HTMLElement>('.delete')!
    action.focus()
    action.click()
    await settle()

    expect(onDelete).toHaveBeenCalledOnce()
    expect(document.activeElement).toBe(anchor)
    expect(surface()).toBeUndefined()
  })

  it('resumes native forward Tab from the anchor after the last action', async () => {
    const { anchor } = await mountAnchor({ interactive: true })
    await enterSurface(anchor)
    const preview = surface()!
    const action = preview.querySelector<HTMLElement>('.delete')!
    const hidden = preview.appendChild(document.createElement('button'))
    hidden.hidden = true
    const disabled = preview.appendChild(document.createElement('button'))
    disabled.disabled = true

    action.focus()
    const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    action.dispatchEvent(event)

    expect(event.defaultPrevented).toBe(false)
    expect(document.activeElement).toBe(anchor)
    expect(preview.inert).toBe(true)
    await settle()
    expect(surface()).toBeUndefined()
  })

  it('leaves Tab between actions to the browser and returns on Shift+Tab from the first', async () => {
    const { anchor } = await mountAnchor({ interactive: true })
    await enterSurface(anchor)
    const preview = surface()!
    preview.prepend(document.createElement('button'))
    const firstAction = preview.querySelector('button')!
    firstAction.focus()

    const forward = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    firstAction.dispatchEvent(forward)
    expect(forward.defaultPrevented).toBe(false)
    expect(document.activeElement).toBe(firstAction)
    expect(preview.inert).toBe(false)

    const backward = new KeyboardEvent('keydown', {
      key: 'Tab',
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    })
    firstAction.dispatchEvent(backward)
    expect(backward.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(anchor)
    await settle()
    expect(surface()).toBeUndefined()
  })

  it.each([false, true])('uses the selected radio as a group boundary (backwards: %s)', async (shiftKey) => {
    const { anchor } = await mountAnchor({ interactive: true })
    await enterSurface(anchor)
    const preview = surface()!
    preview.innerHTML = shiftKey
      ? '<input type="radio" name="preview"><input type="radio" name="preview" checked><button>Next action</button>'
      : '<button>Previous action</button><input type="radio" name="preview" checked><input type="radio" name="preview">'
    const checked = preview.querySelector<HTMLInputElement>('input:checked')!
    checked.focus()
    checked.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true }))

    expect(document.activeElement).toBe(anchor)
    expect(preview.inert).toBe(true)
    await settle()
    expect(surface()).toBeUndefined()
  })

  it.each(['Escape', 'slot hide'])('excludes the surface from tab order during a delayed %s dismissal', async (dismissal) => {
    const { anchor } = await mountAnchor({ interactive: true, hideDelay: 500 })
    await enterSurface(anchor)
    const preview = surface()!
    const action = preview.querySelector<HTMLButtonElement>('.delete')!
    action.focus()

    if (dismissal === 'Escape')
      action.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    else
      action.click()

    expect(document.activeElement).toBe(anchor)
    expect(preview.inert).toBe(true)
    vi.advanceTimersByTime(499)
    await nextTick()
    expect(surface()).toBe(preview)
    vi.advanceTimersByTime(1)
    await nextTick()
    expect(surface()).toBeUndefined()
  })

  it('dismisses when focus leaves without taking focus back', async () => {
    const { anchor } = await mountAnchor({ interactive: true })
    await enterSurface(anchor)
    const outside = document.body.appendChild(document.createElement('button'))
    outside.focus()
    await settle()

    expect(document.activeElement).toBe(outside)
    expect(surface()).toBeUndefined()
  })

  it.each([{}, { interactive: true, disabled: true }])('leaves ArrowDown alone without an enabled interactive surface', async (props) => {
    const { anchor } = await mountAnchor(props)
    expect((await enterSurface(anchor)).defaultPrevented).toBe(false)
    expect(document.activeElement).toBe(anchor)
    expect(surface()).toBeUndefined()
  })

  it('listens for ArrowDown only while interactive', async () => {
    const { anchor, props } = await mountAnchor({})
    props.interactive = true
    await nextTick()
    await nextTick()
    expect((await enterSurface(anchor)).defaultPrevented).toBe(true)

    props.interactive = false
    await settle()
    const event = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })
    anchor.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
  })

  it('hides when focus leaves the page, which reports no related target', async () => {
    const { anchor } = await mountAnchor({ interactive: true })
    await enterSurface(anchor)

    surface()!.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }))
    await settle()
    expect(surface()).toBeUndefined()
  })

  it('does not describe the Anchor while the surface holds focus', async () => {
    const { anchor } = await mountAnchor({ interactive: true })
    await enterSurface(anchor)

    expect(surface()!.hasAttribute('role')).toBe(false)
    expect(anchor.hasAttribute('aria-describedby')).toBe(false)
  })

  it('moves focus into a surface that hover already opened', async () => {
    const { anchor } = await mountAnchor({ interactive: true })
    pointer('pointerenter', anchor, { pointerType: 'mouse' })
    await settle()
    const preview = surface()

    await enterSurface(anchor)
    expect(surface()).toBe(preview)
    expect(document.activeElement).toBe(preview)
  })

  it.each(['Enter', ' '])('leaves %j to the Anchor', async (key) => {
    const { anchor } = await mountAnchor({ interactive: true })
    anchor.focus()
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
    anchor.dispatchEvent(event)
    await settle()

    expect(event.defaultPrevented).toBe(false)
    expect(document.activeElement).toBe(anchor)
  })

  it.each(['altKey', 'ctrlKey', 'metaKey', 'shiftKey'])('leaves ArrowDown with %s to the browser', async (modifier) => {
    const { anchor } = await mountAnchor({ interactive: true })
    anchor.focus()
    const event = new KeyboardEvent('keydown', { key: 'ArrowDown', [modifier]: true, bubbles: true, cancelable: true })
    anchor.dispatchEvent(event)
    await settle()

    expect(event.defaultPrevented).toBe(false)
    expect(document.activeElement).toBe(anchor)
  })

  it('ignores ArrowDown that starts on a child of the Anchor', async () => {
    const { anchor } = await mountAnchor({ interactive: true })
    anchor.focus()
    const event = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })
    anchor.querySelector('.handle')!.dispatchEvent(event)
    await settle()

    expect(event.defaultPrevented).toBe(false)
    expect(document.activeElement).toBe(anchor)
  })

  describe('with focus on the surface itself', () => {
    it('leaves forward Tab to the browser, which enters the content', async () => {
      const { anchor } = await mountAnchor({ interactive: true })
      await enterSurface(anchor)
      const preview = surface()!

      const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
      preview.dispatchEvent(event)
      await settle()

      expect(event.defaultPrevented).toBe(false)
      expect(document.activeElement).toBe(preview)
      expect(preview.inert).toBe(false)
      expect(surface()).toBe(preview)
    })

    it('returns to the Anchor on Shift+Tab', async () => {
      const { anchor } = await mountAnchor({ interactive: true })
      await enterSurface(anchor)

      const event = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true })
      surface()!.dispatchEvent(event)
      await settle()

      expect(event.defaultPrevented).toBe(true)
      expect(document.activeElement).toBe(anchor)
      expect(surface()).toBeUndefined()
    })

    it('returns to the Anchor on forward Tab when the content has no tab stop', async () => {
      const { anchor } = await mountAnchor({ interactive: true })
      await enterSurface(anchor)
      const preview = surface()!
      preview.innerHTML = '<span>Details</span>'

      const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
      preview.dispatchEvent(event)
      await settle()

      expect(event.defaultPrevented).toBe(false)
      expect(document.activeElement).toBe(anchor)
      expect(surface()).toBeUndefined()
    })
  })
})

describe('tooltip — reference', () => {
  it('positions against the reference, not the Anchor, and bridges only the offset', async () => {
    const box = DOMRect.fromRect({ x: 400, y: 100, width: 50, height: 20 })
    const reference = { contextElement: document.body, getBoundingClientRect: () => box }
    const { anchor } = await mountAnchor({ reference, placement: 'left', offset: 8 })
    pointer('pointerenter', anchor, { pointerType: 'mouse' })
    await settle()
    // Floating UI computes the position in promises, after the tooltip renders.
    await vi.advanceTimersByTimeAsync(50)

    const container = surface()!.closest<HTMLElement>('.tooltip-container')!
    // The test DOM has no layout, so read the position that Floating UI wrote. The
    // tooltip has no size there, so its left edge is the reference's left edge minus the offset.
    expect(container.style.transform).toContain(`translate(${box.left - 8}px`)
    expect(container.style.getPropertyValue('--hit-area-r')).toBe('-8px')
  })

  it('passes the Anchor to a reference function', async () => {
    const box = DOMRect.fromRect({ x: 400, y: 100, width: 50, height: 20 })
    const reference = vi.fn((anchor: HTMLElement) => ({ contextElement: anchor, getBoundingClientRect: () => box }))
    const { anchor } = await mountAnchor({ reference, placement: 'left', offset: 8 })
    expect(reference).toHaveBeenCalledWith(anchor)
    pointer('pointerenter', anchor, { pointerType: 'mouse' })
    await settle()
    await vi.advanceTimersByTimeAsync(50)

    const container = surface()!.closest<HTMLElement>('.tooltip-container')!
    expect(container.style.transform).toContain(`translate(${box.left - 8}px`)
  })
})

describe('tooltip — mouse', () => {
  it.each(['Escape', 'click', 'disabled'])('preserves a pending standalone hide deadline on %s', async (dismissal) => {
    const { anchor, props } = await mountAnchor({ hideDelay: 500 })
    pointer('pointerenter', anchor, { pointerType: 'mouse' })
    vi.advanceTimersByTime(DELAY)
    await nextTick()
    pointer('pointerleave', anchor, { pointerType: 'mouse', relatedTarget: document.body })
    vi.advanceTimersByTime(350)
    if (dismissal === 'Escape') document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    else if (dismissal === 'click') anchor.click()
    else props.disabled = true
    await nextTick()
    vi.advanceTimersByTime(149)
    await nextTick()
    expect(surface()).toBeDefined()
    vi.advanceTimersByTime(1)
    await nextTick()
    expect(surface()).toBeUndefined()
  })

  it('opens after the delay on hover and closes when the pointer leaves', async () => {
    const { anchor } = await mountAnchor()

    pointer('pointerenter', anchor, { pointerType: 'mouse' })
    await nextTick()
    expect(surface()).toBeUndefined()

    vi.advanceTimersByTime(DELAY - 1)
    await nextTick()
    expect(surface()).toBeUndefined()

    vi.advanceTimersByTime(1)
    await nextTick()
    expect(surface()).toBeDefined()

    pointer('pointerleave', anchor, { pointerType: 'mouse', relatedTarget: document.body })
    await settle()
    expect(surface()).toBeUndefined()
  })

  it('stays open while the pointer moves from the Anchor into the tooltip', async () => {
    const { anchor } = await mountAnchor({ interactive: true })
    pointer('pointerenter', anchor, { pointerType: 'mouse' })
    await settle()

    pointer('pointerleave', anchor, { pointerType: 'mouse', relatedTarget: surface() })
    await settle()
    expect(surface()).toBeDefined()
  })

  it('hides when the pointer leaves after a click focused the surface', async () => {
    const { anchor } = await mountAnchor({ interactive: true })
    pointer('pointerenter', anchor, { pointerType: 'mouse' })
    await settle()

    // a click on the Surface's text focuses the Surface; only keyboard entry keeps it shown
    surface()!.focus()
    pointer('pointerleave', surface()!, { pointerType: 'mouse', relatedTarget: document.body })
    await settle()
    expect(surface()).toBeUndefined()
  })

  it('returns focus to the Anchor when an action hides a surface a click focused', async () => {
    const { anchor } = await mountAnchor({ interactive: true })
    pointer('pointerenter', anchor, { pointerType: 'mouse' })
    await settle()

    surface()!.focus()
    surface()!.querySelector<HTMLElement>('.delete')!.click()
    await settle()
    expect(document.activeElement).toBe(anchor)
    expect(surface()).toBeUndefined()
  })

  it('hides a plain tooltip from its slot', async () => {
    const { anchor, onDelete } = await mountAnchor()
    pointer('pointerenter', anchor, { pointerType: 'mouse' })
    await settle()

    surface()!.querySelector<HTMLElement>('.delete')!.click()
    await settle()
    expect(onDelete).toHaveBeenCalledOnce()
    expect(surface()).toBeUndefined()
  })

  it('describes its Anchor', async () => {
    const { anchor } = await mountAnchor()
    pointer('pointerenter', anchor, { pointerType: 'mouse' })
    await settle()

    expect(surface()!.getAttribute('role')).toBe('tooltip')
    expect(anchor.getAttribute('aria-describedby')).toBe(surface()!.id)
  })

  it('lets a mouse click activate the Anchor, even when interactive', async () => {
    const { anchor, onAnchorClick } = await mountAnchor({ interactive: true })
    pointer('pointerenter', anchor, { pointerType: 'mouse' })
    await settle()

    anchor.click()
    await settle()
    expect(onAnchorClick).toHaveBeenCalledOnce()
    expect(surface()).toBeUndefined()
  })
})

describe('tooltip — touch', () => {
  it('shows nothing on a quick tap, and the Anchor still activates', async () => {
    const { anchor, onAnchorClick } = await mountAnchor()
    touch(anchor)
    await settle()

    expect(surface()).toBeUndefined()
    expect(onAnchorClick).toHaveBeenCalledOnce()
  })

  it('peeks while pressed and hides on release', async () => {
    const { anchor } = await mountAnchor()
    pointer('pointerdown', anchor, { pointerType: 'touch' })
    vi.advanceTimersByTime(DELAY)
    await nextTick()
    expect(surface()).toBeDefined()

    pointer('pointerup', anchor, { pointerType: 'touch' })
    await settle()
    expect(surface()).toBeUndefined()
  })

  it('ignores hover and focus events a touch produces', async () => {
    const { anchor } = await mountAnchor()
    pointer('pointerenter', anchor, { pointerType: 'touch' })
    await settle()
    expect(surface()).toBeUndefined()
  })
})

describe('interactive tooltip — touch', () => {
  it('opens immediately on a Tap instead of activating the Anchor', async () => {
    const { anchor, onAnchorClick } = await mountAnchor({ interactive: true })
    touch(anchor)
    await nextTick()

    expect(surface()).toBeDefined()
    expect(onAnchorClick).not.toHaveBeenCalled()
  })

  it('is a preview, not a description of the Anchor', async () => {
    const { anchor } = await mountAnchor({ interactive: true })
    touch(anchor)
    await nextTick()

    expect(surface()!.hasAttribute('role')).toBe(false)
    expect(anchor.hasAttribute('aria-describedby')).toBe(false)
  })

  it('opens nothing on a drag, and does not swallow what follows it', async () => {
    const { anchor, onAnchorClick } = await mountAnchor({ interactive: true })
    touch(anchor, { travel: TAP_SLOP_PX + 1 })
    await settle()

    expect(surface()).toBeUndefined()
    expect(onAnchorClick).toHaveBeenCalledOnce()
  })

  it('counts a long, still press as a Tap', async () => {
    const { anchor } = await mountAnchor({ interactive: true })
    touch(anchor, { hold: 1000 })
    await nextTick()
    expect(surface()).toBeDefined()
  })

  it('closes on a second Tap on the Anchor', async () => {
    const { anchor, onAnchorClick } = await mountAnchor({ interactive: true })
    touch(anchor)
    await settle()
    touch(anchor)
    await settle()

    expect(surface()).toBeUndefined()
    expect(onAnchorClick).not.toHaveBeenCalled()
  })

  it('closes on a tap outside, and lets that tap through', async () => {
    const { anchor } = await mountAnchor({ interactive: true })
    const outside = document.createElement('button')
    const onOutsideClick = vi.fn()
    outside.addEventListener('click', onOutsideClick)
    document.body.appendChild(outside)

    touch(anchor)
    await settle()
    touch(outside)
    await settle()

    expect(surface()).toBeUndefined()
    expect(onOutsideClick).toHaveBeenCalledOnce()
  })

  it('swaps to another Anchor\'s tooltip in a single Tap', async () => {
    const a = await mountAnchor({ interactive: true }, { id: 'a' })
    const b = await mountAnchor({ interactive: true }, { id: 'b' })

    touch(a.anchor)
    await settle()
    touch(b.anchor)
    await settle()

    expect(surfaces()).toHaveLength(1)
    expect(b.onAnchorClick).not.toHaveBeenCalled()
    // the one left open is B's: its Delete button reports to B
    surface()!.querySelector<HTMLElement>('.delete')!.click()
    expect(b.onDelete).toHaveBeenCalledOnce()
    expect(a.onDelete).not.toHaveBeenCalled()
  })

  it('stays open while its own content is tapped, until the content hides it', async () => {
    const { anchor, onDelete } = await mountAnchor({ interactive: true })
    touch(anchor)
    await settle()

    const del = surface()!.querySelector<HTMLElement>('.delete')!
    pointer('pointerdown', del, { pointerType: 'touch' })
    anchor.dispatchEvent(new FocusEvent('blur', { relatedTarget: null }))
    pointer('pointerup', del, { pointerType: 'touch' })
    await settle()
    expect(surface()).toBeDefined()

    del.click()
    await settle()
    expect(onDelete).toHaveBeenCalledOnce()
    expect(surface()).toBeUndefined()
  })

  it('closes when its Anchor is dragged', async () => {
    const { anchor } = await mountAnchor({ interactive: true })
    touch(anchor)
    await settle()
    touch(anchor, { travel: TAP_SLOP_PX + 1 })
    await settle()

    expect(surface()).toBeUndefined()
  })

  it('closes on Escape', async () => {
    const { anchor } = await mountAnchor({ interactive: true })
    touch(anchor)
    await settle()

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await settle()
    expect(surface()).toBeUndefined()
  })

  it('does not open while disabled', async () => {
    const { anchor, onAnchorClick } = await mountAnchor({ interactive: true, disabled: true })
    touch(anchor)
    await settle()

    expect(surface()).toBeUndefined()
    // nothing opened, so nothing replaced the Anchor's own tap
    expect(onAnchorClick).toHaveBeenCalledOnce()
  })
})

describe('tooltip — v-model', () => {
  it('opens and closes alongside the Anchor\'s own listeners', async () => {
    const { props, anchor } = await mountAnchor({ 'modelValue': false, 'onUpdate:modelValue': (v: boolean) => {
      props.modelValue = v
    } })

    props.modelValue = true
    await nextTick()
    expect(surface()).toBeDefined()

    pointer('pointerleave', anchor, { pointerType: 'mouse', relatedTarget: document.body })
    await settle()
    expect(surface()).toBeUndefined()
  })

  it('shows on mount when the model starts as true', async () => {
    const { anchor } = await mountAnchor({ modelValue: true })
    expect(surface()).toBeDefined()
    expect(anchor.getAttribute('aria-describedby')).toBe(surface()!.id)
  })

  it('shows at once when the model rises during a hover delay', async () => {
    const { props, anchor } = await mountAnchor({ delay: 1000 })
    pointer('pointerenter', anchor, { pointerType: 'mouse' })
    vi.advanceTimersByTime(100)

    props.modelValue = true
    await nextTick()
    expect(surface()).toBeDefined()
  })

  // The component writes `false` to the model when the leave ends. That write is not a
  // request to close.
  it('keeps a show that starts during the leave transition', async () => {
    const { anchor } = await mountAnchor({}, { transition: true })
    pointer('pointerenter', anchor, { pointerType: 'mouse' })
    vi.advanceTimersByTime(DELAY)
    await nextTick()
    pointer('pointerleave', anchor, { pointerType: 'mouse', relatedTarget: document.body })
    vi.advanceTimersByTime(0)
    await nextTick()

    // Focus is never a Sweep, so it starts the full delay while the leave still runs.
    anchor.dispatchEvent(new FocusEvent('focus'))
    vi.advanceTimersByTime(100)
    await nextTick()
    expect(document.querySelector('.tooltip-container')).toBeNull()

    vi.advanceTimersByTime(DELAY)
    await nextTick()
    expect(surface()).toBeDefined()
  })
})

describe('tooltip — misuse', () => {
  it('warns that followCursor is ignored on an interactive tooltip', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await mountAnchor({ interactive: true, followCursor: true })
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('followCursor'))
  })
})

describe('tooltip — regressions', () => {
  it('closes on a click inside the Anchor, even on a child that stops the click', async () => {
    const { anchor } = await mountAnchor()
    pointer('pointerenter', anchor, { pointerType: 'mouse' })
    await settle()

    anchor.querySelector<HTMLElement>('.handle')!.click()
    await settle()
    expect(surface()).toBeUndefined()
  })

  it('cancels a focus-started show when a child that stops the click is tapped', async () => {
    // Android focuses a tapped button, and focus starts the show delay
    const { anchor } = await mountAnchor()
    anchor.dispatchEvent(new FocusEvent('focus'))
    anchor.querySelector<HTMLElement>('.handle')!.click()
    vi.advanceTimersByTime(DELAY)
    await nextTick()
    expect(surface()).toBeUndefined()
  })

  it('still lets outside-click detectors see the Tap, with its real target', async () => {
    // the app's v-click-outside listens for click on document.body
    const { anchor, onAnchorClick } = await mountAnchor({ interactive: true })
    const onBodyClick = vi.fn((event: MouseEvent) => event.target)
    document.body.addEventListener('click', onBodyClick)

    touch(anchor)
    await nextTick()
    document.body.removeEventListener('click', onBodyClick)

    expect(surface()).toBeDefined()
    expect(onAnchorClick).not.toHaveBeenCalled()
    expect(onBodyClick).toHaveBeenCalledOnce()
    expect(onBodyClick.mock.results[0]!.value).toBe(anchor)
  })

  it('does not flash a plain tooltip on a quick tap while a card is closing', async () => {
    const card = await mountAnchor({ interactive: true }, { id: 'card' })
    const plain = await mountAnchor({}, { id: 'plain' })
    touch(card.anchor)
    await settle()

    // the press closes the card, but the card is still counted as showing
    pointer('pointerdown', plain.anchor, { pointerType: 'touch' })
    await nextTick()
    expect(plain.anchor.hasAttribute('aria-describedby')).toBe(false)
    expect(surfaces().some(s => s.textContent?.includes('Details') && s.getAttribute('role') === 'tooltip')).toBe(false)
  })

  it('reopens on a Tap made while a hideDelay is still running', async () => {
    const { anchor } = await mountAnchor({ interactive: true, hideDelay: 2000 })
    touch(anchor)
    await nextTick()
    touch(anchor) // starts the 2s hide
    await nextTick()
    touch(anchor) // changes their mind
    vi.advanceTimersByTime(3000)
    await nextTick()
    expect(surface()).toBeDefined()
  })

  it('treats a Tap on a child that stops pointerdown as a Tap on the Anchor', async () => {
    const { anchor, onAnchorClick } = await mountAnchor({ interactive: true })
    touch(anchor.querySelector<HTMLElement>('.handle')!)
    await nextTick()

    expect(surface()).toBeDefined()
    expect(onAnchorClick).not.toHaveBeenCalled()
  })

  it('honours blur again after a press inside the card is cancelled', async () => {
    const { anchor } = await mountAnchor({ interactive: true })
    touch(anchor)
    await settle()

    // a touch-scroll inside the card ends in pointercancel, not pointerup
    const content = surface()!
    pointer('pointerdown', content, { pointerType: 'touch' })
    pointer('pointercancel', content, { pointerType: 'touch' })

    anchor.dispatchEvent(new FocusEvent('blur', { relatedTarget: document.body }))
    await settle()
    expect(surface()).toBeUndefined()
  })
})

/**
 * Sweeping: a Tooltip reached within 300ms of leaving another Anchor skips both its delay
 * and its animation.
 *
 * Only the delay is asserted. jsdom reports no transition duration, so Vue finishes an enter
 * on the frame it starts it and the transition classes are gone before a test can read them;
 * which of `tooltip` / `tooltip-instant` was used is checked in the browser instead.
 *
 * The window lives on the store, which outlives any one Tooltip, so each test below first
 * advances past whatever an earlier test left stamped.
 */
describe('tooltip — sweeping', () => {
  /**
   * Clear a window an earlier hover in this test left open.
   *
   * The store outlives any one Tooltip, so the mark survives between tests too. There it is
   * settled by the clock guard rather than by this: `beforeEach` reinstalls the fake timers
   * and puts `Date.now()` back behind the mark, which reads as no window at all.
   */
  function leaveTheWindow() {
    vi.advanceTimersByTime(1000)
  }

  /** Open `anchor` the slow way, and leave it again. Costs no wall-clock on the close. */
  async function openAndLeave(anchor: HTMLElement) {
    pointer('pointerenter', anchor, { pointerType: 'mouse' })
    vi.advanceTimersByTime(DELAY)
    await nextTick()
    expect(surfaces()).toHaveLength(1)

    // `hideDelay` is 0, so this settles the close without moving the clock
    pointer('pointerleave', anchor, { pointerType: 'mouse', relatedTarget: document.body })
    await settle()
    expect(surfaces()).toHaveLength(0)
  }

  it('skips the delay when sweeping to the next Anchor', async () => {
    const first = await mountAnchor({}, { id: 'first' })
    const second = await mountAnchor({}, { id: 'second' })
    leaveTheWindow()
    await openAndLeave(first.anchor)

    // no timer advanced between the two hovers
    pointer('pointerenter', second.anchor, { pointerType: 'mouse' })
    await nextTick()
    expect(surfaces()).toHaveLength(1)
  })

  it('waits again once the window has passed', async () => {
    const first = await mountAnchor({}, { id: 'first' })
    const second = await mountAnchor({}, { id: 'second' })
    leaveTheWindow()
    await openAndLeave(first.anchor)
    leaveTheWindow()

    pointer('pointerenter', second.anchor, { pointerType: 'mouse' })
    await nextTick()
    expect(surfaces()).toHaveLength(0)

    vi.advanceTimersByTime(DELAY)
    await nextTick()
    expect(surfaces()).toHaveLength(1)
  })

  /*
   * Why the window is keyed off leaving an Anchor rather than off a Tooltip being open.
   * Keyed off "something is open", one pinned Tooltip would make every Tooltip on the page
   * instant for as long as it stayed up.
   */
  it('is not started by a tooltip that is merely pinned open elsewhere', async () => {
    const pinned = await mountAnchor({}, { id: 'pinned' })
    const other = await mountAnchor({}, { id: 'other' })
    // set after mount: the model watcher fires on a change, not on an initial value
    pinned.props.modelValue = true
    await settle()
    leaveTheWindow()
    expect(surfaces()).toHaveLength(1)

    pointer('pointerenter', other.anchor, { pointerType: 'mouse' })
    await nextTick()
    // still owes its full delay, although another tooltip is open
    expect(surfaces()).toHaveLength(1)

    vi.advanceTimersByTime(DELAY)
    await nextTick()
    expect(surfaces()).toHaveLength(2)
  })

  it('does not sweep on a touch press', async () => {
    const first = await mountAnchor({}, { id: 'first' })
    const second = await mountAnchor({}, { id: 'second' })
    leaveTheWindow()
    await openAndLeave(first.anchor)

    // inside the window, but a press must still not peek
    pointer('pointerdown', second.anchor, { pointerType: 'touch', clientX: 10, clientY: 10 })
    await nextTick()
    expect(surfaces()).toHaveLength(0)
  })
})
