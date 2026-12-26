<script setup lang="ts">
import CalendarCell from './CalendarCell.vue'
import { injectCalendarContext } from './context'

const calendar = injectCalendarContext()
</script>

<template>
  <table v-bind="calendar.gridAttrs.value" class="table-fixed border-collapse">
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
      <tr v-for="row in calendar.rows.value" :key="row.key" role="row">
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
          v-for="cell in row.cells"
          :key="cell.key"
          role="gridcell"
          :aria-selected="calendar.selectedKeys.value.has(cell.key) || undefined"
          class="p-0 text-center"
        >
          <CalendarCell :cell>
            <template #default="slotProps">
              <slot name="day" v-bind="slotProps" />
            </template>
          </CalendarCell>
        </td>
      </tr>
    </tbody>
  </table>
</template>
