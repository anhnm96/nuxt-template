<script setup lang="ts">
import type { StyleValue } from 'vue'
import type { TooltipRegion } from '../../utils'
import type { MonthBar } from '../../utils/month'
import dayjs from 'dayjs/esm'
import { formatDayLabel } from '../../utils'
import { lastCoveredDay } from '../../utils/week'
import EventTooltip from '../EventTooltip.vue'

const props = defineProps<{
  bar: MonthBar
  /** Geometry (left/width/top/height) computed by the row. */
  barStyle: StyleValue
  /** Any gesture is in flight — suppresses the hover tooltip. */
  dragging?: boolean
  /**
   * This bar is the one being dragged: it is ringed, and ghosted in place
   * while the preview travels. Both marks answer the same question, so the
   * row states it once and the bar draws both.
   */
  dragTarget?: boolean
  /** This bar is the events layer's single tab stop. */
  tabbable?: boolean
  /**
   * Drawn for reading only, with no gestures wired to it. The resize handles
   * are left out: they swallow the clicks that land on them, so rendering one
   * nothing listens to makes a dead strip at each end of the bar.
   */
  readOnly?: boolean
  /**
   * The band the tooltip opens outside of: this bar's week row, or the day popover.
   * Absent in a grid too small to have an outside, where `placement` stands in.
   */
  tooltipRegion?: TooltipRegion
}>()

const emit = defineEmits<{
  move: [event: PointerEvent]
  resize: [event: PointerEvent, edge: 'start' | 'end']
  edit: []
}>()

const event = computed(() => props.bar.event)

/** Shown only on a moment, where the start time is the whole point. */
const timeLabel = computed(() => dayjs(event.value.start).format('HH:mm'))

const { t } = useI18n()
const ariaLabel = computed(() => {
  const from = formatDayLabel(event.value.start)
  // The same last day the layout draws to, not the raw end: a timed end is
  // exclusive, so one landing on midnight belongs to the day before. Reading
  // `event.end` here would name a day the bar visibly does not cover.
  const to = formatDayLabel(lastCoveredDay(event.value).valueOf())
  if (!props.bar.spanning) {
    return `${event.value.title}, ${from} ${timeLabel.value}`
  }
  const kind = t(props.bar.promoted ? 'schedule.long_event' : 'schedule.all_day_event')
  return t('schedule.all_day_bar_label', { kind, title: event.value.title, from, to })
})
</script>

<template>
  <!--
    `title=""` is deliberate: the cells underneath carry a "double-click or drag
    to create" tooltip for their empty space, and without a title of its own a
    bar would inherit it — advice that is both wrong here and duplicated by
    EventTooltip.
  -->
  <button
    type="button"
    class="month-event group/bar absolute flex cursor-grab items-center gap-1 truncate rounded-md px-1.5 text-left text-xs select-none"
    :class="[
      bar.spanning ? 'month-event--bar font-medium' : 'month-event--moment',
      bar.continuesBefore ? 'rounded-l-none' : '',
      bar.continuesAfter ? 'rounded-r-none' : '',
      { 'opacity-40 ring-2 ring-primary/70': dragTarget },
    ]"
    :style="[barStyle, { '--event-color': event.color }]"
    :tabindex="tabbable ? 0 : -1"
    :aria-label="ariaLabel"
    title=""
    @dblclick.stop
    @pointerdown.stop="emit('move', $event)"
    @click="emit('edit')"
  >
    <!-- A moment is a point in the day, so it shows a dot and its clock time;
      a bar fills its span instead and needs neither. -->
    <template v-if="!bar.spanning">
      <span class="month-event__dot" />
      <span class="shrink-0 tabular-nums opacity-70">{{ timeLabel }}</span>
    </template>
    <Icon v-else-if="bar.promoted" size="11" class="shrink-0 opacity-70" name="mdi:clock-time-seven-outline" />
    <span class="truncate">{{ event.title }}</span>

    <!-- Handles only on ends that are really the event's own; an end cut by a
      row boundary or by the displayed grid has no date to drag. A moment has
      no visible edges to grab, so it is resized from the dialog instead. -->
    <template v-if="bar.spanning && !readOnly">
      <span
        v-if="!bar.continuesBefore"
        class="resize-handle left-0 cursor-ew-resize"
        @pointerdown.stop="emit('resize', $event, 'start')"
        @click.stop
      />
      <span
        v-if="!bar.continuesAfter"
        class="resize-handle right-0 cursor-ew-resize"
        @pointerdown.stop="emit('resize', $event, 'end')"
        @click.stop
      />
    </template>

    <EventTooltip placement="bottom" :event="event" :dragging="dragging" :region="tooltipRegion" />
  </button>
</template>

<style scoped>
/* The same treatment the week view uses; see WeekEventBlock for why both mixes
  end on a `light-dark()` token and why the text share is 50%. */
.month-event--bar {
  background: color-mix(in oklch, var(--event-color) 20%, var(--color-surface));
  color: color-mix(in oklch, var(--event-color) 50%, var(--color-surface-inverted));
}

/* A moment carries no fill: it marks a point in the day rather than a span, and
  filling it would read as an all-day event an hour long. */
.month-event--moment {
  color: var(--color-text-default);
}

.month-event--moment:hover {
  background: color-mix(in oklch, var(--event-color) 12%, var(--color-surface));
}

.month-event__dot {
  width: 6px;
  height: 6px;
  flex-shrink: 0;
  border-radius: 9999px;
  background: var(--event-color);
}

/* Edge resize handle: hidden until the bar is hovered or focused. */
.resize-handle {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 8px;
  opacity: 0;
  transition: opacity 0.12s ease;
}

.resize-handle::before {
  content: "";
  position: absolute;
  top: 50%;
  left: 50%;
  width: 3px;
  height: 40%;
  transform: translate(-50%, -50%);
  border-radius: 9999px;
  background: var(--event-color);
}

.group\/bar:hover .resize-handle,
.group\/bar:focus-visible .resize-handle {
  opacity: 1;
}
</style>
