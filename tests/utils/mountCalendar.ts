import { mount } from '@vue/test-utils'
import Calendar from '../../app/components/base/calendar/Calendar.vue'
import { testI18n } from './i18n'

/** Mounts a Calendar in the document, with a pinned `locale`. */
export function mountCalendar(props: Record<string, any> = {}) {
  return mount(Calendar as any, {
    props: { locale: 'en-US', ...props },
    attachTo: document.body,
    global: { plugins: [testI18n()] },
  })
}
