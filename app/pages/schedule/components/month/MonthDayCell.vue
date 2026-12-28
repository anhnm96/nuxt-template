<script setup lang="ts">
import type { MonthDay } from '../../utils/month'

const props = defineProps<{
  day: MonthDay
  /** This cell is the cells layer's single tab stop. */
  tabbable: boolean
  /** Space reserved at the top of the cell for the day number, in px. */
  dateRowHeight: number
}>()

const emit = defineEmits<{
  /** The day number was clicked; the view opens this day on its own. */
  openDay: []
}>()

const { t } = useI18n()

/**
 * Both gestures are named, and so is the keyboard route to the Day view: the
 * day number is not focusable — it would make a third tab stop in every one of
 * the 42 cells — so the shortcut is the only way a keyboard user finds it.
 */
const ariaLabel = computed(() =>
  t('schedule.month.cell_label', { date: props.day.dayjs.format('dddd D MMMM') }))
</script>

<template>
  <div
    role="gridcell"
    :data-slot="day.index"
    :tabindex="tabbable ? 0 : -1"
    :aria-label="ariaLabel"
    :aria-current="day.isToday ? 'date' : undefined"
    :title="t('schedule.create_hint')"
    class="month-cell relative cursor-cell border-t border-l border-elevated transition-colors focus-visible:bg-primary/10"
    :class="day.inMonth ? 'bg-surface' : 'bg-abg/60'"
  >
    <!-- date -->
    <div class="flex justify-end px-1" :style="{ height: `${dateRowHeight}px` }">
      <!--
        A span, not a button: a focusable control here would be a third tab stop
        in every cell. Pointer users click it; keyboard users press Shift+Enter
        on the cell, which the label above states.
      -->
      <span
        class="month-cell__date mt-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-xs leading-none"
        :class="[
          day.isToday ? 'bg-primary font-semibold text-white forced-colors:system-highlight' : 'hover:bg-elevated',
          day.inMonth ? '' : 'text-muted',
        ]"
        @pointerdown.stop
        @dblclick.stop
        @click.stop="emit('openDay')"
      >{{ day.label }}</span>
    </div>
  </div>
</template>

<style scoped>
.month-cell__date {
  cursor: pointer;
}
</style>
