<script setup lang="ts">
import { injectCalendarContext } from './context'
import { PAGE_MONTHS } from './utils'

const calendar = injectCalendarContext()

/** The paging buttons on each side, in visual order. Only the day grid has two. */
const steps = computed(() => {
  const labels = calendar.labels.value
  if (calendar.view.value === 'date') {
    return {
      back: [
        { icon: 'ph:caret-double-left', label: labels.previousYear, months: -12 },
        { icon: 'ph:caret-left', label: labels.previousMonth, months: -1 },
      ],
      forward: [
        { icon: 'ph:caret-right', label: labels.nextMonth, months: 1 },
        { icon: 'ph:caret-double-right', label: labels.nextYear, months: 12 },
      ],
    }
  }
  const isYears = calendar.view.value === 'year'
  const months = PAGE_MONTHS[calendar.view.value]
  return {
    back: [{ icon: 'ph:caret-left', label: isYears ? labels.previousYears : labels.previousYear, months: -months }],
    forward: [{ icon: 'ph:caret-right', label: isYears ? labels.nextYears : labels.nextYear, months }],
  }
})

/** The panel that a part of the heading opens. A part without one is text. */
const panels = computed<Record<string, { view: 'month' | 'year', label: string } | undefined>>(() => ({
  month: { view: 'month', label: calendar.labels.value.chooseMonth },
  year: { view: 'year', label: calendar.labels.value.chooseYear },
}))
</script>

<template>
  <div class="relative mb-2 flex items-center justify-between gap-1">
    <!-- back -->
    <div class="flex items-center">
      <!--
        `aria-disabled` at a bound and not `disabled`: the user reaches the bound with this
        button, and a button that becomes disabled drops its focus to the page.
      -->
      <button
        v-for="step in steps.back" :key="step.months"
        type="button" class="calendar-nav" :aria-label="step.label"
        :disabled="calendar.props.disabled" :aria-disabled="!calendar.canPageBack.value || undefined"
        @click="calendar.pageBy(step.months)"
      >
        <Icon :name="step.icon" />
      </button>
    </div>

    <!-- headings -->
    <!--
      Text and not buttons: a month from a panel could only replace the first of the months. The
      grids and the live region already have these names.
    -->
    <div v-if="calendar.headings.value.length > 1" class="calendar-headings" aria-hidden="true">
      <span v-for="{ text } in calendar.headings.value" :key="text">{{ text }}</span>
    </div>

    <!-- heading -->
    <div v-else class="flex items-center text-sm font-medium">
      <template v-for="(part, index) in calendar.headings.value[0]!.parts" :key="index">
        <!-- The name starts with the visible text, so that speech input can use what it shows. -->
        <button
          v-if="panels[part.type]"
          type="button" class="calendar-heading" :aria-label="`${part.value}, ${panels[part.type]!.label}`"
          :disabled="calendar.props.disabled" @click="calendar.setView(panels[part.type]!.view)"
        >
          {{ part.value }}
        </button>
        <!--
          `whitespace-pre` keeps English's separating space, which flex would otherwise
          collapse. Japanese's literals (年, 月) must sit flush against their numbers, so
          the row carries no gap and the buttons only minimal padding.
        -->
        <span v-else aria-hidden="true" class="whitespace-pre">{{ part.value }}</span>
      </template>
    </div>

    <!-- A paging button keeps the focus, so only this tells a screen reader user what it did. -->
    <span class="sr-only" aria-live="polite">{{ calendar.title.value }}</span>

    <!-- forward -->
    <div class="flex items-center">
      <button
        v-for="step in steps.forward" :key="step.months"
        type="button" class="calendar-nav" :aria-label="step.label"
        :disabled="calendar.props.disabled" :aria-disabled="!calendar.canPageForward.value || undefined"
        @click="calendar.pageBy(step.months)"
      >
        <Icon :name="step.icon" />
      </button>
    </div>
  </div>
</template>

<style scoped>
@reference "#main.css";

.calendar-nav {
  @apply flex items-center justify-center rounded-md text-muted;

  /*
    Matches a day cell's button. Hardcoded at `size-8` these four buttons plus the month and
    year labels overflowed a calendar narrowed to fit a sidebar, and `overflow-x-hidden` on
    the container quietly clipped the last one.
  */
  width: calc(var(--calendar-cell) - var(--calendar-cell-gap));
  height: calc(var(--calendar-cell) - var(--calendar-cell-gap));
  @apply outline-offset-1 outline-primary focus-visible:outline-2;
  @apply transition-[color,background-color,scale] duration-150;
  transition-timing-function: ease-out, ease-out, var(--ease-smooth-out);
  @media (hover: hover) and (pointer: fine) {
    &:hover {
      @apply bg-list-item-bg text-bold;
    }
  }

  @media (prefers-reduced-motion: no-preference) {
    &:not(:disabled, [aria-disabled='true']):active {
      scale: 0.92;
    }
  }

  &:disabled,
  &[aria-disabled='true'] {
    @apply cursor-default hover:bg-transparent hover:text-muted;
  }

  /* The buttons change sides in a right-to-left page, so the carets must turn too. */
  &:dir(rtl) :deep(.iconify) {
    transform: scaleX(-1);
  }
}

/* Over the whole header, so that each heading is in the middle of its own month. */
.calendar-headings {
  @apply pointer-events-none absolute inset-0 grid items-center text-center text-sm font-medium;

  grid-template-columns: repeat(var(--calendar-months), 1fr);
  column-gap: var(--calendar-month-gap);
}

.calendar-heading {
  @apply rounded-md px-0.5 py-1 outline-offset-1 outline-primary focus-visible:outline-2;
  @apply transition-[color,background-color,scale] duration-150;
  transition-timing-function: ease-out, ease-out, var(--ease-smooth-out);
  @media (hover: hover) and (pointer: fine) {
    &:hover {
      @apply bg-list-item-bg;
    }
  }

  @media (prefers-reduced-motion: no-preference) {
    &:not(:disabled):active {
      scale: 0.97;
    }
  }

  &:disabled {
    @apply cursor-default hover:bg-transparent;
  }
}
</style>
