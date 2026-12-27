<script setup lang="ts">
/**
 * The booking of a holiday home: an inline Calendar with two months, and the price beside it.
 *
 * It shows how one predicate holds every rule of a stay. A guest can leave on the day that another
 * one arrives, so a booked night is not always a day that nobody can pick.
 */
import Calendar from '~/components/base/calendar/Calendar.vue'
import { addMonths, periodNumber, periodStart } from '~/components/base/calendar/utils'

const MIN_NIGHTS = 2
const MAX_NIGHTS = 14
const CLEANING_FEE = 60

const { locale } = useI18n()

const stay = ref<[Date, Date] | null>(null)
/** The check-in of a stay that has no check-out yet. */
const checkIn = ref<Date | null>(null)

const today = new Date()
const seasonEnd = addMonths(today, 6)

/** The page follows the width of its container and not of the window, so it also fits beside a sidebar. */
const { width } = useElementSize(useTemplateRef<HTMLElement>('containerRef'))
/** Two months and the padding of the page need a little less than this. */
const TWO_MONTHS_WIDTH = 896
const isWide = computed(() => width.value >= TWO_MONTHS_WIDTH)

// #region availability
const dayOf = (date: Date) => periodNumber(date, 'date')
/** The numbers of the nights from one day to another. The day of the check-out has no night. */
const nightsFrom = (day: number, count: number) => Array.from({ length: count }, (_, index) => day + index)

/** The stays of other guests: the days from today to the check-in, and the nights. */
const BOOKINGS = [[6, 3], [15, 3], [19, 5], [38, 4], [55, 10]] as const
const bookedNights = new Set(BOOKINGS.flatMap(([start, count]) => nightsFrom(dayOf(today) + start, count)))
const isFree = (day: number, count: number) => nightsFrom(day, count).every(night => !bookedNights.has(night))

/**
 * With no `start`, the question is if a stay can begin on `date`. With one, it is if the stay can end
 * there.
 */
function isDateUnavailable(date: Date, start: Date | null) {
  if (!start) return !isFree(dayOf(date), MIN_NIGHTS)
  const count = dayOf(date) - dayOf(start)
  return count < MIN_NIGHTS || count > MAX_NIGHTS || !isFree(dayOf(start), count)
}
// #endregion availability

// #region price
/** Friday and Saturday nights cost more. */
const rateOf = (date: Date) => [5, 6].includes(date.getDay()) ? 185 : 140

// With a new check-in, the old stay is not the one that the fields show.
const nights = computed(() => stay.value && !checkIn.value
  ? nightsFrom(dayOf(stay.value[0]), dayOf(stay.value[1]) - dayOf(stay.value[0]))
  : [])
const roomPrice = computed(() => nights.value.reduce((sum, night) => sum + rateOf(periodStart(night, 'date')), 0))

const money = computed(() => new Intl.NumberFormat(locale.value, {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
}))
const describeRate = (date: Date) => bookedNights.has(dayOf(date)) ? 'booked night' : `${money.value.format(rateOf(date))} a night`
// #endregion price

const dayFormat = computed(() => new Intl.DateTimeFormat(locale.value, { weekday: 'short', month: 'short', day: 'numeric' }))
const fields = computed(() => [
  { label: 'Check-in', date: checkIn.value ?? stay.value?.[0], isNext: !checkIn.value },
  { label: 'Check-out', date: checkIn.value ? undefined : stay.value?.[1], isNext: !!checkIn.value },
])

const hint = computed(() => {
  if (checkIn.value) return `Choose your check-out, ${MIN_NIGHTS} to ${MAX_NIGHTS} nights later. Press Escape or the check-in to start again.`
  return stay.value ? 'Choose another day to change your stay.' : 'Choose your check-in.'
})

function clear() {
  stay.value = null
  checkIn.value = null
}
</script>

<template>
  <div ref="containerRef" class="@container">
    <div class="mx-auto flex max-w-6xl flex-col gap-6 p-4 @2xl:p-8">
      <header class="flex flex-col gap-1">
        <h1 class="text-xl font-semibold text-bold">
          Lake house in Hakone
        </h1>
        <p class="text-sm text-muted">
          {{ MIN_NIGHTS }} to {{ MAX_NIGHTS }} nights. The prices and the bookings are made up.
        </p>
      </header>

      <div class="flex flex-col items-start gap-6 @6xl:flex-row">
        <!-- calendar -->
        <section aria-label="Dates of your stay" class="max-w-full rounded-xl border border-ring bg-surface shadow-sm">
          <Calendar
            v-model="stay"
            v-model:pending-start="checkIn"
            mode="range"
            span-unavailable
            :months="isWide ? 2 : 1"
            :min-date="today"
            :max-date="seasonEnd"
            :is-date-unavailable
            :describe-date="describeRate"
            class="stay-calendar"
          >
            <template #day="{ day }">
              <span class="flex flex-col items-center leading-none">
                {{ day.dayOfMonth }}
                <small v-if="!day.isDisabled && !day.isUnavailable && !bookedNights.has(dayOf(day.date))" class="mt-0.5 text-[0.625rem] font-normal tabular-nums opacity-80">
                  {{ money.format(rateOf(day.date)) }}
                </small>
              </span>
            </template>
          </Calendar>
          <footer class="flex items-center justify-between gap-4 border-t border-ring px-4 py-2 text-xs text-muted">
            <span>{{ hint }}</span>
            <Button class="btn-text btn-sm shrink-0" label="Clear" :disabled="!stay && !checkIn" @click="clear" />
          </footer>
        </section>

        <!-- summary -->
        <section aria-label="Price" class="flex w-full flex-col gap-4 rounded-xl border border-ring bg-surface p-4 shadow-sm @6xl:w-72">
          <dl class="grid grid-cols-2 gap-2">
            <div
              v-for="{ label, date, isNext } in fields" :key="label"
              class="rounded-md border px-3 py-2" :class="isNext ? 'border-primary' : 'border-ring'"
            >
              <dt class="text-xs text-muted">
                {{ label }}
              </dt>
              <dd class="text-sm font-medium" :class="{ 'text-muted': !date }">
                {{ date ? dayFormat.format(date) : 'Add date' }}
              </dd>
            </div>
          </dl>

          <dl v-if="nights.length" class="flex flex-col gap-2 text-sm" aria-live="polite">
            <div class="flex justify-between">
              <dt>{{ nights.length }} nights</dt>
              <dd class="tabular-nums">
                {{ money.format(roomPrice) }}
              </dd>
            </div>
            <div class="flex justify-between">
              <dt>Cleaning</dt>
              <dd class="tabular-nums">
                {{ money.format(CLEANING_FEE) }}
              </dd>
            </div>
            <div class="flex justify-between border-t border-ring pt-2 font-semibold text-bold">
              <dt>Total</dt>
              <dd class="tabular-nums">
                {{ money.format(roomPrice + CLEANING_FEE) }}
              </dd>
            </div>
          </dl>
          <p v-else class="text-sm text-muted">
            Choose both days to see the price.
          </p>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* The cell must hold a price below the day. */
.stay-calendar {
  --calendar-cell: min(3.25rem, calc((100cqi - 4rem) / 7));
  --calendar-font-size: 0.875rem;
}
</style>
