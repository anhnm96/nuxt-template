<script setup lang="ts">
import type useDayIndexGestures from '../../composables/useDayIndexGestures'
import type { TooltipRegion } from '../../utils'
import type { MonthBar, RowSpan } from '../../utils/month'
import type { ScheduleEventUI } from '~/services/schedule'
import { columnSpanStyle } from '../../utils'
import { DAYS_PER_WEEK, overflowCounters } from '../../utils/month'
import MonthEventBar from './MonthEventBar.vue'

const props = defineProps<{
  rowIndex: number
  /** This row's committed bars, already lane-packed. */
  bars: MonthBar[]
  /** Lanes the row has room to draw; the rest are counted behind `+N more`. */
  visibleLanes: number
  /** Height of one lane including its gap, in px. */
  laneHeight: number
  /** Space reserved at the top of the row for the day numbers, in px. */
  dateRowHeight: number
  gestures: ReturnType<typeof useDayIndexGestures<ScheduleEventUI>>
  /** Id of the event being dragged, or null. A primitive, so an unchanged
    * drag state does not re-render the row. */
  dragTargetId: string | null
  /** This row's slice of an in-flight move or resize, drawn above the ghosts. */
  previewSpan: (RowSpan & { event: ScheduleEventUI }) | null
  /** This row's slice of an in-flight drag-to-create. */
  createSpan: RowSpan | null
  /** Key of the bar holding the events layer's tab stop, if it is in this row. */
  tabbableKey: string | null
  /** Events hidden behind the lane cap, per column. */
  hiddenPerColumn: number[]
  /** This row's band, which its tooltips open outside of. */
  tooltipRegion?: TooltipRegion
}>()

const emit = defineEmits<{
  /** Asks the view to open a day's full list, anchored to this counter. */
  showDay: [index: number, reference: HTMLElement]
}>()

function spanStyle(span: { startCol: number, endCol: number }, lane: number) {
  return {
    ...columnSpanStyle(span.startCol, span.endCol, DAYS_PER_WEEK),
    top: `${props.dateRowHeight + lane * props.laneHeight}px`,
    height: `${props.laneHeight - 2}px`,
  }
}

/*
 * Geometry is resolved here rather than in the template.
 *
 * `spanStyle` called inside the `v-for` would rebuild every bar's style object
 * on each render, and a fresh object changes the child's prop identity — so a
 * render caused by something else entirely re-renders all of them.
 *
 * `dragTargetId` is deliberately not read here. It would make a drag starting
 * or ending rebuild every style in the row, which is the same churn by another
 * route; the template compares it per bar instead, which allocates nothing.
 */
const visibleBars = computed(() =>
  props.bars
    .filter(bar => bar.lane < props.visibleLanes)
    .map(bar => ({ bar, style: spanStyle(bar, bar.lane) })))

/**
 * Columns with events behind the cap, each with the geometry it draws at.
 *
 * Built here rather than filtered in the template: a counter reading "+0 more"
 * stays in the accessibility tree even when `v-show` hides it, so a screen
 * reader meets one in every empty cell. The counter sits under the last lane
 * the row has room to draw.
 */
const counters = computed(() =>
  overflowCounters(props.hiddenPerColumn, props.rowIndex).map(counter => ({
    ...counter,
    style: {
      ...columnSpanStyle(counter.column, counter.column, DAYS_PER_WEEK),
      top: `${props.dateRowHeight + props.visibleLanes * props.laneHeight}px`,
    },
  })))

const { t } = useI18n()
</script>

<template>
  <div class="pointer-events-none relative">
    <MonthEventBar
      v-for="{ bar, style } in visibleBars"
      :key="bar.key"
      :data-bar-key="bar.key"
      :data-event-id="bar.event.id"
      class="pointer-events-auto"
      :bar="bar"
      :bar-style="style"
      :dragging="gestures.isDragging.value"
      :drag-target="bar.event.id === dragTargetId"
      :tabbable="bar.key === tabbableKey"
      :tooltip-region="tooltipRegion"
      @move="gestures.startMove($event, bar.event, bar.eventStartIndex, bar.eventEndIndex, bar.fullyVisible)"
      @resize="(nativeEvent, edge) => gestures.startResize(nativeEvent, bar.event, edge, bar.eventStartIndex, bar.eventEndIndex)"
      @edit="gestures.onEventClick(bar.event)"
    />

    <!-- In-flight move or resize. Drawn in lane 0 and lifted above the row: its
      real lane is unknowable while it travels, because the row it is crossing
      into has its own packing, and re-packing on every pointer move would make
      the bar jump between lanes under the cursor. -->
    <div
      v-if="previewSpan"
      class="month-event month-event--bar pointer-events-none absolute z-30 flex items-center truncate rounded-md px-1.5 text-xs font-medium shadow-lg"
      :style="[spanStyle(previewSpan, 0), { '--event-color': previewSpan.event.color }]"
    >
      <span class="truncate">{{ previewSpan.event.title }}</span>
    </div>

    <!--
      Overflow counters live in the events layer rather than in the cells, so
      they join the roving order the bars already use. Were they outside it, an
      event hidden behind the cap would be unreachable by keyboard: it is not
      rendered at all, so nothing else can focus it.
    -->
    <button
      v-for="counter in counters"
      :key="counter.column"
      type="button"
      class="month-more pointer-events-auto absolute truncate rounded px-1 text-left text-[10px] leading-4 text-muted hover:text-default"
      :data-bar-key="counter.key"
      :style="counter.style"
      :tabindex="counter.key === tabbableKey ? 0 : -1"
      @pointerdown.stop
      @dblclick.stop
      @click.stop="emit('showDay', counter.index, $event.currentTarget as HTMLElement)"
    >
      {{ t('schedule.month.more', { count: counter.count }) }}
    </button>

    <!-- Drag-to-create selection -->
    <div
      v-if="createSpan"
      class="pointer-events-none absolute rounded-md border border-dashed border-primary bg-primary/15"
      :style="spanStyle(createSpan, 0)"
    />
  </div>
</template>

<style scoped>
/* Repeated rather than imported: scoped styles do not cross components, and the
  preview is a plain div here rather than a MonthEventBar. See WeekEventBlock
  for why both mixes end on a `light-dark()` token. */
.month-event--bar {
  background: color-mix(in oklch, var(--event-color) 20%, var(--color-surface));
  color: color-mix(in oklch, var(--event-color) 50%, var(--color-surface-inverted));
}
</style>
