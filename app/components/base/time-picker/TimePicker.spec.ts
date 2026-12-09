import type { VueWrapper } from '@vue/test-utils'
import type { SetupContext } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { h } from 'vue'
import { createI18n } from 'vue-i18n'
import en from '../../../../i18n/locales/en/common.json'
import ja from '../../../../i18n/locales/ja/common.json'
import { realClickOutside } from '../../../../tests/utils/clickOutside'
import { addPopoverHost, removePopoverHosts } from '../../../../tests/utils/popoverHost'
import Popover from '../popover/Popover.vue'
import TimePicker from './TimePicker.vue'

// Stub PopoverSurface so the popover body is always rendered in place (no floating-ui,
// no teleport and no v-click-outside in the test env).
const PopoverSurfaceStub = {
  name: 'PopoverSurface',
  props: ['popover', 'transition', 'whiteList', 'popoverProps', 'slotName', 'styleVars'],
  setup(_props: unknown, { slots }: SetupContext) {
    return () => h('div', slots.default?.())
  },
} as any

const i18nPlugin = (locale: 'en' | 'ja' = 'en') => createI18n({ legacy: false, locale, messages: { en, ja } })

// A 24-hour English locale keeps the layout fixed. `attach` is needed wherever a test reads
// focus: focus() is a no-op on a detached element.
function mountPicker(props: Record<string, unknown> = {}, i18nLocale: 'en' | 'ja' = 'en') {
  return mount(TimePicker, {
    props: { locale: 'en-GB', ...props },
    attachTo: document.body,
    global: { plugins: [i18nPlugin(i18nLocale)], stubs: { PopoverSurface: PopoverSurfaceStub } },
  }) as VueWrapper
}

/** The wrapper keeps no state of its own, so each test feeds the last emitted value back. */
function track(wrapper: VueWrapper) {
  wrapper.setProps({ 'onUpdate:modelValue': (value: string) => wrapper.setProps({ modelValue: value }) })
}

const segment = (wrapper: VueWrapper, key: string) => wrapper.get(`input[data-type="${key}"]`)
const column = (wrapper: VueWrapper, index: number) => wrapper.findAll('[role="listbox"]')[index]!
const optionTexts = (wrapper: VueWrapper, index: number) => column(wrapper, index).findAll('button').map(b => b.text())
function option(wrapper: VueWrapper, index: number, text: string) {
  return column(wrapper, index).findAll('button').find(b => b.text() === text)!
}
const lastModel = (wrapper: VueWrapper) => wrapper.emitted('update:modelValue')?.at(-1)?.[0]
const isOpen = (wrapper: VueWrapper) => wrapper.findComponent(Popover).props('open')
function leave() {
  return new Promise(resolve => setTimeout(resolve))
}

async function type(wrapper: VueWrapper, key: string, text: string) {
  segment(wrapper, key).element.dispatchEvent(
    new InputEvent('beforeinput', { inputType: 'insertText', data: text, bubbles: true, cancelable: true }),
  )
  await nextTick()
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('TimePicker.vue', () => {
  describe('segments and columns', () => {
    it('shows an hour and a minute Segment, and a column for each', () => {
      const wrapper = mountPicker()
      expect(wrapper.findAll('input').map(i => i.attributes('data-type'))).toEqual(['hour', 'minute'])
      expect(optionTexts(wrapper, 0)).toHaveLength(24)
      expect(optionTexts(wrapper, 1)).toHaveLength(60)
    })

    it('respects hourStep and minuteStep, and rebuilds when they change', async () => {
      const wrapper = mountPicker({ hourStep: 2, minuteStep: 15 })
      expect(optionTexts(wrapper, 0)).toEqual(['00', '02', '04', '06', '08', '10', '12', '14', '16', '18', '20', '22'])
      expect(optionTexts(wrapper, 1)).toEqual(['00', '15', '30', '45'])
      await wrapper.setProps({ minuteStep: 30 })
      expect(optionTexts(wrapper, 1)).toEqual(['00', '30'])
    })

    it('adds an AM/PM Segment and column in 12-hour time, in the locale order', () => {
      const wrapper = mountPicker({ locale: 'ja', hourCycle: 12 })
      expect(wrapper.findAll('input').map(i => i.attributes('data-type'))).toEqual(['dayPeriod', 'hour', 'minute'])
      expect(optionTexts(wrapper, 0)).toEqual(['午前', '午後'])
      expect(optionTexts(wrapper, 1).slice(0, 3)).toEqual(['12', '01', '02'])
    })

    it('follows the clock of the locale by default', () => {
      expect(mountPicker({ locale: 'en-US' }).find('input[data-type="dayPeriod"]').exists()).toBe(true)
      expect(mountPicker({ locale: 'ja' }).find('input[data-type="dayPeriod"]').exists()).toBe(false)
    })

    it('takes the i18n locale when no locale is passed', () => {
      const wrapper = mountPicker({ locale: undefined }, 'ja')
      expect(wrapper.find('input[data-type="dayPeriod"]').exists()).toBe(false)
      expect(segment(wrapper, 'hour').attributes('aria-valuetext')).toBe('未入力')
    })

    it('adds a second Segment with seconds', () => {
      const wrapper = mountPicker({ seconds: true, modelValue: '09:30:15' })
      expect(segment(wrapper, 'second').element).toHaveProperty('value', '15')
    })

    it('names the Segments and columns in the locale, or with labels', () => {
      const wrapper = mountPicker({ labels: { hour: 'Start hour' } })
      expect(segment(wrapper, 'hour').attributes('aria-label')).toBe('Start hour')
      expect(column(wrapper, 0).attributes('aria-label')).toBe('Start hour')
      expect(segment(wrapper, 'minute').attributes('aria-label')).toBe('minute')
    })
  })

  describe('the model', () => {
    /** A Partial Entry stays in the field and the model waits (ADR-0015). */
    it('emits nothing until every Segment holds a value', async () => {
      const wrapper = mountPicker()
      track(wrapper)
      await option(wrapper, 0, '09').trigger('click')
      expect(segment(wrapper, 'hour').element).toHaveProperty('value', '09')
      expect(wrapper.emitted('update:modelValue')).toBeUndefined()
      await option(wrapper, 1, '30').trigger('click')
      expect(lastModel(wrapper)).toBe('09:30')
    })

    it('emits a 24-hour time from 12-hour Segments', async () => {
      const wrapper = mountPicker({ locale: 'en-US' })
      track(wrapper)
      await type(wrapper, 'hour', '930p')
      expect(lastModel(wrapper)).toBe('21:30')
    })

    it('shows a value that the consumer writes', async () => {
      const wrapper = mountPicker({ modelValue: '09:30' })
      await wrapper.setProps({ modelValue: '17:45' })
      expect(segment(wrapper, 'hour').element).toHaveProperty('value', '17')
      expect(segment(wrapper, 'minute').element).toHaveProperty('value', '45')
    })

    it('clears a Partial Entry when the consumer resets the model to an empty string', async () => {
      const wrapper = mountPicker({ modelValue: '09:30' })
      track(wrapper)
      segment(wrapper, 'minute').element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true }))
      await nextTick()
      expect(wrapper.emitted('update:modelValue')).toBeUndefined()
      await wrapper.setProps({ modelValue: '' })
      expect(segment(wrapper, 'hour').element).toHaveProperty('value', '')
    })

    it('emits an empty string once every Segment is empty', async () => {
      const wrapper = mountPicker({ modelValue: '09:30' })
      ;(wrapper.vm as unknown as { clear: () => void }).clear()
      await nextTick()
      expect(lastModel(wrapper)).toBe('')
    })

    /** ADR-0015: leaving the field with a Partial Entry reverts the field to the model. */
    it('reverts a Partial Entry when focus leaves the field', async () => {
      const wrapper = mountPicker({ modelValue: '09:30' })
      const outside = document.createElement('button')
      document.body.append(outside)
      const minute = segment(wrapper, 'minute').element as HTMLInputElement
      minute.focus()
      minute.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true }))
      await nextTick()
      expect(minute.value).toBe('')
      outside.focus()
      await leave()
      await nextTick()
      expect(minute.value).toBe('30')
      expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    })

    it('keeps a Partial Entry while focus moves between Segments', async () => {
      const wrapper = mountPicker({ modelValue: '09:30' })
      const minute = segment(wrapper, 'minute').element as HTMLInputElement
      minute.focus()
      minute.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true }))
      ;(segment(wrapper, 'hour').element as HTMLInputElement).focus()
      await leave()
      await nextTick()
      expect(minute.value).toBe('')
    })

    it('does not rewrite a model value with seconds in a field without seconds', async () => {
      const wrapper = mountPicker({ modelValue: '09:30:15' })
      await nextTick()
      expect(segment(wrapper, 'minute').element).toHaveProperty('value', '30')
      expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    })

    it('reads a pasted time', async () => {
      const wrapper = mountPicker()
      const event = new Event('paste', { bubbles: true, cancelable: true })
      Object.defineProperty(event, 'clipboardData', { value: { getData: () => '9:30 PM' } })
      segment(wrapper, 'hour').element.dispatchEvent(event)
      await nextTick()
      expect(lastModel(wrapper)).toBe('21:30')
    })
  })

  describe('keys', () => {
    /** A spinbutton goes up on ArrowUp. The old column model went to the previous option. */
    it('steps up with ArrowUp and snaps to the step', async () => {
      const wrapper = mountPicker({ modelValue: '09:07', minuteStep: 15 })
      track(wrapper)
      await segment(wrapper, 'minute').trigger('keydown', { key: 'ArrowUp' })
      expect(lastModel(wrapper)).toBe('09:15')
      await segment(wrapper, 'hour').trigger('keydown', { key: 'ArrowUp' })
      expect(lastModel(wrapper)).toBe('10:15')
    })

    it('opens with Alt+ArrowDown and closes with Alt+ArrowUp; a plain arrow does not open', async () => {
      const wrapper = mountPicker()
      await segment(wrapper, 'hour').trigger('keydown', { key: 'ArrowDown' })
      expect(isOpen(wrapper)).toBe(false)
      await segment(wrapper, 'hour').trigger('keydown', { key: 'ArrowDown', altKey: true })
      expect(isOpen(wrapper)).toBe(true)
      await segment(wrapper, 'hour').trigger('keydown', { key: 'ArrowUp', altKey: true })
      expect(isOpen(wrapper)).toBe(false)
    })
  })

  describe('columns', () => {
    it('opens on a click in the field', async () => {
      const wrapper = mountPicker()
      await segment(wrapper, 'minute').trigger('click')
      expect(isOpen(wrapper)).toBe(true)
    })

    it('returns focus to the Segment of a picked option', async () => {
      const wrapper = mountPicker()
      await option(wrapper, 1, '45').trigger('click')
      expect(document.activeElement).toBe(segment(wrapper, 'minute').element)
    })

    /** A press that moved focus would leave the field and revert a Partial Entry. */
    it('keeps focus in the field when a column is pressed', () => {
      const wrapper = mountPicker()
      for (const target of [option(wrapper, 0, '09'), column(wrapper, 1)]) {
        const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
        target.element.dispatchEvent(event)
        expect(event.defaultPrevented).toBe(true)
      }
    })

    it('marks the column of the focused Segment', async () => {
      const wrapper = mountPicker()
      ;(segment(wrapper, 'minute').element as HTMLInputElement).focus()
      await nextTick()
      expect(option(wrapper, 1, '00').attributes('data-focus')).toBe('true')
      expect(option(wrapper, 0, '00').attributes('data-focus')).toBeUndefined()
    })

    it('selects the option of each Segment value', () => {
      const wrapper = mountPicker({ modelValue: '09:30' })
      expect(option(wrapper, 0, '09').attributes('aria-selected')).toBe('true')
      expect(option(wrapper, 1, '30').attributes('data-selected')).toBe('true')
      expect(column(wrapper, 0).findAll('button').every(b => b.attributes('tabindex') === '-1')).toBe(true)
    })
  })

  describe('min and max', () => {
    it('marks a time outside the range invalid and keeps the model', async () => {
      const wrapper = mountPicker({ modelValue: '08:00', min: '09:00', max: '17:30' })
      expect(wrapper.get('[role="group"]').attributes('data-invalid')).toBeDefined()
      expect(segment(wrapper, 'hour').attributes('aria-invalid')).toBe('true')
      await wrapper.setProps({ modelValue: '17:30' })
      expect(wrapper.get('[role="group"]').attributes('data-invalid')).toBeUndefined()
      expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    })

    it('disables the options that no time in range can reach', async () => {
      const wrapper = mountPicker({ modelValue: '17:00', min: '09:00', max: '17:30' })
      expect(option(wrapper, 0, '08').attributes('aria-disabled')).toBe('true')
      expect(option(wrapper, 0, '09').attributes('aria-disabled')).toBeUndefined()
      expect(option(wrapper, 1, '45').attributes('aria-disabled')).toBe('true')
      await option(wrapper, 1, '45').trigger('click')
      expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    })
  })

  describe('attributes', () => {
    it('names the group and gives the id to the first Segment', () => {
      const wrapper = mountPicker({ 'aria-label': 'Start time', 'id': 'start', 'class': 'invalid' })
      const group = wrapper.get('[role="group"]')
      expect(group.attributes('aria-label')).toBe('Start time')
      expect(group.classes()).toContain('invalid')
      expect(segment(wrapper, 'hour').attributes('id')).toBe('start')
    })

    it('blocks edits and the popover while disabled', async () => {
      const wrapper = mountPicker({ disabled: true })
      expect(segment(wrapper, 'hour').attributes('disabled')).toBeDefined()
      await wrapper.get('[role="group"]').trigger('click')
      expect(isOpen(wrapper)).toBe(false)
    })
  })

  /**
   * The stub above has no click-outside. The real surface dismisses on a `click` that reaches
   * `document.body`, and the field is the Popover's reference.
   */
  describe('with the real popover', () => {
    afterEach(() => removePopoverHosts())

    it('stays open after a click in the field', async () => {
      addPopoverHost()
      const wrapper = mount(TimePicker, {
        props: { locale: 'en-GB' },
        attachTo: document.body,
        global: { plugins: [i18nPlugin()], directives: { clickOutside: realClickOutside() } },
      })
      const hour = wrapper.get('input[data-type="hour"]')
      ;(hour.element as HTMLInputElement).focus()
      await hour.trigger('click')
      await flushPromises()
      // Click-outside attaches its listener one frame after the surface mounts.
      await new Promise(resolve => requestAnimationFrame(resolve))
      await hour.trigger('click')
      await flushPromises()
      expect(isOpen(wrapper as VueWrapper)).toBe(true)
      wrapper.unmount()
    })
  })
})
