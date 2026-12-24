import type { VueWrapper } from '@vue/test-utils'
import type { SegmentLayout, SegmentValues } from './segmentModel'
import { mount } from '@vue/test-utils'
import SegmentInput from './SegmentInput.vue'

const LAYOUT: SegmentLayout = [
  { key: 'hour', label: 'hour', min: 0, max: 23, digits: 2 },
  { literal: ':' },
  { key: 'minute', label: 'minute', min: 0, max: 59, digits: 2, step: 15 },
  { literal: ' ' },
  { key: 'dayPeriod', label: 'AM/PM', min: 0, max: 1, options: ['AM', 'PM'], aliases: ['am', 'pm'] },
]

// `attach` mounts into document.body: focus() is a no-op on a detached element.
function mountInput(props: Record<string, unknown> = {}) {
  return mount(SegmentInput, {
    props: { 'layout': LAYOUT, 'modelValue': { hour: null, minute: null, dayPeriod: null }, 'onUpdate:modelValue': () => {}, ...props },
    attachTo: document.body,
  }) as VueWrapper
}

/** The wrapper keeps no state of its own, so each test feeds the last emitted value back. */
function track(wrapper: VueWrapper) {
  wrapper.setProps({ 'onUpdate:modelValue': (value: SegmentValues) => wrapper.setProps({ modelValue: value }) })
}

const segment = (wrapper: VueWrapper, key: string) => wrapper.get(`input[data-type="${key}"]`).element as HTMLInputElement
const lastValues = (wrapper: VueWrapper) => wrapper.emitted('update:modelValue')?.at(-1)?.[0] as SegmentValues | undefined

async function type(el: HTMLInputElement, text: string) {
  el.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: text, bubbles: true, cancelable: true }))
  await nextTick()
}
async function press(el: HTMLInputElement, key: string, init: KeyboardEventInit = {}) {
  el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }))
  await nextTick()
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('SegmentInput.vue', () => {
  describe('aria', () => {
    it('is a group of spinbuttons with hidden literals', () => {
      const wrapper = mountInput({ 'modelValue': { hour: 9, minute: null, dayPeriod: 1 }, 'aria-label': 'Start' })
      expect(wrapper.attributes('role')).toBe('group')
      expect(wrapper.attributes('aria-label')).toBe('Start')
      const hour = wrapper.get('input[data-type="hour"]')
      expect(hour.attributes()).toMatchObject({
        'role': 'spinbutton',
        'aria-label': 'hour',
        'aria-valuenow': '9',
        'aria-valuemin': '0',
        'aria-valuemax': '23',
        'aria-valuetext': '09',
        'inputmode': 'numeric',
      })
      const minute = wrapper.get('input[data-type="minute"]')
      expect(minute.attributes('aria-valuenow')).toBeUndefined()
      expect(minute.attributes('aria-valuetext')).toBe('Empty')
      expect(minute.attributes('data-empty')).toBeDefined()
      expect(wrapper.get('input[data-type="dayPeriod"]').attributes('aria-valuetext')).toBe('PM')
      for (const literal of wrapper.findAll('[data-type="literal"]')) expect(literal.attributes('aria-hidden')).toBe('true')
    })

    it('gives the id to the first Segment and marks every Segment invalid', () => {
      const wrapper = mountInput({ id: 'start', invalid: true })
      expect(segment(wrapper, 'hour').id).toBe('start')
      expect(wrapper.attributes('data-invalid')).toBeDefined()
      for (const input of wrapper.findAll('input')) expect(input.attributes('aria-invalid')).toBe('true')
    })
  })

  describe('typing', () => {
    it('fills a Segment and moves on when no other digit can follow', async () => {
      const wrapper = mountInput()
      track(wrapper)
      segment(wrapper, 'hour').focus()
      await type(segment(wrapper, 'hour'), '9')
      expect(lastValues(wrapper)?.hour).toBe(9)
      expect(document.activeElement).toBe(segment(wrapper, 'minute'))
    })

    it('holds Pending Digits back from the model', async () => {
      const wrapper = mountInput()
      track(wrapper)
      segment(wrapper, 'hour').focus()
      await type(segment(wrapper, 'hour'), '1')
      expect(wrapper.emitted('update:modelValue')).toBeUndefined()
      expect(segment(wrapper, 'hour').value).toBe('1')
      expect(segment(wrapper, 'hour').dataset.pending).toBeDefined()
      await type(segment(wrapper, 'hour'), '3')
      expect(lastValues(wrapper)?.hour).toBe(13)
    })

    it('commits Pending Digits when focus leaves the Segment', async () => {
      const wrapper = mountInput()
      track(wrapper)
      segment(wrapper, 'hour').focus()
      await type(segment(wrapper, 'hour'), '1')
      segment(wrapper, 'minute').focus()
      await nextTick()
      expect(lastValues(wrapper)?.hour).toBe(1)
    })

    it('moves on at a separator, and not again right after an automatic move', async () => {
      const wrapper = mountInput()
      track(wrapper)
      segment(wrapper, 'hour').focus()
      await type(segment(wrapper, 'hour'), '1:')
      expect(lastValues(wrapper)?.hour).toBe(1)
      expect(document.activeElement).toBe(segment(wrapper, 'minute'))
      await type(segment(wrapper, 'minute'), '7:')
      expect(document.activeElement).toBe(segment(wrapper, 'dayPeriod'))
    })

    it('fills several Segments from one insertion', async () => {
      const wrapper = mountInput()
      track(wrapper)
      segment(wrapper, 'hour').focus()
      await type(segment(wrapper, 'hour'), '0930p')
      expect(lastValues(wrapper)).toEqual({ hour: 9, minute: 30, dayPeriod: 1 })
    })

    it('picks an option with a letter from a number Segment', async () => {
      const wrapper = mountInput()
      track(wrapper)
      segment(wrapper, 'hour').focus()
      await type(segment(wrapper, 'hour'), 'p')
      expect(lastValues(wrapper)?.dayPeriod).toBe(1)
      expect(document.activeElement).toBe(segment(wrapper, 'hour'))
    })

    it('does nothing while read-only', async () => {
      const wrapper = mountInput({ readonly: true })
      segment(wrapper, 'hour').focus()
      await type(segment(wrapper, 'hour'), '9')
      await press(segment(wrapper, 'hour'), 'ArrowUp')
      expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    })
  })

  describe('IME', () => {
    it('ignores keys during a composition', async () => {
      const wrapper = mountInput()
      segment(wrapper, 'hour').focus()
      await press(segment(wrapper, 'hour'), 'ArrowUp', { isComposing: true })
      await press(segment(wrapper, 'hour'), 'ArrowUp', { keyCode: 229 })
      expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    })

    it('reads full-width digits when the composition ends', async () => {
      const wrapper = mountInput()
      track(wrapper)
      const hour = segment(wrapper, 'hour')
      hour.focus()
      hour.value = '０９'
      hour.dispatchEvent(new CompositionEvent('compositionend', { data: '０９', bubbles: true }))
      await nextTick()
      expect(lastValues(wrapper)?.hour).toBe(9)
      expect(hour.value).toBe('09')
    })

    it('writes the state back over text that is not a value', async () => {
      const wrapper = mountInput({ modelValue: { hour: 9, minute: null, dayPeriod: null } })
      const hour = segment(wrapper, 'hour')
      hour.value = '!'
      hour.dispatchEvent(new Event('input', { bubbles: true }))
      await nextTick()
      expect(lastValues(wrapper)?.hour).toBeNull()
    })
  })

  describe('keys', () => {
    it('steps with the arrows, wraps, and snaps to the step', async () => {
      const wrapper = mountInput({ modelValue: { hour: 23, minute: 7, dayPeriod: null } })
      track(wrapper)
      await press(segment(wrapper, 'hour'), 'ArrowUp')
      expect(lastValues(wrapper)?.hour).toBe(0)
      await press(segment(wrapper, 'minute'), 'ArrowUp')
      expect(lastValues(wrapper)?.minute).toBe(15)
      await press(segment(wrapper, 'minute'), 'ArrowDown')
      expect(lastValues(wrapper)?.minute).toBe(0)
      await press(segment(wrapper, 'minute'), 'End')
      expect(lastValues(wrapper)?.minute).toBe(45)
    })

    it('starts an empty Segment at its first value with ArrowUp', async () => {
      const wrapper = mountInput()
      await press(segment(wrapper, 'hour'), 'ArrowUp')
      expect(lastValues(wrapper)?.hour).toBe(0)
    })

    it('empties with Backspace and then moves back', async () => {
      const wrapper = mountInput({ modelValue: { hour: 9, minute: 30, dayPeriod: null } })
      track(wrapper)
      segment(wrapper, 'minute').focus()
      await press(segment(wrapper, 'minute'), 'Backspace')
      expect(lastValues(wrapper)?.minute).toBeNull()
      await press(segment(wrapper, 'minute'), 'Backspace')
      expect(document.activeElement).toBe(segment(wrapper, 'hour'))
    })

    it('moves between Segments with ArrowLeft and ArrowRight, also in an RTL page', async () => {
      document.documentElement.dir = 'rtl'
      try {
        const wrapper = mountInput()
        segment(wrapper, 'hour').focus()
        await press(segment(wrapper, 'hour'), 'ArrowRight')
        expect(document.activeElement).toBe(segment(wrapper, 'minute'))
        await press(segment(wrapper, 'minute'), 'ArrowLeft')
        expect(document.activeElement).toBe(segment(wrapper, 'hour'))
        expect(wrapper.get('[dir="ltr"]').find('input').exists()).toBe(true)
      } finally {
        document.documentElement.dir = ''
      }
    })

    it('lets Alt combinations pass', async () => {
      const wrapper = mountInput()
      const event = new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true, cancelable: true })
      segment(wrapper, 'hour').dispatchEvent(event)
      expect(event.defaultPrevented).toBe(false)
    })
  })

  describe('paste', () => {
    it('fills every Segment through parse', async () => {
      const wrapper = mountInput({ parse: (text: string) => (text === 'noon' ? { hour: 12, minute: 0, dayPeriod: 1 } : null) })
      const event = new Event('paste', { bubbles: true, cancelable: true }) as ClipboardEvent
      Object.defineProperty(event, 'clipboardData', { value: { getData: () => 'noon' } })
      segment(wrapper, 'minute').dispatchEvent(event)
      await nextTick()
      expect(event.defaultPrevented).toBe(true)
      expect(lastValues(wrapper)).toEqual({ hour: 12, minute: 0, dayPeriod: 1 })
    })
  })

  describe('pointer', () => {
    // happy-dom has no layout, so each Segment gets a fixed box.
    function placeSegments(wrapper: VueWrapper) {
      const boxes: Record<string, [number, number]> = { hour: [0, 20], minute: [30, 50], dayPeriod: [60, 80] }
      for (const [key, [left, right]] of Object.entries(boxes))
        vi.spyOn(segment(wrapper, key), 'getBoundingClientRect').mockReturnValue({ left, right } as DOMRect)
    }
    async function clickAt(target: Element, clientX: number) {
      target.dispatchEvent(new MouseEvent('click', { clientX, bubbles: true }))
      await nextTick()
    }

    it('focuses the first Segment on a click after the last Segment', async () => {
      const wrapper = mountInput()
      placeSegments(wrapper)
      await clickAt(wrapper.element, 150)
      expect(document.activeElement).toBe(segment(wrapper, 'hour'))
    })

    it('focuses the first empty Segment on a click after the last Segment', async () => {
      const wrapper = mountInput({ modelValue: { hour: 9, minute: null, dayPeriod: 0 } })
      placeSegments(wrapper)
      await clickAt(wrapper.element, 150)
      expect(document.activeElement).toBe(segment(wrapper, 'minute'))
    })

    it('focuses the nearest Segment on a click on a literal', async () => {
      const wrapper = mountInput()
      placeSegments(wrapper)
      await clickAt(wrapper.findAll('[data-type="literal"]')[1]!.element, 57)
      expect(document.activeElement).toBe(segment(wrapper, 'dayPeriod'))
    })

    // A dialog panel has `tabindex="-1"`. It is not a control in the field.
    it('focuses a Segment in a parent that can take focus', async () => {
      const panel = document.createElement('div')
      panel.tabIndex = -1
      document.body.append(panel)
      const wrapper = mount(SegmentInput, {
        props: { layout: LAYOUT, modelValue: { hour: 9, minute: 30, dayPeriod: 0 } },
        attachTo: panel,
      }) as VueWrapper
      placeSegments(wrapper)
      const mousedown = new MouseEvent('mousedown', { clientX: 150, bubbles: true, cancelable: true })
      wrapper.element.dispatchEvent(mousedown)
      // Without this, the browser moves focus to the panel.
      expect(mousedown.defaultPrevented).toBe(true)
      await clickAt(wrapper.element, 150)
      expect(document.activeElement).toBe(segment(wrapper, 'hour'))
    })

    it('starts the entry on a click on the suffix, but not on a control in it', async () => {
      const wrapper = mount(SegmentInput, {
        props: { layout: LAYOUT, modelValue: { hour: null, minute: null, dayPeriod: null } },
        slots: { suffix: '<span data-test="icon">i</span><button data-test="clear">x</button>' },
        attachTo: document.body,
      }) as VueWrapper
      placeSegments(wrapper)
      await clickAt(wrapper.get('[data-test="clear"]').element, 0)
      expect(document.activeElement).toBe(document.body)
      await clickAt(wrapper.get('[data-test="icon"]').element, 0)
      expect(document.activeElement).toBe(segment(wrapper, 'hour'))
    })
  })

  describe('exposed', () => {
    it('focuses a Segment by key and clears every Segment', async () => {
      const wrapper = mountInput({ modelValue: { hour: 9, minute: 30, dayPeriod: 0 } })
      const exposed = wrapper.vm as unknown as { focus: (key?: string) => void, clear: () => void }
      exposed.focus('minute')
      expect(document.activeElement).toBe(segment(wrapper, 'minute'))
      exposed.clear()
      expect(lastValues(wrapper)).toEqual({ hour: null, minute: null, dayPeriod: null })
    })

    it('emits leave when focus leaves every Segment, and not between Segments', async () => {
      const wrapper = mountInput()
      const outside = document.createElement('button')
      document.body.append(outside)
      segment(wrapper, 'hour').focus()
      segment(wrapper, 'minute').focus()
      await new Promise(resolve => setTimeout(resolve))
      expect(wrapper.emitted('leave')).toBeUndefined()
      outside.focus()
      await new Promise(resolve => setTimeout(resolve))
      expect(wrapper.emitted('leave')).toHaveLength(1)
    })

    it('reports the focused Segment', async () => {
      const wrapper = mountInput()
      segment(wrapper, 'minute').focus()
      await nextTick()
      expect(wrapper.emitted('focusSegment')?.at(-1)).toEqual(['minute'])
    })
  })
})
