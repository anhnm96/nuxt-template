import type { ComponentMountingOptions } from '@vue/test-utils'
import { flushPromises, mount } from '@vue/test-utils'
import Calendar from '../../app/components/base/calendar/Calendar.vue'
import { testI18n } from './i18n'

export type CalendarWrapper = ReturnType<typeof mountCalendar>

/** Mounts a Calendar in the document, with a pinned `locale`. */
export function mountCalendar(
  props: Record<string, any> = {},
  { i18n = testI18n(), mixins, slots }: {
    i18n?: ReturnType<typeof testI18n>
    mixins?: any[]
    slots?: ComponentMountingOptions<any>['slots']
  } = {},
) {
  return mount(Calendar as any, {
    props: { locale: 'en-US', ...props },
    slots,
    attachTo: document.body,
    global: { plugins: [i18n], mixins },
  })
}

// A heading button has the name "September, Choose month".
export const openMonthPanel = (wrapper: CalendarWrapper) => wrapper.find('[aria-label$="Choose month"]').trigger('click')
export const openYearPanel = (wrapper: CalendarWrapper) => wrapper.find('[aria-label$="Choose year"]').trigger('click')

/** The button of a day. End `name` with a comma: "October 1" is also the start of "October 10". */
export const dayNamed = (wrapper: CalendarWrapper, name: string) => wrapper.find(`td button[aria-label*="${name}"]`)

/** The name of the day grid, such as "September 2026". */
export const monthOf = (wrapper: CalendarWrapper) => wrapper.find('table[role="grid"]').attributes('aria-label')

/** The accessible name of the element that has the focus. */
export const activeLabel = () => document.activeElement?.getAttribute('aria-label') ?? ''

/** Sends keys to the grid of any view, and waits for the focus after each one. */
export async function press(wrapper: CalendarWrapper, ...keys: string[]) {
  for (const key of keys) {
    await wrapper.find('[role="grid"]').trigger('keydown', { key })
    await flushPromises()
  }
}

/** The one cell with `tabindex="0"`, in any view. */
export function tabStopOf(wrapper: CalendarWrapper) {
  return wrapper.findAll('.calendar-cell').find(cell => cell.attributes('tabindex') === '0')
}
