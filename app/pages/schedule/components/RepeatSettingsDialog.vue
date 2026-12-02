<script setup lang="ts">
import type { RepeatForm } from '../utils/repeat-form'
import Dialog from '~/components/dialog/Dialog.vue'
import { MONTHLY_BY } from '~/services/schedule'
import {
  defaultRepeatForm,
  describeRecurrence,
  nthWeekdayOfMonth,
  REPEAT_END,
  REPEAT_UNIT,
  repeatFormToRecurrence,
  repeatIntervalOptions,
  UNITS_WITH_INTERVAL,
  WEEKDAY_ORDER,
} from '../utils/repeat-form'

const props = defineProps<{
  initialValues?: RepeatForm
  /** `YYYY-MM-DD`. The start of the event. The rule takes its defaults from it. */
  startDate: string
}>()
const emit = defineEmits<{
  afterLeave: []
  close: [value?: RepeatForm]
}>()

const { t } = useI18n()
const id = useId()
const dialogRef = useTemplateRef('dialogRef')
const form = reactive<RepeatForm>(structuredClone(toRaw(props.initialValues)) ?? defaultRepeatForm(props.startDate))

function translate(key: string, named: Record<string, unknown> = {}, plural?: number) {
  return plural === undefined ? t(key, named) : t(key, named, plural)
}

const unitOptions = computed(() => Object.values(REPEAT_UNIT).map(value => ({
  value,
  label: t(`schedule.repeat_dialog.unit_options.${value}`),
})))

const start = computed(() => $dayjs(props.startDate))
const monthlyByOptions = computed(() => [
  { value: MONTHLY_BY.DATE, label: t('schedule.repeat_summary.monthly_date', { n: 1, day: start.value.date() }, 1) },
  {
    value: MONTHLY_BY.NTH_WEEKDAY,
    label: t('schedule.repeat_summary.monthly_nth', {
      n: 1,
      nth: t(`schedule.ordinal.${nthWeekdayOfMonth(props.startDate)}`),
      weekday: t(`schedule.weekday_long.${start.value.day()}`),
    }, 1),
  },
])

const showInterval = computed(() => UNITS_WITH_INTERVAL.includes(form.unit))
const intervalSuffix = computed(() => t(`schedule.repeat_dialog.interval_suffix.${form.unit}`, {}, form.interval))

/** A weekly rule needs one weekday at least, so the last checked day cannot be unchecked. */
function onClickDay(e: MouseEvent, day: number) {
  if (form.weekdays.length === 1 && form.weekdays.includes(day)) e.preventDefault()
}

const untilDate = computed({
  get: () => (form.untilDate ? $dayjs(form.untilDate).toDate() : undefined),
  set: (value) => {
    if (value) form.untilDate = $dayjs(value).format('YYYY-MM-DD')
  },
})

const description = computed(() => describeRecurrence(repeatFormToRecurrence(form, props.startDate), props.startDate, translate))

function onClickSubmit() {
  emit('close', { ...form, weekdays: [...form.weekdays] })
  dialogRef.value?.setClose()
}
</script>

<template>
  <Dialog
    ref="dialogRef"
    v-slot="{ setClose }"
    :title="t('schedule.repeat_dialog.title')"
    :pt="{ panel: { class: 'sm:max-w-sm sm:w-full' } }"
    persistent
    @after-leave="$emit('afterLeave')"
  >
    <!-- content -->
    <div class="space-y-4 overflow-auto px-6 py-4">
      <!-- unit -->
      <div class="flex flex-col gap-1">
        <Label :for="`repeat-unit__${id}`">{{ t('schedule.repeat_dialog.unit') }}</Label>
        <Select
          :id="`repeat-unit__${id}`"
          v-model="form.unit"
          :items="unitOptions"
          item-label="label"
          item-value="value"
        />
      </div>
      <!-- weekdays -->
      <div v-if="form.unit === REPEAT_UNIT.WEEKLY" class="flex flex-col gap-1">
        <Label>{{ t('schedule.repeat_dialog.weekdays') }}</Label>
        <div class="flex flex-wrap gap-x-3 gap-y-1">
          <Checkbox
            v-for="day in WEEKDAY_ORDER" :key="day"
            v-model="form.weekdays"
            :label="t(`schedule.weekday_short.${day}`)" :value="day"
            @click="onClickDay($event, day)"
          />
        </div>
      </div>
      <!-- monthly by -->
      <div v-if="form.unit === REPEAT_UNIT.MONTHLY" class="flex flex-col gap-1">
        <Label>{{ t('schedule.repeat_dialog.monthly_by') }}</Label>
        <div class="flex flex-col gap-2">
          <Radio
            v-for="option in monthlyByOptions" :key="option.value"
            v-model="form.monthlyBy"
            :name="`monthly-by__${id}`"
            :label="option.label" :value="option.value"
          />
        </div>
      </div>
      <!-- interval -->
      <div v-if="showInterval" class="flex flex-col gap-1">
        <Label :for="`repeat-interval__${id}`">{{ t('schedule.repeat_dialog.interval') }}</Label>
        <div class="flex items-center gap-2">
          <Select
            :id="`repeat-interval__${id}`"
            v-model="form.interval"
            class="w-24"
            :items="repeatIntervalOptions"
            item-label="label"
            item-value="value"
          />
          <span>{{ intervalSuffix }}</span>
        </div>
      </div>
      <!-- start date -->
      <div class="flex flex-col gap-1">
        <Label :for="`start-date__${id}`">{{ t('schedule.repeat_dialog.start_date') }}</Label>
        <input
          :id="`start-date__${id}`" type="text"
          class="inputtext" disabled :value="startDate"
        >
      </div>
      <!-- end -->
      <div class="flex flex-col gap-1">
        <Label>{{ t('schedule.repeat_dialog.end') }}</Label>
        <div class="flex flex-col gap-2">
          <Radio v-model="form.endType" :name="`end-type__${id}`" :label="t('schedule.repeat_dialog.end_never')" :value="REPEAT_END.NEVER" />
          <div class="flex items-center gap-2">
            <Radio v-model="form.endType" :name="`end-type__${id}`" :label="t('schedule.repeat_dialog.end_count')" :value="REPEAT_END.COUNT" class="shrink-0" />
            <Select
              v-model="form.count"
              class="w-24"
              :disabled="form.endType !== REPEAT_END.COUNT"
              :aria-label="t('schedule.repeat_dialog.end_count')"
              :items="repeatIntervalOptions"
              item-label="label"
              item-value="value"
            />
            <span>{{ t('schedule.repeat_dialog.end_count_suffix', {}, form.count) }}</span>
          </div>
          <div class="flex items-center gap-2">
            <Radio v-model="form.endType" :name="`end-type__${id}`" :label="t('schedule.repeat_dialog.end_until')" :value="REPEAT_END.UNTIL" class="shrink-0" />
            <DatePicker
              v-model="untilDate"
              :min-date="start.toDate()"
              :disabled="form.endType !== REPEAT_END.UNTIL"
              :aria-label="t('schedule.repeat_dialog.end_until')"
            />
          </div>
        </div>
      </div>
      <!-- summary -->
      <div class="flex flex-col gap-1">
        <Label>{{ t('schedule.repeat_dialog.summary') }}</Label>
        <p>{{ description }}</p>
      </div>
    </div>
    <!-- actions -->
    <div class="flex justify-between gap-2 border-t border-elevated p-4">
      <button
        type="button"
        class="btn btn-text min-w-btn"
        @click="setClose();"
      >
        {{ t('schedule.cancel') }}
      </button>
      <button
        type="button"
        class="btn btn-primary min-w-btn"
        @click="onClickSubmit"
      >
        {{ t('schedule.repeat_dialog.apply') }}
      </button>
    </div>
  </Dialog>
</template>
