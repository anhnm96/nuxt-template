<script setup lang="ts">
import type { CalendarGridRow } from './useCalendar'
import CalendarCell from './CalendarCell.vue'
import { injectCalendarContext } from './context'

defineProps<{ rows: CalendarGridRow[] }>()

const calendar = injectCalendarContext()
</script>

<template>
  <table class="table-fixed border-collapse">
    <thead>
      <tr role="row">
        <!-- Named so the week column is not announced as an unlabelled column. -->
        <th
          v-if="calendar.props.showWeekNumbers"
          scope="col"
          role="columnheader"
          :style="{ width: 'var(--calendar-week-column)' }"
        >
          <span class="sr-only">{{ calendar.labels.value.weekColumn }}</span>
        </th>
        <th
          v-for="weekday in calendar.weekdays.value"
          :key="weekday.long"
          scope="col"
          role="columnheader"
          :style="{ width: 'var(--calendar-cell)' }"
          class="pb-1 text-xs font-medium text-muted"
        >
          <!--
            A real wrapper element, not `Slot`: `Slot` merges attributes onto its child's
            root element, and the documented override (`{{ short }}`) renders a bare text
            node with no element to merge onto — so `aria-hidden` silently vanished and the
            override was announced alongside the long name below.
          -->
          <span aria-hidden="true">
            <slot name="weekday" v-bind="weekday">{{ weekday.narrow }}</slot>
          </span>
          <span class="sr-only">{{ weekday.long }}</span>
        </th>
      </tr>
    </thead>
    <tbody>
      <tr v-for="row in rows" :key="row.key" role="row">
        <th
          v-if="row.weekNumber !== null"
          scope="row"
          role="rowheader"
          class="text-xs font-normal text-muted"
        >
          {{ row.weekNumber }}
        </th>
        <!-- `aria-selected` is invalid on a button, so it is on the cell around it. -->
        <td
          v-for="(cell, column) in row.cells"
          :key="column"
          role="gridcell"
          :aria-selected="(cell && calendar.isSelected(cell.key)) || undefined"
          class="calendar-day relative p-0 text-center"
          :class="{ 'is-first': !row.cells[column - 1], 'is-last': !row.cells[column + 1] }"
        >
          <CalendarCell v-if="cell" :cell>
            <template #default="slotProps">
              <slot name="day" v-bind="slotProps" />
            </template>
          </CalendarCell>
        </td>
      </tr>
    </tbody>
  </table>
</template>

<style scoped>
/*
  The band of a Date Range is behind the buttons and fills the whole column, so it is on the `td`. It
  reads the state from the button with `:has()`: the pointer then renders the cells that it changes,
  and not this table.
*/
.calendar-day:has(> [data-range])::before {
  content: '';
  position: absolute;
  inset-block: calc(var(--calendar-cell-gap) / 2);
  inset-inline: 0;
  background: var(--calendar-range);
}

/*
  `is-first` and `is-last` are where a row or a month interrupts the band. No band beside a lone day,
  and no stub of one between an end and such a place.
*/
.calendar-day:has(> [data-range='single'])::before,
.calendar-day.is-last:has(> [data-range='start'])::before,
.calendar-day.is-first:has(> [data-range='end'])::before {
  content: none;
}

.calendar-day:has(> [data-range='start'])::before {
  inset-inline-start: 50%;
}

.calendar-day:has(> [data-range='end'])::before {
  inset-inline-end: 50%;
}

.calendar-day:has(> [data-preview])::before {
  opacity: 0.6;
}

.calendar-day.is-first::before {
  border-start-start-radius: 0.375rem;
  border-end-start-radius: 0.375rem;
}

.calendar-day.is-last::before {
  border-start-end-radius: 0.375rem;
  border-end-end-radius: 0.375rem;
}
</style>
