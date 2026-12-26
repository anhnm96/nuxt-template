<script setup lang="ts">
import CalendarCell from './CalendarCell.vue'
import { injectCalendarContext } from './context'
import { COLUMNS } from './utils'

const calendar = injectCalendarContext()
</script>

<template>
  <!-- The panel is not a table, so the rows need a role: a `gridcell` must be inside a `row`. -->
  <div v-bind="calendar.gridAttrs.value" class="grid gap-1">
    <div
      v-for="row in calendar.rows.value" :key="row.key" role="row" class="grid gap-1"
      :style="{ gridTemplateColumns: `repeat(${COLUMNS[calendar.view.value]}, minmax(0, 1fr))` }"
    >
      <CalendarCell v-for="cell in row.cells" :key="cell.key" :cell />
    </div>
  </div>
</template>
