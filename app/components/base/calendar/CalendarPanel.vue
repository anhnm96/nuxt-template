<script setup lang="ts">
import type { CalendarGridRow } from './useCalendar'
import CalendarCell from './CalendarCell.vue'
import { injectCalendarContext } from './context'
import { COLUMNS } from './utils'

defineProps<{ rows: CalendarGridRow[] }>()

const calendar = injectCalendarContext()
</script>

<template>
  <!-- The panel is not a table, so the rows need a role: a `gridcell` must be inside a `row`. -->
  <div class="grid gap-1">
    <div
      v-for="row in rows" :key="row.key" role="row" class="grid gap-1"
      :style="{ gridTemplateColumns: `repeat(${COLUMNS[calendar.view.value]}, minmax(0, 1fr))` }"
    >
      <CalendarCell v-for="cell in row.cells" :key="cell!.key" :cell="cell!" />
    </div>
  </div>
</template>
