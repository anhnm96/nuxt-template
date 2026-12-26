<script setup lang="ts">
import type { CalendarDay, CalendarGridCell } from './useCalendar'
import { injectCalendarContext } from './context'

const props = defineProps<{ cell: CalendarGridCell }>()

const calendar = injectCalendarContext()

// Computed booleans, so an arrow key or a pick renders only the cells whose result changes.
const isSelected = computed(() => calendar.selectedKeys.value.has(props.cell.key))
const isCurrent = computed(() => calendar.currentKey.value === props.cell.key)
const isTabbable = computed(() => calendar.tabStop.value === props.cell.key)

const isDay = computed(() => calendar.view.value === 'date')

/** In the day grid, focus is on a button inside the `gridcell`, so the name also has the state. */
const label = computed(() => {
  const { name, isUnavailable } = props.cell
  if (!isDay.value) return name
  const { selected, unavailable } = calendar.labels.value
  return [name, isSelected.value && selected, isUnavailable && unavailable].filter(Boolean).join(', ')
})

const day = computed<CalendarDay>(() => {
  const { date, isOutside, isToday, isDisabled, isUnavailable } = props.cell
  return {
    date,
    dayOfMonth: date.getDate(),
    isOutside,
    isToday,
    isSelected: isSelected.value,
    isDisabled,
    isUnavailable,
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
      terminal view       data-selected / data-today / data-unavailable
    Because they cannot co-occur, bold-primary can serve Current and Today without ambiguity.
  -->
  <button
    type="button"
    class="calendar-cell"
    :class="isDay ? 'is-day' : 'is-period'"
    :role="isDay ? undefined : 'gridcell'"
    :disabled="cell.isDisabled"
    :aria-disabled="cell.isUnavailable || undefined"
    :aria-label="label"
    :aria-selected="(!isDay && (isSelected || isCurrent)) || undefined"
    :aria-current="cell.isToday ? 'date' : undefined"
    :tabindex="isTabbable ? 0 : -1"
    :data-selected="isSelected || undefined"
    :data-current="isCurrent || undefined"
    :data-today="cell.isToday || undefined"
    :data-outside="cell.isOutside || undefined"
    :data-unavailable="cell.isUnavailable || undefined"
    @click="handleClick"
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
  ring = Selected · bold+primary = Today or Current · focus halo = Active · opacity = Outside
  muted + dead hover = Disabled · strikethrough = Unavailable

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

  /* The ring is a shadow, and forced colors, such as a Windows contrast theme, remove each shadow. */
  &[data-selected] {
    @apply text-primary ring-1 ring-primary forced-colors:system-outline;
  }

  &[data-unavailable] {
    @apply cursor-default text-muted line-through;
  }

  &:disabled {
    @apply cursor-default text-muted opacity-100 hover:bg-transparent;
  }

  /* A value we refuse to strip (ADR-0007) can be selected and out of bounds at once. */
  &:disabled[data-selected] {
    @apply text-muted ring-muted;
  }

  /* A high-contrast theme removes `box-shadow`, and with it the ring of Selected. */
  @media (forced-colors: active) {
    &[data-selected] {
      border: 2px solid Highlight;
    }

    &:disabled[data-selected] {
      border-color: GrayText;
    }
  }
}
</style>
