<script setup lang="ts" generic="M extends CalendarMode = 'single'">
import type { CalendarLabels, CalendarMode, UseCalendarOptions } from './useCalendar'
import type { CalendarPeriod, WeekStartsOn } from './utils'
import { defaults } from 'lodash-es'
import CalendarDayGrid from './CalendarDayGrid.vue'
import CalendarHeader from './CalendarHeader.vue'
import CalendarPanel from './CalendarPanel.vue'
import { provideCalendarContext } from './context'
import { useCalendar } from './useCalendar'

/** What `v-model` carries. `mode` is a string prop, so no Boolean-casting trap — see ADR-0006. */
type CalendarModel<Mode extends CalendarMode> = Mode extends 'multiple' ? Date[] : MaybeNull<Date>

const props = withDefaults(defineProps<{
  /** `'single' | 'multiple'`. Widens to `'range'` later without breaking call sites. */
  mode?: M
  /**
   * The unit one selection covers. Changes what `v-model` means — the value is always
   * `startOf(period)` — and which view commits. See ADR-0008.
   */
  period?: CalendarPeriod
  /**
   * The Date the calendar is scrolled to. Omit it and Calendar owns it; pass
   * `v-model:visibleDate` and the parent does. A model value from outside then no longer moves
   * the grid. Not named `visibleMonth`: the paging unit is a month, a year or twelve years
   * depending on the view.
   */
  visibleDate?: Date
  /** BCP 47 tag. Defaults to the locale of vue-i18n. */
  locale?: string
  weekStartsOn?: WeekStartsOn
  /** Always draw 6 rows, so the grid does not change height as you page. */
  fixedWeeks?: boolean
  /**
   * Let the body shrink to whatever view is showing, instead of holding the day grid's
   * height. Opting in accepts a jump on drill-down: a month panel is 4 rows, not 6.
   */
  autoHeight?: boolean
  showWeekNumbers?: boolean
  /** Single mode only: re-clicking the selected day clears it instead of doing nothing. */
  deselectable?: boolean
  disabled?: boolean
  /** Inclusive, compared at day granularity — the time component is ignored. */
  minDate?: Date
  maxDate?: Date
  /** Navigable and announced, but not selectable. Struck through. */
  isDateUnavailable?: (date: Date) => boolean
  /** Replaces the translated texts one by one. */
  labels?: Partial<CalendarLabels>
}>(), {
  period: 'date',
  weekStartsOn: 0,
  fixedWeeks: true,
  autoHeight: false,
  showWeekNumbers: false,
  deselectable: false,
  disabled: false,
})

const emit = defineEmits<{
  'update:visibleDate': [value: Date]
  /**
   * The user picked a cell, and its period is Selected after the pick. It fires also when
   * the model does not change, such as a second click on the Selected day. It does not fire
   * when the pick removes a value. A single-mode wrapper closes on this event.
   */
  'select': [value: Date]
}>()

const model = defineModel<CalendarModel<M>>()

const { t, locale: i18nLocale } = useI18n()
const locale = computed(() => props.locale ?? i18nLocale.value)

// `defaults` and not a spread: an override that is `undefined` must leave the translated text.
const labels = computed<CalendarLabels>(() => defaults({ ...props.labels }, {
  previousMonth: t('calendar.previous_month'),
  nextMonth: t('calendar.next_month'),
  previousYear: t('calendar.previous_year'),
  nextYear: t('calendar.next_year'),
  previousYears: t('calendar.previous_years'),
  nextYears: t('calendar.next_years'),
  chooseMonth: t('calendar.choose_month'),
  chooseQuarter: t('calendar.choose_quarter'),
  chooseYear: t('calendar.choose_year'),
  weekColumn: t('calendar.week'),
  quarters: [1, 2, 3, 4].map(no => t('datepicker.quarter_no', { no })) as CalendarLabels['quarters'],
  selected: t('calendar.selected'),
  unavailable: t('calendar.unavailable'),
}))

const bodyRef = useTemplateRef<HTMLElement>('bodyRef')

const calendar = useCalendar({
  props,
  model: model as UseCalendarOptions['model'],
  locale,
  labels,
  body: bodyRef,
  onVisibleDateChange: value => emit('update:visibleDate', value),
  onSelect: value => emit('select', value),
})

provideCalendarContext(calendar)

/** The `1.25rem` is the weekday header row. */
const bodyStyle = computed(() => props.autoHeight
  ? undefined
  : { minHeight: `calc(${calendar.dayRowCount.value} * var(--calendar-cell) + 1.25rem)` })

defineExpose({
  /**
   * Moves focus to the tab stop: the selected day, else today, else the first day in bounds. A
   * popover wrapper calls this when the user asks to enter the grid. The Calendar never takes
   * focus by itself; see DESIGN.md, "Handing focus to a popover wrapper".
   */
  focus: calendar.focusTabStop,
})
</script>

<template>
  <div
    class="calendar"
    :data-disabled="disabled || undefined"
    :style="{ '--calendar-week-column': showWeekNumbers ? '2rem' : '0rem' }"
    @keydown="calendar.handleKeydown"
  >
    <CalendarHeader />

    <!--
      Views swap in place, not in a popover, so the size of the body is the Calendar's own
      problem. The width is always pinned, and the height is pinned to the rows of the day grid.
      See DESIGN.md, "Views swap in place".
    -->
    <div ref="bodyRef" class="calendar-body" :style="bodyStyle">
      <CalendarDayGrid v-if="calendar.view.value === 'date'">
        <template #day="slotProps">
          <slot name="day" v-bind="slotProps" />
        </template>
        <template #weekday="slotProps">
          <slot name="weekday" v-bind="slotProps" />
        </template>
      </CalendarDayGrid>
      <CalendarPanel v-else />
    </div>
  </div>
</template>

<style scoped>
@reference "#main.css";

/*
  One cell size drives everything: the day grid's column width, the button inside it, the
  pinned body width and the pinned body height. Change `--calendar-cell` and they stay in
  step, which is what makes the component fit a container it was not designed for.
  `--calendar-cell-gap` is the breathing room between adjacent buttons.
*/
.calendar {
  --calendar-cell: 2.5rem;
  --calendar-cell-gap: 0.5rem;
  --calendar-week-column: 0rem;

  /*
    Type scales with the grid, so narrowing the calendar does not leave 14px labels fighting
    for room in a 34px column — which is what pushed the header's nav buttons out of the box
    the first time this was fitted to a sidebar. The ratio lands on exactly 14px at the
    default 2.5rem cell and exactly 12px at the width a 272px sidebar allows.

    It is a token rather than a `text-sm` utility because a scoped `.calendar` rule outranks
    a `text-xs` class on the same element, so the obvious consumer override silently loses.
    Override `--calendar-font-size` to break the ratio.
  */
  --calendar-font-size: calc(var(--calendar-cell) * 0.35);

  font-size: var(--calendar-font-size);

  @apply inline-block rounded-lg p-3 text-default select-none;

  &[data-disabled] {
    opacity: var(--opacity-disabled);
  }
}

.calendar-body {
  min-width: calc(7 * var(--calendar-cell) + var(--calendar-week-column));
}
</style>
