<script setup lang="ts">
import type { CalendarPeriod } from '~/components/base/calendar/utils'
import { breakpointsTailwind } from '@vueuse/core'
import Calendar from '~/components/base/calendar/Calendar.vue'
import { isSamePeriod, periodNumber } from '~/components/base/calendar/utils'
import DateInput from './DateInput.vue'

export type DateRange = { start?: Date, end?: Date }
type FieldName = 'start' | 'end'

defineOptions({ inheritAttrs: false })

/**
 * A date range input: two masked text fields, with one popover and one range Calendar for both.
 * `DatePicker` is the same for one date.
 */
const props = withDefaults(defineProps<{
  period?: CalendarPeriod
  minDate?: Date
  maxDate?: Date
  disabled?: boolean
  /** Shows the error border on both fields, and sets `aria-invalid`. */
  invalid?: boolean
  /** The end is fixed, for example to "no end date". The user then picks only the start. */
  endFixed?: boolean
}>(), { period: 'date' })

defineSlots<{
  /**
   * After the end field, for a control such as "no end date". A click there does not close the popover.
   * `start` is the date in the start field, also while it waits for its end.
   */
  default?: (props: { start?: Date }) => any
}>()

/**
 * Both dates in one object, because two models give the parent a wrong pair in between. Each date that the
 * user chooses is the first day of its period, also the end (ADR-0008).
 *
 * A date that stays in its period keeps its `Date` object, so that the parent can tell which one is new.
 */
const boundModelValue = defineModel<DateRange>({ default: () => ({}) })
// Both masks can correct their date in one tick.
const modelValue = useSameTickModel(boundModelValue)

function change(dates: DateRange) {
  modelValue.value = { ...modelValue.value, ...dates }
}

const { t } = useI18n()

// #region popover
const isOpen = shallowRef(false)
const calendarId = `${useId()}-calendar`
const calendarRef = useTemplateRef<{ focus: () => void, showDate: (date: Date) => void }>('calendarRef')
useFocusInView(useTemplateRef<HTMLElement>('scrollBoxRef'))

function openFor(name: FieldName) {
  if (props.disabled) return
  goTo(name)
  isOpen.value = true
}

async function enterCalendar(name: FieldName) {
  openFor(name)
  // The popover must mount the Calendar first. `focus()` then waits for its own render.
  await nextTick()
  calendarRef.value?.focus()
}
// #endregion popover

// #region range
/** A pick makes a new `Date`, also for the period that a date is in already. */
const keep = (next: Date, date?: Date) => isSamePeriod(next, date, props.period) ? date! : next

/** The field that the user is in. After a pick of a start, it is the end. */
const currentField = shallowRef<FieldName>('start')
/** The field that the Calendar shows the date of. After a pick of a start, it shows that day and no field. */
let shownField: FieldName | null = null
/** A start that the user picked in the Calendar and that no end fits yet. The model does not have it. */
const newStart = shallowRef<Date | null>(null)
/** The dates in the two fields. A start that waits for its end has none yet. */
const shownDates = computed<DateRange>(() => newStart.value ? { start: newStart.value } : modelValue.value)

/** The start that the next pick in the Calendar completes. With none, the next pick is a start. */
const pendingStart = computed({
  get: () => newStart.value ?? ((currentField.value === 'end' && !props.endFixed && modelValue.value.start) || null),
  set: (value) => {
    if (value) pickStart(value)
    // The Calendar also writes `null` after a typed end. The end field then keeps the start of the model.
    else if (newStart.value) aimAt('start')
  },
})

/** The start counts at once when the end of the model fits it. The next pick is then another end. */
function pickStart(date: Date) {
  const { start, end } = modelValue.value
  const picked = keep(date, start)
  const isComplete = !!end && periodNumber(picked, props.period) <= periodNumber(end, props.period)
  newStart.value = isComplete ? null : picked
  aimAt('end')
  shownField = null
  if (isComplete && picked !== start) change({ start: picked })
}

/** The date that the next pick sets. */
const activeField = computed<FieldName | null>(() => {
  if (!isOpen.value) return null
  return pendingStart.value ? 'end' : 'start'
})

function aimAt(name: FieldName) {
  currentField.value = name
  if (name === 'start') newStart.value = null
}

/** The user goes to a field, and the Calendar goes to its date. */
function goTo(name: FieldName) {
  aimAt(name)
  // The user can go to another month and come back to the same field.
  if (name === shownField) return
  shownField = name
  const date = shownDates.value[name]
  // While the popover is closed there is no Calendar. It opens on this date by itself.
  if (date) calendarRef.value?.showDate(date)
}

// A closed popover must not leave half a range in the fields.
watch(isOpen, (open) => {
  if (!open) aimAt('start')
})

// A start that waits for its end is complete when the parent fixes the end. When the parent also writes a
// start, that one is right: it is the start from the slot, or the one of another range.
watch([() => props.endFixed, () => modelValue.value.start], ([isFixed, start], [wasFixed, lastStart]) => {
  if (isFixed === wasFixed) return
  // By time, because a parent can make its dates again for each change.
  const isSameStart = start?.getTime() === lastStart?.getTime()
  if (isFixed && isSameStart && newStart.value && !isSamePeriod(newStart.value, start, props.period)) change({ start: newStart.value })
  isOpen.value = false
})

const fields = computed(() => [
  { name: 'start' as const, label: t('datepicker.start_date'), date: shownDates.value.start, disabled: props.disabled },
  { name: 'end' as const, label: t('datepicker.end_date'), date: shownDates.value.end, disabled: props.disabled || props.endFixed },
])

function handleType(name: FieldName, date?: Date) {
  // This end also completes a start from the Calendar.
  if (name === 'end') change({ start: shownDates.value.start, end: date })
  // The field can also show a start that is not in the model. To remove that one changes nothing.
  else if (date || modelValue.value.start) change({ start: date })
  newStart.value = null
}

/**
 * What the Calendar shows as selected. One date alone is a range of one day, so that the user sees it. It is
 * no range while the Calendar waits for its end: a pick of that day must then give both dates.
 *
 * With a fixed end, it is only the start.
 */
const selected = computed({
  get: (): Date | [Date, Date] | null => {
    const { start, end } = modelValue.value
    if (props.endFixed) return start ?? null
    if (start && end) return [start, end]
    const date = start ?? end
    return date && !pendingStart.value ? [date, date] : null
  },
  set: (value) => {
    if (!value) return
    const { start, end } = modelValue.value
    change(Array.isArray(value) ? { start: keep(value[0], start), end: keep(value[1], end) } : { start: value })
  },
})
// #endregion range

const isWide = useBreakpoints(breakpointsTailwind).greaterOrEqual('md')
</script>

<template>
  <Popover v-model:open="isOpen" placement="bottom-start" slot-name="date-range-picker">
    <div role="group" class="flex flex-wrap items-center gap-2" v-bind="$attrs">
      <!-- `data-active` shows which date the next pick sets, because the focus can be in the Calendar. -->
      <DateInput
        v-for="{ name, label, date, disabled: isDisabled } in fields"
        :key="name"
        :model-value="date"
        :aria-label="label"
        :data-active="activeField === name || undefined"
        :aria-invalid="invalid || undefined"
        :disabled="isDisabled"
        :period :is-open :calendar-id
        class="min-w-0 grow basis-28 data-active:border-primary forced-colors:data-active:system-outline"
        :class="{ invalid }"
        @update:model-value="handleType(name, $event)"
        @open="openFor(name)"
        @enter="enterCalendar(name)"
        @focus="isOpen && goTo(name)"
      />
      <slot :start="shownDates.start" />
    </div>

    <template #popover="{ dismiss }">
      <!--
        In a short window the Calendar scrolls. `v-trap-focus` keeps `Tab` in the popover after the focus
        is inside it; see `DatePicker` for its two modifiers.
      -->
      <div
        ref="scrollBoxRef" v-trap-focus.manual.no-restore
        class="popover-fit scrollbar-thin overflow-x-hidden overflow-y-auto overscroll-contain"
      >
        <Calendar
          :id="calendarId"
          ref="calendarRef"
          v-model="selected"
          v-model:pending-start="pendingStart"
          :mode="endFixed ? 'single' : 'range'"
          :months="isWide ? 2 : 1"
          :period :min-date :max-date :disabled
          @select="dismiss()"
        />
      </div>
    </template>
  </Popover>
</template>
