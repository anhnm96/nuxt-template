import type { StoredEvent } from '~/pages/schedule/utils/recurrence'
import type { CalendarGroup, EditScope, ScheduleEventInput } from '~/services/schedule'
import dayjs from 'dayjs/esm'
import { delay, http, HttpResponse } from 'msw'
import { deleteFromEvent, editEvent, expandEvent } from '~/pages/schedule/utils/recurrence'

/** Long enough to show loading states. */
const WRITE_DELAY_MS = 300

interface Store { calendars: CalendarGroup[], events: StoredEvent[] }

/**
 * The in-memory backend. A page reload seeds it again around today's date,
 * so the current weeks always have events.
 */
let store: Store | undefined
let nextId = 1

async function getStore() {
  if (!store) {
    const [calendars, { seedEvents }] = await Promise.all([
      import('./mocks/schedule/calendars.mock.json'),
      import('./mocks/schedule/seed'),
    ])
    store = { calendars: structuredClone(calendars.default), events: seedEvents(dayjs()) }
  }
  return store
}

function newId() {
  return `event-${Date.now()}-${nextId++}`
}

function notFound(id: string) {
  // The `$api` wrapper treats a non-zero `status` in the body as a failure.
  return HttpResponse.json({ status: 404, statusText: `Event ${id} not found`, data: null })
}

export const scheduleHandlers = [
  http.get('/api/schedule/list', async ({ request }) => {
    const { calendars, events } = await getStore()
    const url = new URL(request.url)
    const start = `${url.searchParams.get('start')}T00:00:00`
    const end = `${url.searchParams.get('end')}T23:59:59`
    return HttpResponse.json({
      data: {
        calendars,
        events: events.flatMap(event => expandEvent(event, start, end)),
      },
    })
  }),

  http.post('/api/schedule/events', async ({ request }) => {
    const { events } = await getStore()
    const input = await request.json() as ScheduleEventInput
    await delay(WRITE_DELAY_MS)
    const event: StoredEvent = { id: newId(), ...input }
    events.push(event)
    return HttpResponse.json({ data: event })
  }),

  http.patch('/api/schedule/events/:id', async ({ request, params }) => {
    const { events } = await getStore()
    const id = params.id as string
    const body = await request.json() as { scope: EditScope, occurrenceDate?: string, changes: ScheduleEventInput }
    await delay(WRITE_DELAY_MS)
    const index = events.findIndex(e => e.id === id)
    if (index < 0) return notFound(id)
    events.splice(index, 1, ...editEvent(events[index]!, { ...body, newId: newId() }))
    return HttpResponse.json({ data: null })
  }),

  http.delete('/api/schedule/events/:id', async ({ request, params }) => {
    const { events } = await getStore()
    const id = params.id as string
    const url = new URL(request.url)
    const scope = url.searchParams.get('scope') as EditScope
    const occurrenceDate = url.searchParams.get('occurrenceDate') ?? undefined
    await delay(WRITE_DELAY_MS)
    const index = events.findIndex(e => e.id === id)
    if (index < 0) return notFound(id)
    // An empty array deletes the event.
    events.splice(index, 1, ...deleteFromEvent(events[index]!, scope, occurrenceDate))
    return HttpResponse.json({ data: null })
  }),
]
