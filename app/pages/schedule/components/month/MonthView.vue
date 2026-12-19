<script setup lang="ts">
import type { Dayjs } from 'dayjs/esm'
import type { TooltipRegion } from '../../utils'
import type { MonthBar, RowSpan } from '../../utils/month'
import type { ScheduleEventUI } from '~/services/schedule'
import dayjs from 'dayjs/esm'
import PopoverSurface from '~/components/base/popover/PopoverSurface.vue'
import { usePopover } from '~/components/base/popover/usePopover'
import useDayIndexGestures from '../../composables/useDayIndexGestures'
import { describeDayRange, formatDayLabel, tooltipRegions } from '../../utils'
import {
  buildMonthLayout,
  buildMonthWeeks,
  countHiddenPerRow,
  DAYS_PER_WEEK,
  laneCapacity,
  MONTH_DAY_COUNT,
  overflowCounters,
  splitIndexRange,
} from '../../utils/month'
import { lastCoveredDay } from '../../utils/week'
import MonthDayCell from './MonthDayCell.vue'
import MonthEventBar from './MonthEventBar.vue'
import MonthWeekRow from './MonthWeekRow.vue'

const props = defineProps<{
  /** Any day inside the month to show. */
  visibleMonth: Dayjs
  /** Every visible event, already filtered by calendar. */
  events: ScheduleEventUI[]
}>()

const emit = defineEmits<{
  (e: 'editEvent', event: ScheduleEventUI): void
  (e: 'createRange', payload: { start: number, end: number, allDay: boolean }): void
  (e: 'resizeEvent', payload: { event: ScheduleEventUI, start: number, end: number }): void
  /** The day number was activated; the page switches to the Day view. */
  (e: 'openDay', day: Dayjs): void
}>()

/** Height of one lane including the gap below it, in px. */
const LANE_HEIGHT = 20
/** Space at the top of a cell for its day number, in px. */
const DATE_ROW_HEIGHT = 24

const { t } = useI18n()

const cellsEl = useTemplateRef('cellsEl')
const eventsEl = useTemplateRef('eventsEl')

// ─── Layout ────────────────────────────────────────────────────────────────

/*
 * The live clock, so a view left open across midnight stops marking yesterday.
 *
 * Ticked at day resolution, not instant: the whole month rebuilds off `today`,
 * and a timestamp that changes every minute would rebuild it 1439 times for
 * nothing. The same number all day means Vue stops the write at the ref.
 */
const todayStamp = useIntervalValue(() => dayjs().startOf('day').valueOf(), 60_000, 0)
const today = computed(() => dayjs(todayStamp.value || undefined))

const weeks = computed(() => buildMonthWeeks(props.visibleMonth, 1, today.value))
/**
 * Week rows on screen, as a primitive.
 *
 * `weeks` rebuilds on the daily `today` tick as well as on navigation, and almost
 * always to the same count. Anything derived from the count alone reads this, so an
 * identity-only rebuild stops here rather than handing every tooltip a fresh region;
 * `Tooltip` rebuilds its Reference when that prop changes identity.
 */
const weekCount = computed(() => weeks.value.length)
const weekdayLabels = computed(() => weeks.value[0]?.days.map(day => day.dayjs.format('ddd')) ?? [])

const layout = computed(() => buildMonthLayout(props.events, weeks.value))

/**
 * Lanes a row has room for, measured rather than fixed.
 *
 * Six rows share whatever height the container has, so the same month shows
 * three lanes on a laptop and nine on a large monitor; a constant would be
 * wrong at both ends.
 */
const rowHeight = ref(0)
useResizeObserver(cellsEl, ([entry]) => {
  rowHeight.value = (entry?.contentRect.height ?? 0) / weeks.value.length
})
const visibleLanes = computed(() => laneCapacity(rowHeight.value, DATE_ROW_HEIGHT, LANE_HEIGHT))

const hiddenPerRow = computed(() => countHiddenPerRow(layout.value, visibleLanes.value))

/**
 * The band one week row occupies, in viewport coordinates.
 *
 * Arithmetic on the grid box rather than a per-row ref, for the reason
 * `indexFromPoint` below gives: the CSS grid makes every row the same height.
 * The box is read when a tooltip is positioned, so it follows scroll and resize
 * without a second measurement.
 */
function rowBox(row: number) {
  const rect = cellsEl.value?.getBoundingClientRect()
  if (!rect) return undefined
  const height = rect.height / weekCount.value
  return DOMRect.fromRect({ x: rect.x, width: rect.width, y: rect.y + row * height, height })
}

/*
 * A bar's tooltip opens outside its week row, so it never covers the other lanes
 * of the same week. The week grid does the same one axis over; see `tooltipRegions`.
 */
const rowRegions = computed(() => tooltipRegions(weekCount.value, 'vertical', rowBox))

// ─── Gestures ──────────────────────────────────────────────────────────────

/**
 * Day under the pointer.
 *
 * Rows are equal height and columns equal width, which the CSS grid
 * guarantees, so the day is arithmetic rather than a DOM lookup — a real drag
 * captures the pointer, so every move would otherwise report the cell the drag
 * started in.
 */
function indexFromPoint(clientX: number, clientY: number, el: HTMLElement) {
  const rect = el.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return 0
  const column = clamp(Math.floor(((clientX - rect.left) / rect.width) * DAYS_PER_WEEK), 0, DAYS_PER_WEEK - 1)
  const row = clamp(Math.floor(((clientY - rect.top) / rect.height) * weeks.value.length), 0, weeks.value.length - 1)
  return row * DAYS_PER_WEEK + column
}

const gestures = useDayIndexGestures<ScheduleEventUI>({
  dayCount: () => weeks.value.length * DAYS_PER_WEEK,
  origin: () => weeks.value[0]!.days[0]!.dayjs,
  surfaceEl: cellsEl,
  surface: 'month',
  indexFromPoint,
  onCommit: payload => emit('resizeEvent', payload),
  onCreate: payload => emit('createRange', payload),
  onEdit: event => emit('editEvent', event),
})

useEventListener(document, 'keydown', (nativeEvent: KeyboardEvent) => {
  if (nativeEvent.key === 'Escape' && gestures.isDragging.value) gestures.cancel()
})

/**
 * Cuts an unordered pair of day indices into one span per row it covers, keyed
 * by row index.
 *
 * Sparse and indexed by row rather than a list, so the template reads
 * `spans[row]` instead of searching the list once per row on every pointer
 * move. A row the gesture does not touch reads `undefined`.
 */
function spansByRow<T extends RowSpan>(a: number, b: number, decorate: (span: RowSpan) => T) {
  const byRow: (T | undefined)[] = []
  for (const span of splitIndexRange(Math.min(a, b), Math.max(a, b)))
    byRow[span.rowIndex] = decorate(span)
  return byRow
}

/** The in-flight move or resize, re-cut per row as it travels across the grid. */
const previewSpans = computed(() => {
  const preview = gestures.dragPreview.value
  if (!preview) return null
  return spansByRow(preview.start, preview.end, span => ({ ...span, event: preview.event }))
})

const createSpans = computed(() => {
  const drag = gestures.createDrag.value
  if (!drag) return null
  return spansByRow(drag.start, drag.end, span => span)
})

/**
 * Id of the event being dragged, as a primitive.
 *
 * The rows compare against this rather than calling a predicate that reads the
 * drag state: a function call in their template would subscribe every row to
 * every pointer move, where an unchanged string stops the update at this
 * computed.
 */
const dragTargetId = computed(() => gestures.dragPreview.value?.event.id ?? null)

// ─── Keyboard: the day cells ───────────────────────────────────────────────

/** The cells layer's single tab stop: the focused day, or the first. */
const tabbableIndex = ref(0)

function focusDay(index: number) {
  const next = clamp(index, 0, MONTH_DAY_COUNT - 1)
  tabbableIndex.value = next
  nextTick(() =>
    cellsEl.value?.querySelector<HTMLElement>(`[data-slot="${next}"]`)?.focus())
}

/** The day index of the cell an event happened in, or null for anything else. */
function slotOf(nativeEvent: Event) {
  const cell = (nativeEvent.target as HTMLElement | null)?.closest<HTMLElement>('[data-slot]')
  const slot = Number(cell?.dataset.slot)
  return cell && !Number.isNaN(slot) ? { cell, slot } : null
}

/**
 * Keeps the roving tab stop on whichever cell holds focus.
 *
 * `focusin` bubbles where `focus` does not, so one listener covers all 42.
 * Without it the arrow keys would step from wherever the tab stop was left,
 * not from the cell the user is standing on.
 */
function onCellsFocusIn(nativeEvent: FocusEvent) {
  const target = slotOf(nativeEvent)
  if (target) tabbableIndex.value = target.slot
}

/**
 * Focuses the pressed cell, quietly.
 *
 * `startCreate` calls `preventDefault` to stop text selection mid-drag, which
 * suppresses the browser's own focus handling; its `focusGestureTarget` cannot
 * stand in here, because this handler is bound on the grid rather than on each
 * cell, so the element it looks from carries no `tabindex`. Without this a
 * click leaves focus on the document, every later arrow key misses
 * `onCellsKeydown` entirely, and the next Tab restarts at the top of the page.
 *
 * `focusVisible: false` because the user knows where they just clicked; the
 * keyboard paths focus without it and still light the indicator up.
 */
function onCellsPointerDown(nativeEvent: PointerEvent) {
  gestures.startCreate(nativeEvent)
  slotOf(nativeEvent)?.cell.focus({ preventScroll: true, focusVisible: false })
}

function dayAt(index: number) {
  return weeks.value[Math.floor(index / DAYS_PER_WEEK)]?.days[index % DAYS_PER_WEEK]
}

function onCellsKeydown(nativeEvent: KeyboardEvent) {
  const index = tabbableIndex.value
  switch (nativeEvent.key) {
    case 'ArrowLeft':
      focusDay(index - 1)
      break
    case 'ArrowRight':
      focusDay(index + 1)
      break
    case 'ArrowUp':
      focusDay(index - DAYS_PER_WEEK)
      break
    case 'ArrowDown':
      focusDay(index + DAYS_PER_WEEK)
      break
    case 'Home':
      focusDay(index - (index % DAYS_PER_WEEK))
      break
    case 'End':
      focusDay(index - (index % DAYS_PER_WEEK) + DAYS_PER_WEEK - 1)
      break
    case 'Enter':
    case ' ':
      // Shift opens the day rather than creating in it, because the day number
      // that does the same by pointer cannot be a tab stop of its own.
      //
      // Neither branch announces, and the pointer create paths do not either:
      // creating only asks the page to open the create dialog, which the user
      // may cancel — and which does not open at all when no calendar is shown.
      // The dialog takes focus, which is what a screen reader reports.
      if (nativeEvent.shiftKey) {
        const day = dayAt(index)
        if (day) emit('openDay', day.dayjs)
      } else gestures.createDay(index)
      break
    default: return
  }
  // Every handled key is consumed, modifiers included: Alt+Left would otherwise
  // reach the browser as its Back shortcut.
  nativeEvent.preventDefault()
}

// ─── Keyboard: the events layer ────────────────────────────────────────────

/** Bars and overflow counters in reading order — the navigation order too. */
interface FocusItem { key: string, bar?: MonthBar, dayIndex?: number }
const orderedItems = computed<FocusItem[]>(() =>
  layout.value.rows.flatMap((bars, row) => [
    ...bars
      .filter(bar => bar.lane < visibleLanes.value)
      .map(bar => ({ key: bar.key, bar })),
    ...overflowCounters(hiddenPerRow.value[row] ?? [], row)
      .map(counter => ({ key: counter.key, dayIndex: counter.index })),
  ]))

const focusedKey = ref<string | null>(null)
const tabbableKey = computed(() =>
  orderedItems.value.some(item => item.key === focusedKey.value)
    ? focusedKey.value
    : orderedItems.value[0]?.key ?? null)

/** `focusin` bubbles where `focus` does not, so one listener covers every item. */
function onEventsFocusIn(nativeEvent: FocusEvent) {
  const el = (nativeEvent.target as HTMLElement | null)?.closest<HTMLElement>('[data-bar-key]')
  if (!el) return
  focusedKey.value = el.dataset.barKey ?? focusedKey.value
}

function focusItem(key: string | null) {
  if (!key) return
  focusedKey.value = key
  nextTick(() => eventsEl.value?.querySelector<HTMLElement>(`[data-bar-key="${key}"]`)?.focus())
}

/**
 * Puts focus back on an event after a keyboard edit.
 *
 * An edit relocates the element the user was standing on: moving to another
 * week changes a bar's key, so Vue mounts a new element rather than patching
 * the old. Without this, focus falls to the document, which is outside every
 * handler here — and the next Alt+Left reaches the browser as Back.
 *
 * @param slice - Which of the event's row slices held focus, counted from its
 * first. An event crossing a row boundary draws one element per row and every
 * one carries the same id, so taking the first would send a user editing the
 * second slice back a week in the reading order. An edit can leave fewer
 * slices than it found, so the ordinal is clamped to what is there.
 */
function focusEvent(id: string, slice: number) {
  nextTick(() => {
    const bars = eventsEl.value?.querySelectorAll<HTMLElement>(`[data-event-id="${id}"]`)
    const el = bars?.[Math.min(slice, bars.length - 1)]
    if (el) el.focus()
    // Gone behind the lane cap; the cells layer keeps focus inside the view.
    else cellsEl.value?.querySelector<HTMLElement>(`[data-slot="${tabbableIndex.value}"]`)?.focus()
  })
}

// Escape is not handled here: it bubbles to the document listener above, which
// owns cancelling a gesture for the whole view.
function onEventsKeydown(nativeEvent: KeyboardEvent) {
  // The target comes from what holds focus, never from the roving tab stop: a
  // counter holds focus too, and answering that with the tab stop's fallback
  // would edit whichever event happens to be first.
  const el = (nativeEvent.target as HTMLElement | null)?.closest<HTMLElement>('[data-bar-key]')
  const position = orderedItems.value.findIndex(entry => entry.key === el?.dataset.barKey)
  const item = orderedItems.value[position]

  const vertical = nativeEvent.key === 'ArrowUp' ? -1 : nativeEvent.key === 'ArrowDown' ? 1 : 0
  const horizontal = nativeEvent.key === 'ArrowLeft' ? -1 : nativeEvent.key === 'ArrowRight' ? 1 : 0

  if (nativeEvent.key === 'Enter' || nativeEvent.key === ' ') {
    nativeEvent.preventDefault()
    if (item?.bar) gestures.onEventClick(item.bar.event)
    else if (item?.dayIndex !== undefined && el) showDay(item.dayIndex, el)
    return
  }
  if (!vertical && !horizontal) return
  nativeEvent.preventDefault()
  if (!item) return

  // Both axes are days here: one step sideways, a whole week up or down.
  const days = horizontal + vertical * DAYS_PER_WEEK

  if (item.bar && (nativeEvent.altKey || nativeEvent.shiftKey)) {
    const { bar } = item
    if (!bar.spanning && nativeEvent.altKey) return // A moment has no edges to drag.
    // Which of the event's slices holds focus, so the edit can hand it back.
    const slice = bar.rowIndex - Math.floor(bar.eventStartIndex / DAYS_PER_WEEK)

    // Both edits end the same way — ask, then hand focus back to the slice the
    // user is standing on. Written once so a third edit cannot forget it.
    let sentence: (applied: ScheduleEventUI) => string
    if (nativeEvent.altKey) {
      const edge = nativeEvent.shiftKey ? 'start' : 'end'
      // `wholeDays` for a genuine all-day event, which can shrink to one day
      // and no further. A promoted bar is a timed event drawn as one: it keeps
      // the snap floor, which is how it returns to being a moment.
      if (!gestures.resizeEventBy(bar.event, edge, { days, wholeDays: !bar.promoted })) return
      sentence = applied => `${applied.title} ${edge} moved, now ${describeApplied(applied)}`
    } else {
      if (!bar.fullyVisible) return // Clipped: it has no true edges to shift.
      gestures.nudgeEvent(bar.event, { days })
      sentence = applied => `${applied.title} moved to ${describeApplied(applied)}`
    }
    announceWhenApplied(bar.event, sentence)
    focusEvent(bar.event.id, slice)
    return
  }

  // A plain arrow moves focus. Vertical steps a whole row's worth of items,
  // which is as near to "the week below" as a flat reading order gets.
  const step = horizontal || vertical * Math.max(orderedItems.value.length / weeks.value.length, 1)
  focusItem(orderedItems.value[clamp(Math.round(position + step), 0, orderedItems.value.length - 1)]?.key ?? null)
}

// ─── The day popover ───────────────────────────────────────────────────────

const popoverOpen = ref(false)
const popoverReference = shallowRef<HTMLElement | null>(null)
const popoverIndex = ref(0)

const popover = usePopover({
  reference: popoverReference,
  open: popoverOpen,
  placement: 'bottom',
})

const popoverDay = computed(() => dayAt(popoverIndex.value))
/** Every event on that day, cap or no cap — the point of opening it. */
const popoverBars = computed(() => {
  const row = Math.floor(popoverIndex.value / DAYS_PER_WEEK)
  const column = popoverIndex.value % DAYS_PER_WEEK
  return (layout.value.rows[row] ?? [])
    .filter(bar => bar.startCol <= column && column <= bar.endCol)
})

/*
 * The popover lists a day's events, so a tooltip opening inside it would cover the
 * entries the user opened it to read. `right` is a preference only; the tooltip's
 * flip middleware moves it when the popover sits near the right edge.
 *
 * Not a computed: the body reads nothing reactive, because `box` defers its read to
 * call time.
 */
const popoverRegion: TooltipRegion = {
  placement: 'right',
  box: () => popover.popoverEl.value?.getBoundingClientRect(),
}

/**
 * Opens a day's full list, anchored to the counter that asked for it.
 *
 * The anchor is passed in rather than looked up: both callers already hold the
 * element — the row has the click's `currentTarget`, the keyboard handler has
 * already resolved its target — and searching for it again would make the
 * counter's key load-bearing across a module boundary.
 */
function showDay(index: number, reference: HTMLElement) {
  popoverIndex.value = index
  popoverReference.value = reference
  popoverOpen.value = true
}

// ─── Announcements ─────────────────────────────────────────────────────────

// Keyboard edits are invisible to a screen reader without this.
const liveMessage = ref('')
function announce(message: string) {
  liveMessage.value = message
}

/** An event's range as the live region says it; see {@link MonthEventBar} for the same cut. */
function describeApplied(event: ScheduleEventUI) {
  return describeDayRange(event.start, lastCoveredDay(event).valueOf())
}

/**
 * A keyboard edit waiting on the save it asked for.
 *
 * `nudgeEvent` and `resizeEventBy` return once the page has been *asked* to
 * save. That save is async and can be refused: an occurrence of a series asks
 * which occurrences change and the user may cancel, and a failed save is
 * rolled back. Announcing at the point of asking would state a move that never
 * happened, so the sentence waits for the event itself to change — and then
 * reports the range the store settled on rather than the one requested.
 *
 * A refused edit simply never announces; the event stays where the user can
 * still see it.
 */
const pendingEdit = shallowRef<{
  id: string
  start: number
  end: number
  sentence: (applied: ScheduleEventUI) => string
} | null>(null)

/**
 * How long a sentence waits for its save before it is dropped, in ms.
 *
 * A pending edit has to expire, because a refusal is silent: cancelling the
 * recurrence-scope dialog commits nothing, so the event never changes and
 * nothing would otherwise clear the sentence. Left armed, it fires on the next
 * change to that event from any source — a pointer drag, or a refetch — and
 * announces an edit the user abandoned, in the words of the wrong gesture.
 *
 * Generous enough to cover a slow save, since overshooting only costs the
 * announcement, which is what a refusal costs anyway.
 */
const ANNOUNCE_TIMEOUT_MS = 10_000
let pendingTimer: ReturnType<typeof setTimeout> | undefined

function clearPendingEdit() {
  clearTimeout(pendingTimer)
  pendingEdit.value = null
}

function announceWhenApplied(event: ScheduleEventUI, sentence: (applied: ScheduleEventUI) => string) {
  clearTimeout(pendingTimer)
  pendingEdit.value = { id: event.id, start: event.start, end: event.end, sentence }
  pendingTimer = setTimeout(clearPendingEdit, ANNOUNCE_TIMEOUT_MS)
}

onScopeDispose(() => clearTimeout(pendingTimer))

watch(() => props.events, (events) => {
  const pending = pendingEdit.value
  if (!pending) return
  const applied = events.find(event => event.id === pending.id)
  if (!applied || (applied.start === pending.start && applied.end === pending.end)) return
  clearPendingEdit()
  announce(pending.sentence(applied))
})
</script>

<template>
  <div class="month-view relative flex flex-1 flex-col overflow-hidden">
    <!-- weekday header -->
    <div class="month-grid border-b border-elevated">
      <div
        v-for="label in weekdayLabels"
        :key="label"
        class="py-1 text-center text-xs text-muted"
      >
        {{ label }}
      </div>
    </div>

    <div class="relative flex-1">
      <!-- day cells: the create surface, and the first focus scope -->
      <div
        ref="cellsEl"
        role="grid"
        :aria-label="t('schedule.month.grid_label')"
        :aria-colcount="DAYS_PER_WEEK"
        :aria-rowcount="weeks.length"
        class="month-grid absolute inset-0"
        :style="{ gridTemplateRows: `repeat(${weeks.length}, minmax(0, 1fr))` }"
        @keydown="onCellsKeydown"
        @focusin="onCellsFocusIn"
        @pointerdown="onCellsPointerDown"
        @dblclick="gestures.createAt($event)"
      >
        <!--
          Each `role="row"` uses `display: contents`, which keeps its cells as
          direct grid items while still grouping them for assistive technology.
          A grid must own rows; the same technique is in WeekGridBody.
        -->
        <div
          v-for="week in weeks"
          :key="week.key"
          role="row"
          class="contents"
          :aria-rowindex="week.rowIndex + 1"
        >
          <MonthDayCell
            v-for="(day, column) in week.days"
            :key="day.key"
            :day="day"
            :aria-colindex="column + 1"
            :tabbable="day.index === tabbableIndex"
            :date-row-height="DATE_ROW_HEIGHT"
            @open-day="emit('openDay', day.dayjs)"
          />
        </div>
      </div>

      <!-- events: above the cells, but only the bars themselves take pointers,
        so empty space still starts a create drag on the cell below -->
      <div
        ref="eventsEl"
        class="pointer-events-none absolute inset-0 grid"
        :style="{ gridTemplateRows: `repeat(${weeks.length}, minmax(0, 1fr))` }"
        @focusin="onEventsFocusIn"
        @keydown="onEventsKeydown"
      >
        <MonthWeekRow
          v-for="(week, row) in weeks"
          :key="week.key"
          :row-index="row"
          :bars="layout.rows[row] ?? []"
          :visible-lanes="visibleLanes"
          :lane-height="LANE_HEIGHT"
          :date-row-height="DATE_ROW_HEIGHT"
          :gestures="gestures"
          :drag-target-id="dragTargetId"
          :preview-span="previewSpans?.[row] ?? null"
          :create-span="createSpans?.[row] ?? null"
          :tabbable-key="tabbableKey"
          :hidden-per-column="hiddenPerRow[row] ?? []"
          :tooltip-region="rowRegions[row]"
          @show-day="showDay"
        />
      </div>
    </div>

    <!-- A day's full list, for the events the lane cap hides. -->
    <PopoverSurface :popover="popover" slot-name="month-day">
      <div class="min-w-48 rounded-lg border border-elevated bg-surface p-2 shadow-lg">
        <div class="px-1 pb-1 text-xs font-semibold">
          {{ popoverDay ? formatDayLabel(popoverDay.dayjs.valueOf()) : '' }}
        </div>
        <div class="relative flex flex-col gap-0.5" :style="{ height: `${popoverBars.length * LANE_HEIGHT}px` }">
          <MonthEventBar
            v-for="(bar, lane) in popoverBars"
            :key="bar.key"
            :data-event-id="bar.event.id"
            read-only
            :tooltip-region="popoverRegion"
            :bar="{ ...bar, continuesBefore: false, continuesAfter: false }"
            :bar-style="{ left: '0px', right: '0px', top: `${lane * LANE_HEIGHT}px`, height: `${LANE_HEIGHT - 2}px` }"
            @edit="gestures.onEventClick(bar.event)"
          />
        </div>
      </div>
    </PopoverSurface>

    <!-- `sr-only` is absolutely positioned; the container above is `relative`
      so it resolves against the view rather than the document. -->
    <div class="sr-only" role="status" aria-live="polite">
      {{ liveMessage }}
    </div>
  </div>
</template>

<style scoped>
.month-grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
}
</style>
