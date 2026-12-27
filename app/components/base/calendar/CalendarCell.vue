<script setup lang="ts">
import type { CalendarDay, CalendarGridCell, CalendarRangePosition } from './useCalendar'
import { injectCalendarContext } from './context'

const props = defineProps<{ cell: CalendarGridCell }>()

const calendar = injectCalendarContext()

// Computed booleans, so an arrow key or a pick renders only the cells whose result changes.
const isSelected = computed(() => calendar.isSelected(props.cell.key))
const isCurrent = computed(() => calendar.currentKey.value === props.cell.key)
const isTabbable = computed(() => calendar.tabStop.value === props.cell.key)
const isReplacedEnd = computed(() => calendar.isTerminal.value && calendar.replacedEnd.value === props.cell.key)

const range = computed<CalendarRangePosition | undefined>(() => {
  const { key } = props.cell
  const shown = calendar.shownRange.value
  if (!shown || key < shown.first || key > shown.last) return undefined
  if (shown.first === shown.last) return 'single'
  if (key === shown.first) return 'start'
  return key === shown.last ? 'end' : 'middle'
})
const isPreview = computed(() => calendar.startKey.value !== null && !!range.value)

const isDay = computed(() => calendar.view.value === 'date')

const label = computed(() => {
  const { name } = props.cell
  const { selected, unavailable, rangeStart, rangeEnd } = calendar.labels.value
  // `aria-selected` does not tell an end from a day in the middle. A preview is not an end yet.
  // `isSelected` is first, so that the pointer does not run `describeDate` again for a preview.
  const isStart = isSelected.value && (range.value === 'start' || range.value === 'single')
  const isEnd = (isSelected.value && !isPreview.value && (range.value === 'end' || range.value === 'single'))
    || isReplacedEnd.value
  return [
    name,
    // In the day grid, focus is on a button inside the `gridcell`, so the name also has the state.
    isDay.value && isSelected.value && selected,
    isStart && rangeStart,
    isEnd && rangeEnd,
    isDay.value && props.cell.refusal === 'unavailable' && unavailable,
    // A copy, so that the consumer cannot change the date of the cell.
    calendar.isTerminal.value && calendar.props.describeDate?.(new Date(props.cell.date)),
  ].filter(Boolean).join(', ')
})

const day = computed<CalendarDay>(() => {
  const { date, isOutside, isToday, isDisabled, refusal } = props.cell
  return {
    date,
    dayOfMonth: date.getDate(),
    isOutside,
    isToday,
    isSelected: isSelected.value,
    range: range.value,
    isPreview: isPreview.value,
    isDisabled,
    isUnavailable: refusal === 'unavailable',
    isOutOfReach: refusal === 'out-of-reach',
    isTabbable: isTabbable.value,
    label: label.value,
  }
})

function handleClick(event: MouseEvent) {
  // Safari does not focus a button on a click, and the arrow keys then go nowhere.
  ;(event.currentTarget as HTMLElement).focus({ preventScroll: true })
  calendar.select(props.cell)
}
</script>

<template>
  <!--
    Two vocabularies, never both on one grid:
      navigational panel  data-current  — the period the view below is parked on
      terminal view       data-selected / data-range / data-today / data-unavailable / data-out-of-reach
    Because they cannot co-occur, bold-primary can serve Current and Today without ambiguity.
  -->
  <button
    type="button"
    class="calendar-cell"
    :class="isDay ? 'is-day' : 'is-period'"
    :role="isDay ? undefined : 'gridcell'"
    :disabled="cell.isDisabled"
    :aria-disabled="!!cell.refusal || undefined"
    :aria-label="label"
    :aria-selected="(!isDay && (isSelected || isCurrent)) || undefined"
    :aria-current="cell.isToday ? 'date' : undefined"
    :tabindex="isTabbable ? 0 : -1"
    :data-selected="isSelected || undefined"
    :data-range="range"
    :data-preview="isPreview || undefined"
    :data-current="isCurrent || undefined"
    :data-today="cell.isToday || undefined"
    :data-outside="cell.isOutside || undefined"
    :data-unavailable="cell.refusal === 'unavailable' || undefined"
    :data-out-of-reach="cell.refusal === 'out-of-reach' || undefined"
    @click="handleClick"
    @pointermove="calendar.hovered.value = cell.key"
  >
    <slot :day>
      {{ cell.text }}
    </slot>
  </button>
</template>

<style scoped>
@reference "#main.css";

/*
  One signal per concept (see DESIGN.md):
  ring = Selected · fill = an end of a Date Range · band = between the ends
  bold+primary = Today or Current · focus halo = Active · opacity = Outside
  muted + dead hover = Disabled or Out of Reach · strikethrough = Unavailable

  Outside and Disabled must not look alike — they behave oppositely. The hover response is
  the discriminator: an Outside Day responds, a Disabled Day does not.
*/
.calendar-cell {
  @apply relative flex items-center justify-center;

  /* Named, short, and without the halo. See DESIGN.md, "Hover and press on a cell". */
  transition:
    background-color 120ms ease-out,
    scale 120ms var(--ease-smooth-out);

  @media (hover: hover) and (pointer: fine) {
    &:hover {
      @apply bg-list-item-bg;
    }
  }

  @media (prefers-reduced-motion: no-preference) {
    &:not(:disabled):active {
      scale: var(--press-scale);
    }
  }

  /*
    Every size derives from `--calendar-cell`, never hardcoded. The column is
    `var(--calendar-cell)` wide, so a fixed button size silently overflows its own column the
    moment a consumer narrows the token to fit a sidebar — which is exactly what the token is
    documented for.
  */
  &.is-day {
    --press-scale: 0.92;

    @apply rounded-full;

    width: calc(var(--calendar-cell) - var(--calendar-cell-gap));
    height: calc(var(--calendar-cell) - var(--calendar-cell-gap));
    margin: calc(var(--calendar-cell-gap) / 2);
  }

  &.is-period {
    --press-scale: 0.95;

    @apply rounded-md;

    /* Tracks the day grid's row height, so the views stay visually the same scale. */
    height: var(--calendar-cell);
  }

  /*
    Selected and Active must not look alike, and a solid primary outline *is* what Selected
    looks like. They are separated on three axes at once, so neither reads as the other:

      Selected  1px, full opacity, ON the edge
      Active    2px, translucent, detached from it by a gap

    The gap is what lets a cell that is both show both rings at once — with the ring drawn
    flush, they merge into one thick band and the cell just looks emphatic.

    Drawn on a pseudo-element rather than as `outline-primary/55`. Tailwind's alpha modifier
    resolves to **white** here, because `--color-primary` is a `light-dark()` value that
    `color-mix` cannot take apart. Plain `opacity` works on any colour function. See DESIGN.md,
    "Selected and Active must not look alike".
  */
  &:focus-visible {
    @apply outline-none;
  }

  &:focus-visible::after {
    content: '';

    @apply pointer-events-none absolute -inset-[3px];

    border: 2px solid var(--color-primary);
    border-radius: inherit;
    box-shadow: 0 0 6px 1px var(--color-primary);
    opacity: 0.6;
  }

  &[data-outside] {
    @apply opacity-50;
  }

  &[data-current],
  &[data-today] {
    @apply font-semibold text-primary;
  }

  &[data-selected]:not([data-range]),
  &[data-range='end']:not([data-selected]) {
    @apply text-primary ring-1 ring-primary;
  }

  /* A panel has gaps between its cells, so there the band is on each cell. */
  &.is-period[data-range='middle'] {
    background: var(--calendar-range);
  }

  &[data-selected][data-range]:not([data-range='middle']) {
    @apply bg-primary font-semibold text-surface;
  }

  &[data-unavailable] {
    @apply cursor-default text-muted line-through;
  }

  &[data-out-of-reach]:not([data-selected]) {
    @apply cursor-default text-muted hover:bg-transparent;
  }

  /* `main.css` dims each `aria-disabled` button with this token. A valid end of the selected range is not dim. */
  &[data-out-of-reach][data-selected] {
    --opacity-disabled: 1;
  }

  &:disabled {
    @apply cursor-default text-muted opacity-100 hover:bg-transparent;
  }

  /* A value we refuse to strip (ADR-0007) can be selected and out of bounds at once. */
  &:disabled[data-selected]:not([data-range='middle']) {
    @apply bg-transparent text-muted ring-1 ring-muted;
  }

  /* A high-contrast theme removes `box-shadow`, and with it the ring of Selected. */
  @media (forced-colors: active) {
    &[data-selected] {
      border: 2px solid Highlight;
    }

    &:disabled[data-selected] {
      border-color: GrayText;
    }

    &[data-preview]:not([data-selected]) {
      border: 1px dashed Highlight;
    }
  }
}
</style>
