<script setup lang="ts">
import type { CalendarPeriod } from '~/components/base/calendar/utils'
import type { DateRange } from '~/components/base/date-picker/DateRangePicker.vue'
import { endOfPeriod } from '~/components/base/calendar/utils'
import DateRangePicker from '~/components/base/date-picker/DateRangePicker.vue'

type UpdateEventParams = {} & { startDate?: Date, endDate?: Date, isUnlimited?: boolean }
type InvalidEventParams = {} & { type: 'START_DATE' | 'END_DATE', isEndDate: boolean }

/**
 * The dates of a report: a period, a `DateRangePicker`, presets and "no end date". It rounds the end to the
 * last instant of its period, which the `DateRangePicker` does not do. See ADR-0008.
 */
const props = withDefaults(defineProps<{
  startDate?: Date
  endDate?: Date
  autoProcessDate?: boolean
  unlimitedLabel?: string
  disabled?: boolean
  showUnlimitedCheckbox?: boolean
  minDate?: Date
  maxDate?: Date
}>(), { autoProcessDate: true, unlimitedLabel: 'Unlimited' })

const emit = defineEmits<{
  'update:startDate': [v?: Date]
  'update:endDate': [v?: Date]
  'update': [v: UpdateEventParams]
  'invalid': [v: InvalidEventParams]
  'update:isUnlimited': [v: boolean]
}>()
const { t } = useI18n()
const DATE_UNLIMITED_YEAR = 9999
const TIME_UNLIMITED = `${DATE_UNLIMITED_YEAR}-12-31 23:59:59`
const isUnlimitedDate = (date?: Date) => date?.getFullYear() === DATE_UNLIMITED_YEAR

/** "No end date". The end date itself says it, so that a page can also set it. */
const isUnlimited = computed(() => isUnlimitedDate(props.endDate))
/** The end date that comes back when the user turns "no end date" off. */
let lastEndDate = isUnlimited.value ? undefined : props.endDate

const isValid = computed(() => {
  if (!(props.startDate && props.endDate)) {
    return null
  }

  return compareDates(props.startDate, props.endDate) <= 0
})

const periodType = ref<CalendarPeriod>('date')
// #region date range picker
const periodTypes = computed(() => {
  return [
    { value: 'date', label: `${t('filter.day')} (DAY)` },
    { value: 'month', label: `${t('filter.month')} (MONTH)` },
    { value: 'quarter', label: `${t('filter.quarter')} (QUARTER)` },
    { value: 'year', label: `${t('filter.year')} (YEAR)` },
  ]
})

const presetOptions = computed(() => {
  const currentDate = $dayjs()

  if (periodType.value === 'date') {
    return [1, 7, 30, 90, 180].map(count => ({
      value: `last_${count}_day`,
      label: t('datepicker.day_no', { count }),
    }))
  }

  if (periodType.value === 'month') {
    return [1, 2, 3, 4].map(no => ({
      value: `previous_${no}_month`,
      label: JSON.parse(t('datepicker.month_names_short'))[currentDate.subtract(no - 1, 'month').month()],
    }))
  }

  if (periodType.value === 'quarter') {
    return [1, 2, 3, 4].map(no => ({
      value: `previous_${no}_quarter`,
      label: t('datepicker.quarter_no', { no: currentDate.subtract(no - 1, 'quarter').quarter() }),
    }))
  }

  if (periodType.value === 'year') {
    return [1, 2, 3, 4].map(no => ({
      value: `previous_${no}_year`,
      label: t('datepicker.year_no', { no: currentDate.subtract(no - 1, 'year').year() }),
    }))
  }

  return []
})

// init start date and end date when period type changed
function handleUpdatePeriodType(newValue: CalendarPeriod) {
  periodType.value = newValue
  handleSetPresetDate(newValue === 'date' ? 'last_7_day' : `previous_1_${newValue}`)
}
// #endregion date range picker

/**
 * Gives the page each date that is not the one in the props. The other date stays as it is, and is not
 * rounded. A new start is the first day of its period already.
 */
function handleUpdateRange({ start: startDate, end }: DateRange) {
  const isNewStart = startDate !== props.startDate
  const isNewEnd = end !== props.endDate
  const endDate = isNewEnd && end && props.autoProcessDate ? endOfPeriod(end, periodType.value) : end

  const isNowUnlimited = isUnlimitedDate(endDate)

  if (isNowUnlimited !== isUnlimited.value) {
    // Before `update`, which also carries this flag.
    emit('update:isUnlimited', isNowUnlimited)
  }

  if (isNewStart) emit('update:startDate', startDate)
  if (isNewEnd) emit('update:endDate', endDate)

  // The user removed a date.
  if ((isNewStart && !startDate) || (isNewEnd && !endDate)) return

  emit('update', { startDate, endDate, isUnlimited: isNowUnlimited })

  if (compareDates(startDate, endDate) > 0) {
    emit('invalid', { type: isNewEnd ? 'END_DATE' : 'START_DATE', isEndDate: isNewEnd })
  }
}

function handleSetPresetDate(preset: string) {
  const { startDate, endDate } = getPresetDate(preset)

  handleUpdateRange({ start: startDate, end: endDate })
}

/**
 * Runs when the focus moves in the row of the fields, and not for each new end date. To type the year 9999,
 * the user goes through the years 9026, 9926 and 9996, and each of them is a complete date.
 */
function rememberEndDate() {
  if (!isUnlimited.value) lastEndDate = props.endDate ?? lastEndDate
}

/** `start` is the date in the start field. The page does not have it while it waits for its end. */
function handleToggleUnlimited(value: boolean, start?: Date) {
  let end = new Date(TIME_UNLIMITED)

  if (value) {
    // Safari does not focus a checkbox on a click.
    rememberEndDate()
  } else {
    end = lastEndDate ?? new Date()
    // The start can be after it now.
    if (start && compareDates(start, end) > 0) end = new Date(start)
  }

  handleUpdateRange({ start, end })
}

/** Whether there are two dates, and the start is not after the end. */
const validate = () => isValid.value === true

defineExpose({
  isValid,
  startDate: computed(() => props.startDate),
  endDate: computed(() => props.endDate),

  validate,
})
</script>

<template>
  <div class="flex flex-col gap-2">
    <!-- period type -->
    <div class="flex w-50 flex-col gap-1">
      <Label for="period_type">
        {{ t('game_management_list.period_type') }}
      </Label>
      <Select
        id="period_type"
        :model-value="periodType"
        item-label="label"
        item-value="value"
        :items="periodTypes"
        @update:model-value="handleUpdatePeriodType"
      />
    </div>
    <DateRangePicker
      v-slot="{ start }"
      :model-value="{ start: startDate, end: endDate }"
      :period="periodType"
      :end-fixed="isUnlimited && showUnlimitedCheckbox"
      :disabled :min-date :max-date
      @update:model-value="handleUpdateRange"
      @focusin="rememberEndDate"
    >
      <!-- unlimited checkbox -->
      <slot v-if="showUnlimitedCheckbox" name="unlimited-toggle">
        <Checkbox
          :model-value="isUnlimited"
          :disabled
          :label="unlimitedLabel"
          @update:model-value="handleToggleUnlimited($event, start)"
        />
      </slot>
    </DateRangePicker>

    <div class="flex gap-2">
      <button
        v-for="option in presetOptions"
        :key="option.value"
        class="btn btn-outline whitespace-nowrap"
        @click="handleSetPresetDate(option.value)"
      >
        {{ option.label }}
      </button>
    </div>
  </div>
</template>
