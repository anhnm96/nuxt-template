# Calendar

An inline month grid for picking one date or several. Not an input and not a popup — see
[DESIGN.md](./DESIGN.md) for why, and for every decision behind the behaviour below.

```vue
<script setup lang="ts">
const date = ref<Date | null>(null)
</script>

<template>
  <Calendar v-model="date" />
</template>
```

## Value

`v-model` carries **`Date` at local midnight**, in the browser's local timezone — always the
**first day of the selected period**:

| `period` | picking September / Q3 / 2026 gives |
| --- | --- |
| `date` (default) | `2026-09-14T00:00` |
| `month` | `2026-09-01T00:00` |
| `quarter` | `2026-07-01T00:00` |
| `year` | `2026-01-01T00:00` |

`mode` narrows it:

| `mode` | `v-model` | empty |
| --- | --- | --- |
| `'single'` (default) | `Date \| null` | `null` |
| `'multiple'` | `Date[]`, always chronological | `[]` |

```vue
<Calendar v-model="dates" mode="multiple" />
```

> [!IMPORTANT]
> The Calendar is **not timezone-configurable**. Picking 26 Sep gives you
> `2026-09-26T00:00:00` *local*; `.toISOString()` on that returns the 25th in JST. Serialize
> with `formatDateTime` from `app/utils/date.ts`.

All comparison — selection, `minDate`/`maxDate`, the today marker, toggling off — happens at
**`period` granularity**, so a stored `2026-08-15` selects Q3 without being rewritten, and a
value carrying a time still matches its day. The flip side is that
`dates.includes(someDate)` will not work on the emitted array; compare with
`isSameDay` from [`utils.ts`](./utils.ts).

## `period`

Changes what one selection means, and which view commits:

```vue
<Calendar v-model="quarter" period="quarter" />
```

| `period` | opens on / commits | still reachable above |
| --- | --- | --- |
| `date` | day grid | month panel → year panel |
| `month` | month panel | year panel |
| `quarter` | quarter panel (2×2) | year panel |
| `year` | year panel | — |

Quarter is never a step on the way to a date — picking a day still goes year → month → day.

`period` does **not** change the `v-model` type: it is `Date | null` or `Date[]` at every
period, decided only by `mode`. `mode="multiple"` with `period="quarter"` means several
quarters.

Quarter names come from the message `datepicker.quarter_no`, because `Intl` has no quarter
formatting to localise. `labels.quarters` replaces them.

`fixedWeeks`, `showWeekNumbers` and `weekStartsOn` configure the day grid only, so they are
inert at a coarse period.

### Expanding a value into a range

```ts
import { endOfPeriod, startOfPeriod } from '~/components/base/calendar/utils'

endOfPeriod(value, 'quarter') // 2026-09-30T23:59:59.999
startOfPeriod(minDate, 'quarter') // floor your own bound to match
```

> [!WARNING]
> Bounds are read at period granularity, so the emitted value can be **earlier than
> `minDate`**: with `minDate = 2026-06-15` and `period="month"`, June is selectable and emits
> `2026-06-01`. Floor your schema bound with `startOfPeriod` or it will reject a selection the
> Calendar offered. See [ADR-0008](../../../../docs/adr/0008-calendar-period-value-is-the-period-start.md).

## Props

| prop | type | default | |
| --- | --- | --- | --- |
| `mode` | `'single' \| 'multiple'` | `'single'` | narrows `v-model` |
| `period` | `'date' \| 'month' \| 'quarter' \| 'year'` | `'date'` | the unit one selection covers |
| `visibleDate` | `Date` | — | `v-model:visibleDate`; see below |
| `locale` | `string` | the locale of vue-i18n | BCP 47 |
| `weekStartsOn` | `0`–`6` | `0` (Sunday) | |
| `fixedWeeks` | `boolean` | `true` | always draw 6 rows |
| `autoHeight` | `boolean` | `false` | let the body shrink to the current view |
| `showWeekNumbers` | `boolean` | `false` | ISO week column |
| `deselectable` | `boolean` | `false` | single mode only |
| `disabled` | `boolean` | `false` | whole calendar |
| `minDate` / `maxDate` | `Date` | — | inclusive, day granularity; the keyboard stops there |
| `isDateUnavailable` | `(date: Date) => boolean` | — | navigable, struck through |
| `labels` | `Partial<CalendarLabels>` | vue-i18n | replaces the translated texts one by one |

Other attributes, such as `id` and `class`, go to the root element.

### Events

| event | payload | |
| --- | --- | --- |
| `update:modelValue` | `Date \| null`, or `Date[]` | the selection changed |
| `update:visibleDate` | `Date` | the calendar paged |
| `select` | `Date` | the user picked a cell, and its period is selected after the pick |

`select` fires also when the model does not change: a second click on the selected day in
single mode emits `select` and no `update:modelValue`. It does not fire for a disabled or
unavailable cell, or for a click that removes a value (multiple mode, or `deselectable`). A
single-mode wrapper that closes after a pick listens to `select`.

### Exposed

`focus()` moves focus to the tab stop: the selected day, else today, else the first day in bounds. A
wrapper calls it when the user asks to enter the grid; the Calendar never takes focus by itself.

### Bounds vs `isDateUnavailable`

Both prevent selection. They differ in whether the date is *reachable*:

```vue
<Calendar
  v-model="date"
  :min-date="seasonStart"
  :is-date-unavailable="(d) => fullyBookedDays.has(d.getTime())"
/>
```

| | keyboard | screen reader | style |
| --- | --- | --- | --- |
| past `minDate` or `maxDate` | not reachable | not announced | muted, no hover |
| `isDateUnavailable` | focusable | "…, unavailable" | struck through |

Use the bounds for dates outside what you offer at all, and `isDateUnavailable` for real dates
someone can't have — a weekend, a closed holiday, a booked-out day. A bound wins over it.

> [!NOTE]
> Calendar **never rewrites `v-model`** to enforce validity. Move `minDate` past an
> already-selected date and it stays selected, rendered selected-and-disabled. Clamping is
> your schema's job. See [ADR-0007](../../../../docs/adr/0007-calendar-never-mutates-its-model.md).

### The Visible Date

Omit `visibleDate` and Calendar owns it. It opens on the first selected date, else on the month in
bounds that is nearest to today. It follows the model when a date outside the current page
arrives — **in single mode only**, since multiple mode means the user is paging deliberately.

Pass `v-model:visibleDate` and you own it. A new model value then moves nothing. The Calendar still
emits `update:visibleDate` when the user pages, or picks a day of another month in single mode.

```vue
<!-- two calendars kept one month apart -->
<Calendar v-model="from" v-model:visible-date="left" />

<Calendar v-model="to" :visible-date="right" @update:visible-date="left = addMonths($event, -1)" />
```

## Slots

### `#day`

Replaces a cell's contents. The cell, its button, focus and ARIA stay ours.

```vue
<template>
  <Calendar v-model="date">
    <template #day="{ day }">
      {{ day.dayOfMonth }}
      <span v-if="hasEvent(day.date)" class="event-dot" />
    </template>
  </Calendar>
</template>
```

`day` is a [`CalendarDay`](./useCalendar.ts): `date`, `dayOfMonth`, `isSelected`, `isToday`,
`isOutside`, `isDisabled`, `isUnavailable`, `isTabbable`, `label`.

### `#weekday`

Replaces a column header. Defaults to the `Intl` narrow name — useful because English narrow
names are ambiguous (`S M T W T F S` has two `T`s).

```vue
<template>
  <Calendar v-model="date">
    <template #weekday="{ short }">
      {{ short }}
    </template>
  </Calendar>
</template>
```

Receives `{ date, narrow, short, long }`. The long name is always rendered for screen
readers regardless of what you put here.

## Keyboard

Focus is a roving tabindex: exactly one cell is in the tab order.

**Day grid**

| key | |
| --- | --- |
| `←` `→` | ∓1 day, paging the month at the edges; `±1` in a right-to-left page |
| `↑` `↓` | ∓7 days |
| `Home` / `End` | first / last day of the **displayed row** |
| `PageUp` / `PageDown` | ∓1 month |
| `Shift` + `PageUp` / `PageDown` | ∓1 year |
| `Enter` / `Space` | select |

A key never crosses `minDate`/`maxDate`: it stops on the bound. With `maxDate` on 10 October,
`PageDown` from 15 September goes to 10 October. Unavailable days take the focus. A click moves the
roving cell too, so the arrows continue from the clicked day. A key with `Alt`, `Ctrl` or `Command`
stays with the browser. `Escape` is not handled here — it bubbles, so a wrapper can use it.

**Month, quarter and year panels** use the same keys. An arrow moves one period or one row and pages
at the edges, and `PageUp`/`PageDown` change the page. `Enter` drills down (year → month → day) or,
in the panel that matches `period`, selects. Only that view changes `v-model` — **a panel above it
only navigates**. `Escape` leaves such a panel, from its cells or from the header, and goes back to
the month that was visible before. A date that arrived in the meantime stays visible.

`Shift` + `PageUp`/`PageDown` is a day-grid gesture and does nothing in a panel: a panel's
plain page is already a year (months, quarters) or twelve of them (years), so there is
nothing coarser for the modifier to mean.

## Accessibility

- The grid is named by its month, and every cell by its full date or period. Today has
  `aria-current="date"`.
- A paging button announces the new month or year and keeps the focus. At a bound it is
  `aria-disabled`, so it does not lose the focus.
- The names are translated: `en` and `ja` ship. Add the `calendar` messages for another locale, or
  pass `labels`.
- In a high-contrast theme the selected day has a border.

## Sizing

The body's width is always pinned, and its height is pinned to the day grid's row count, so
drilling into the month or year panel never changes the box.

| | height |
| --- | --- |
| default | pinned to 6 rows |
| `:fixed-weeks="false"` | pinned to the visible month's natural 4–6 rows |
| `auto-height` | not pinned — shrinks to whatever view is showing |

`auto-height` accepts a jump on drill-down: a month panel is 4 rows against the grid's 6.

**Every dimension derives from one token**, so the calendar fits a container it was not
designed for without `transform: scale()`:

```css
.calendar {
  --calendar-cell: 2.5rem;                            /* column, button, row height, box */
  --calendar-cell-gap: 0.5rem;                        /* space between adjacent buttons */
  --calendar-font-size: calc(var(--calendar-cell) * 0.35);
}
```

To fit a fixed-width container, divide the space available:

```vue
<!-- a 272px sidebar with a 2rem gutter -->
<Calendar
  v-model="date"
  :style="{ '--calendar-cell': 'calc((272px - 2rem) / 7)' }"
  class="w-full p-0"
/>
```

Type scales with the grid by default — the ratio lands on 14px at the default cell and 12px
at the width above. Override `--calendar-font-size` to break that link.

> [!WARNING]
> Do not size the text with a utility class on the root. A scoped `.calendar` rule outranks
> `text-xs` on the same element, so it silently loses. Set the token.

## Styling

Every state is a `data-*` attribute on the cell button, so variants compose:

`data-selected` · `data-today` · `data-outside` · `data-unavailable` · `:disabled`, and
`data-current` in a panel that only navigates

Focus is drawn on a `::after` pseudo-element, not an `outline`.

> [!WARNING]
> Do not restyle focus with Tailwind's alpha modifier — `outline-primary/55` and friends
> resolve to **white**, because `--color-primary` is a `light-dark()` value that `color-mix`
> cannot decompose. It fails silently and looks deliberate. Use `opacity` instead.

## Not supported

`range` mode, time of day (`granularity`, in react-aria's sense), multiple months side by
side, clicking a week number to select the week, and overriding "today". Range will widen
`mode` without breaking this API; see DESIGN.md.
