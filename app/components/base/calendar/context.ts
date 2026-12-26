import type { UseCalendarReturn } from './useCalendar'

export const [provideCalendarContext, injectCalendarContext]
  = createContext<UseCalendarReturn>('CalendarContext')
