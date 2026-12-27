<script setup lang="ts">
/**
 * Type-level regression guard, checked by `pnpm typecheck` (vue-tsc).
 *
 * ADR-0006 chose a `mode` string union over `Select`'s `multiple` boolean. A string prop has
 * no Boolean-casting trap, but the narrowing it buys is still invisible to unit tests: only
 * a `.vue` template type-check proves that `mode="multiple"` actually turns `v-model` into
 * `Date[]`.
 *
 * The `@vue-expect-error` lines are the load-bearing half. If narrowing regresses so that
 * `modelValue` widens to `Date | Date[] | null`, the mismatched bindings stop erroring and
 * vue-tsc reports the directives as unused. Either direction fails the build.
 */
import Calendar from '~/components/base/calendar/Calendar.vue'
import { isSameDay } from '~/components/base/calendar/utils'

const single = ref<Date | null>(null)
const multi = ref<Date[]>([])
const range = ref<[Date, Date] | null>(null)
const pendingStart = ref<Date | null>(null)

// Deliberately mismatched, to prove the narrowing bites in both directions.
const arrayBoundToSingle = ref<Date[]>([])
const scalarBoundToMultiple = ref<Date | null>(null)

const visibleDate = ref(new Date())

function isDateUnavailable(date: Date) {
  return date.getDay() === 0
}
function isTooShort(date: Date, start: Date | null) {
  return isSameDay(date, start)
}
</script>

<template>
  <div>
    <!-- Default mode is single: `Date | null`. -->
    <Calendar v-model="single" />
    <Calendar v-model="single" mode="single" />
    <Calendar v-model="multi" mode="multiple" />

    <!-- @vue-expect-error single mode must reject an array -->
    <Calendar v-model="arrayBoundToSingle" />
    <!-- @vue-expect-error multiple mode must reject a scalar -->
    <Calendar v-model="scalarBoundToMultiple" mode="multiple" />
    <Calendar v-model="range" v-model:pending-start="pendingStart" mode="range" :is-date-unavailable="isTooShort" />
    <!-- @vue-expect-error range mode must reject a scalar -->
    <Calendar v-model="single" mode="range" />
    <!-- @vue-expect-error a range has two ends, not any number of dates -->
    <Calendar v-model="multi" mode="range" />
    <!-- @vue-expect-error single mode must reject a range -->
    <Calendar v-model="range" />
    <!-- @vue-expect-error 'week' is not a mode -->
    <Calendar v-model="single" mode="week" />

    <!-- The predicate takes a `Date`, per ADR-0007's single date type. -->
    <Calendar
      v-model="single"
      :is-date-unavailable="isDateUnavailable"
      :min-date="new Date()"
      :max-date="new Date()"
    />

    <!-- @vue-expect-error the predicate takes a Date, never a dayjs object or a string -->
    <Calendar v-model="single" :is-date-unavailable="(date: string) => !date" />

    <!-- Visible Date is a plain Date, same as the model. -->
    <Calendar v-model="single" v-model:visible-date="visibleDate" />
    <!-- @vue-expect-error visibleDate is a Date, not a month number -->
    <Calendar v-model="single" :visible-date="8" />

    <!-- `period` never changes the model type — only `mode` does. -->
    <Calendar v-model="single" period="month" />
    <Calendar v-model="single" period="quarter" />
    <Calendar v-model="single" period="year" />
    <Calendar v-model="multi" mode="multiple" period="quarter" />
    <!-- @vue-expect-error multiple still narrows to an array, whatever the period -->
    <Calendar v-model="scalarBoundToMultiple" mode="multiple" period="quarter" />
    <!-- @vue-expect-error 'week' is not a period -->
    <Calendar v-model="single" period="week" />

    <!-- `labels.quarters` must be all four names, not a partial list. -->
    <Calendar v-model="single" :labels="{ quarters: ['Q1', 'Q2', 'Q3', 'Q4'] }" />
    <!-- @vue-expect-error three names is not four -->
    <Calendar v-model="single" :labels="{ quarters: ['Q1', 'Q2', 'Q3'] }" />

    <!-- Height pinning is independent of `fixedWeeks`. -->
    <Calendar v-model="single" auto-height :fixed-weeks="false" />

    <!-- `weekStartsOn` is a closed union, so a stray 7 is caught. -->
    <Calendar v-model="single" :week-starts-on="1" />
    <!-- @vue-expect-error 7 is not a weekday index -->
    <Calendar v-model="single" :week-starts-on="7" />

    <!-- `labels` is partial: passing one string must not require the rest. -->
    <Calendar v-model="single" :labels="{ weekColumn: 'Wk' }" />
    <!-- @vue-expect-error unknown label keys are rejected -->
    <Calendar v-model="single" :labels="{ notALabel: 'x' }" />

    <!-- Slots hand back resolved cell state, not raw dates. -->
    <Calendar v-model="multi" mode="multiple">
      <template #day="{ day }">
        <span :data-selected="day.isSelected">{{ day.dayOfMonth }}</span>
      </template>
      <template #weekday="{ short }">
        <span>{{ short }}</span>
      </template>
    </Calendar>
  </div>
</template>
