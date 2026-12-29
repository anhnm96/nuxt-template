<script setup lang="ts">
/**
 * A flight search: two fields share one popover, with two months and a fare for each day.
 *
 * It shows how to use `v-model:pending-start`. The fields read it to show the departure before there
 * is a return, and the "Return" field sets it, so that the user can change only the return.
 */
import type { CalendarDay } from '~/components/base/calendar/useCalendar'
import { breakpointsTailwind, createReusableTemplate } from '@vueuse/core'
import Calendar from '~/components/base/calendar/Calendar.vue'
import { addMonths, periodNumber } from '~/components/base/calendar/utils'

const { locale } = useI18n()

// #region trip
const TRIP_TYPES = [
  { value: 'round', label: 'Round trip' },
  { value: 'one-way', label: 'One way' },
] as const

const ROUTES = [
  { id: 'HAN', city: 'Hanoi', fare: 280, closedWeekday: 2 },
  { id: 'SIN', city: 'Singapore', fare: 390, closedWeekday: 3 },
  { id: 'CDG', city: 'Paris', fare: 860, closedWeekday: 1 },
]

const tripType = ref<'round' | 'one-way'>('round')
const routeId = ref<string | null>('HAN')
const route = computed(() => ROUTES.find(({ id }) => id === routeId.value) ?? ROUTES[0]!)
// #endregion trip

// #region dates
/** One model for each trip type, because the type of `v-model` follows `mode`. */
const roundTrip = ref<[Date, Date] | null>(null)
const oneWay = ref<Date | null>(null)
const pendingStart = ref<Date | null>(null)

const isRoundTrip = computed(() => tripType.value === 'round')
const fields = computed(() => isRoundTrip.value
  ? [
      { name: 'departure' as const, label: 'Departure', date: pendingStart.value ?? roundTrip.value?.[0] },
      // The old return is not true any more when the user picks another departure.
      { name: 'return' as const, label: 'Return', date: pendingStart.value ? undefined : roundTrip.value?.[1] },
    ]
  : [{ name: 'departure' as const, label: 'Departure', date: oneWay.value }])

const today = new Date()
/** Airlines sell about eleven months ahead. */
const lastSaleDay = addMonths(today, 11)
// #endregion dates

// #region fares
/** A made-up fare that is always the same for a day, so the page needs no server. */
function fareOf(date: Date): number {
  const day = periodNumber(date, 'date')
  const noise = Math.abs(Math.sin(day * 12.9898 + route.value.fare) * 43758.5453) % 1
  const weekend = [0, 5, 6].includes(date.getDay()) ? 1.25 : 1
  return Math.round(route.value.fare * weekend * (0.8 + noise * 0.6))
}
const isLowFare = (date: Date) => fareOf(date) < route.value.fare * 0.95
const isWithoutFlight = (date: Date) => date.getDay() === route.value.closedWeekday

// The new route can have no flight on a day of the old one.
watch(route, () => {
  if (roundTrip.value?.some(isWithoutFlight)) roundTrip.value = null
  if (oneWay.value && isWithoutFlight(oneWay.value)) oneWay.value = null
})

const money = computed(() => new Intl.NumberFormat(locale.value, {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
}))
function describeFare(date: Date) {
  return isWithoutFlight(date)
    ? undefined
    : `${money.value.format(fareOf(date))}${isLowFare(date) ? ', low fare' : ''}`
}

const total = computed(() => fields.value.reduce((sum, { date }) => sum + (date ? fareOf(date) : 0), 0))
// #endregion fares

// #region popover
const isOpen = ref(false)
const calendarRef = useTemplateRef<{ focus: () => void }>('calendarRef')
useFocusInView(useTemplateRef<HTMLElement>('scrollBoxRef'))

/** The date that the next pick sets. */
const activeField = computed(() => {
  if (!isOpen.value) return null
  return pendingStart.value ? 'return' : 'departure'
})

async function openFor(field: 'departure' | 'return') {
  // With a start, the next pick is the end, so the departure that shows stays.
  pendingStart.value = field === 'return' ? fields.value[0]!.date ?? null : null
  isOpen.value = true
  await nextTick()
  calendarRef.value?.focus()
}

// A closed popover must not leave half a trip in the fields.
watch(isOpen, (open) => {
  if (!open) pendingStart.value = null
})

function clear() {
  roundTrip.value = null
  oneWay.value = null
  pendingStart.value = null
}

/** The popover can be wider than the page, so it follows the window. The page follows its container. */
const isWide = useBreakpoints(breakpointsTailwind).greaterOrEqual('lg')

const calendarProps = computed(() => ({
  months: isWide.value ? 2 : 1,
  minDate: today,
  maxDate: lastSaleDay,
  isDateUnavailable: isWithoutFlight,
  describeDate: describeFare,
  // The cell must hold a fare below the day.
  style: { '--calendar-cell': 'min(3.25rem, (100vw - 4rem) / 7)', '--calendar-font-size': '0.875rem' },
}))
// #endregion popover

/** Both Calendars show the same day cell. */
const [DefineFareDay, FareDay] = createReusableTemplate<{ day: CalendarDay }>()

const dayFormat = computed(() => new Intl.DateTimeFormat(locale.value, { weekday: 'short', month: 'short', day: 'numeric' }))

const hint = computed(() => {
  if (activeField.value === 'return') return 'Choose your return. An earlier day is a new departure.'
  return isRoundTrip.value ? 'Choose your departure, then your return.' : 'Choose your departure.'
})
</script>

<template>
  <DefineFareDay v-slot="{ day }">
    <span class="trip-day" :data-low="isLowFare(day.date) || undefined">
      {{ day.dayOfMonth }}
      <small v-if="!day.isDisabled && !isWithoutFlight(day.date)">{{ money.format(fareOf(day.date)) }}</small>
    </span>
  </DefineFareDay>

  <div class="@container">
    <div class="mx-auto flex max-w-4xl flex-col gap-6 p-4 @3xl:p-8">
      <header class="flex flex-col gap-1">
        <h1 class="text-xl font-semibold text-bold">
          Where to next?
        </h1>
        <p class="text-sm text-muted">
          From Tokyo (HND). The fares are made up.
        </p>
      </header>

      <section aria-label="Flight search" class="flex flex-col gap-4 rounded-xl border border-ring bg-surface p-4 shadow-sm">
        <fieldset class="flex gap-4 text-sm">
          <legend class="sr-only">
            Trip type
          </legend>
          <Radio
            v-for="{ value, label } in TRIP_TYPES" :key="value"
            v-model="tripType" name="trip-type" :value :label
          />
        </fieldset>

        <div class="grid gap-3 @3xl:grid-cols-[14rem_1fr]">
          <!-- destination -->
          <div class="flex flex-col gap-1">
            <label for="destination" class="text-xs text-muted">Destination</label>
            <Select id="destination" v-model="routeId" :items="ROUTES" item-label="city" item-value="id" class="w-full" />
          </div>

          <!-- dates -->
          <Popover v-model:open="isOpen" placement="bottom-end" slot-name="trip-dates">
            <div class="flex flex-col gap-2 @[22rem]:flex-row">
              <div v-for="field in fields" :key="field.name" class="flex min-w-0 flex-1 flex-col gap-1">
                <span :id="`${field.name}-label`" class="text-xs text-muted">{{ field.label }}</span>
                <button
                  :id="field.name" type="button" class="trip-date inputtext flex items-center gap-2 text-left whitespace-nowrap"
                  aria-haspopup="dialog" :aria-expanded="isOpen" :aria-labelledby="`${field.name}-label ${field.name}`"
                  :data-active="activeField === field.name || undefined"
                  @click="openFor(field.name)"
                >
                  <Icon name="ph:calendar-blank" class="shrink-0 text-muted" aria-hidden="true" />
                  <span :class="{ 'text-muted': !field.date }">
                    {{ field.date ? dayFormat.format(field.date) : 'Choose a day' }}
                  </span>
                  <span v-if="field.date" class="ml-auto hidden text-xs text-muted tabular-nums @lg:inline">
                    {{ money.format(fareOf(field.date)) }}
                  </span>
                </button>
              </div>
            </div>

            <template #popover="{ dismiss }">
              <!-- In a short window the Calendar scrolls and the footer stays. -->
              <div
                v-trap-focus.manual.no-restore role="dialog" aria-label="Trip dates"
                class="popover-fit"
              >
                <!-- calendar -->
                <div ref="scrollBoxRef" class="flex min-h-0 scrollbar-thin overflow-x-hidden overflow-y-auto overscroll-contain *:mx-auto *:shrink-0">
                  <Calendar
                    v-if="isRoundTrip"
                    ref="calendarRef"
                    v-model="roundTrip"
                    v-model:pending-start="pendingStart"
                    mode="range"
                    span-unavailable
                    v-bind="calendarProps"
                    @select="dismiss()"
                  >
                    <template #day="{ day }">
                      <FareDay :day />
                    </template>
                  </Calendar>
                  <Calendar v-else ref="calendarRef" v-model="oneWay" v-bind="calendarProps" @select="dismiss()">
                    <template #day="{ day }">
                      <FareDay :day />
                    </template>
                  </Calendar>
                </div>

                <footer class="flex shrink-0 items-center justify-between gap-4 border-t border-ring px-4 py-2 text-xs text-muted">
                  <span>{{ hint }}</span>
                  <Button class="btn-text btn-sm shrink-0" label="Clear" @click="clear" />
                </footer>
              </div>
            </template>
          </Popover>
        </div>
      </section>

      <!-- result -->
      <section aria-live="polite" class="text-sm">
        <p v-if="fields.every(field => field.date)" class="flex items-baseline gap-2">
          <span class="text-lg font-semibold text-bold tabular-nums">{{ money.format(total) }}</span>
          <span class="text-muted">Tokyo to {{ route.city }}, {{ isRoundTrip ? 'there and back' : 'one way' }}</span>
        </p>
        <p v-else class="text-muted">
          Choose your dates to see the fare. The green fares are the low ones.
        </p>
      </section>
    </div>
  </div>
</template>

<style scoped>
@reference "#main.css";

.trip-date[data-active] {
  @apply border-primary ring-1 ring-primary forced-colors:system-outline;
}

.trip-day {
  @apply flex flex-col items-center leading-none;

  small {
    @apply mt-0.5 text-[0.625rem] font-normal tabular-nums opacity-80;
  }

  &[data-low] small {
    @apply font-semibold opacity-100;

    color: light-dark(var(--color-green-700), var(--color-green-400));
  }
}

/* The fill of a picked end is too strong a background for green. */
[data-range='start'],
[data-range='end'],
[data-range='single'] {
  &[data-selected] .trip-day small {
    color: inherit;
  }
}
</style>
