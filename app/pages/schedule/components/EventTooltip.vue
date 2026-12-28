<script setup lang="ts">
import type { VirtualElement } from '@floating-ui/vue'
import type { TooltipRegion } from '../utils'
import type { ScheduleEventUI } from '~/services/schedule'
import dayjs from 'dayjs/esm'
import duration from 'dayjs/esm/plugin/duration'
import relativeTime from 'dayjs/esm/plugin/relativeTime'

/** Hover tooltip for a schedule event, shared between the week grid, the month view and the timeline view. */
const props = withDefaults(defineProps<{
  event: ScheduleEventUI
  // Suppress the tooltip while dragging/creating/resizing.
  dragging?: boolean
  // Direction the tooltip opens toward (defaults to right).
  placement?: Position
  /**
   * A band of the grid the event sits in. The tooltip then ignores `placement`. It
   * opens outside the band, toward `region.placement`, so it never covers the other
   * events the band holds.
   */
  region?: TooltipRegion
}>(), {
  placement: 'right',
})

/**
 * The Reference takes the axis it opens along from the band, and the other axis from
 * the event. The hover bridge then spans only the gap outside the band. A bridge across
 * the band would catch the pointer before it reaches the other events the band holds.
 */
const regionReference = computed(() => {
  const { region } = props
  if (!region) return undefined
  const horizontal = region.placement === 'left' || region.placement === 'right'
  return (anchor: HTMLElement): VirtualElement => ({
    contextElement: anchor,
    getBoundingClientRect() {
      const event = anchor.getBoundingClientRect()
      const box = region.box() ?? event
      return horizontal
        ? DOMRect.fromRect({ x: box.x, width: box.width, y: event.y, height: event.height })
        : DOMRect.fromRect({ x: event.x, width: event.width, y: box.y, height: box.height })
    },
  })
})

// `humanize()` (all-day durations) needs both plugins.
dayjs.extend(duration)
dayjs.extend(relativeTime)

function getDuration(start: number, end: number, isAllday: boolean) {
  const diff = dayjs.duration(dayjs(end).diff(dayjs(start)))
  return diff.humanize()
  // if (isAllday) return diff.humanize()
  // let res = ''
  // if (diff.days() > 0) res += `${diff.days()}days`
  // if (diff.hours() > 0) res += `${diff.hours()}hours`
  // if (diff.minutes() > 0) res += `${diff.minutes()}minutes`
  // return res
}
</script>

<template>
  <Tooltip
    :disabled="dragging"
    :placement="region?.placement ?? placement"
    :reference="regionReference"
    class="min-w-60"
    group="schedule-event"
    :style="{ '--event-color': event.color, 'maxWidth': 'min(360px, calc(100vw - 2rem))' }"
  >
    <!-- header -->
    <div class="flex gap-2">
      <span class="h-8 w-1 rounded-full bg-(--event-color) forced-color-adjust-none" />
      <div class="flex flex-col">
        <span class="text-truncate text-base leading-tight font-semibold">{{ event.title }}</span>
        <span class="text-xs leading-tight font-medium text-muted">{{ event.calendarTitle }}</span>
      </div>
    </div>
    <!-- body -->
    <div class="mt-4 flex max-h-64 flex-col gap-2 overflow-y-auto py-0.5">
      <!-- time -->
      <div v-if="event.timed && dayjs(event.start).isSame(dayjs(event.end), 'day')" class="flex items-start gap-2 leading-tight">
        <Icon class="translate-y-px" size="12" style="color: var(--event-color)" name="mdi:clock-time-seven-outline" />
        <span>{{ dayjs(event.start).format('HH:mm') }} ~ {{ dayjs(event.end).format('HH:mm') }}</span>
      </div>
      <!-- date -->
      <div class="flex items-start gap-2 leading-tight">
        <Icon class="translate-y-px" size="12" style="color: var(--event-color)" name="mdi:calendar-blank-outline" />
        <span v-if="dayjs(event.start).isSame(dayjs(event.end), 'day')">{{ dayjs(event.start).format('MMM D (ddd)') }}</span>
        <span v-else>
          <template v-if="!event.timed">{{ dayjs(event.start).format('MMM D (ddd)') }} ~ {{ dayjs(event.end).format('MMM D (ddd)') }}</template>
          <template v-else>{{ dayjs(event.start).format('MMM D (ddd) HH:mm') }} ~<br>{{ dayjs(event.end).format('MMM D (ddd) HH:mm') }}</template>
        </span>
      </div>
      <!-- duration -->
      <div class="flex items-start gap-2 leading-tight">
        <Icon class="translate-y-px" size="12" style="color: var(--event-color)" name="mdi:alarm" />
        <span class="first-letter:uppercase">{{ getDuration(event.start, event.end, !event.timed) }}</span>
      </div>
      <!-- calendar name -->
      <div class="flex items-start gap-2 leading-tight">
        <Icon class="translate-y-px" size="12" style="color: var(--event-color)" name="mdi:calendar-account-outline" />
        <span>{{ event.calendarTitle }}</span>
      </div>
    </div>
  </Tooltip>
</template>
