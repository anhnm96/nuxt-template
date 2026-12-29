# Calendar

An inline month grid for picking one date, several dates, or a range. Not an input and not a popup — see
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
| `'range'` | `[Date, Date] \| null`, the first and the last period | `null` |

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

`period` does **not** change the `v-model` type. Only `mode` decides it, at every period. `mode="multiple"` with `period="quarter"` means several
quarters.

Quarter names come from the message `datepicker.quarter_no`, because `Intl` has no quarter
formatting to localise. `labels.quarters` replaces them.

`fixedWeeks`, `showWeekNumbers` and `weekStartsOn` configure the day grid only, so they are
inert at a coarse period.

### Expanding a value to the end of its period

```ts
import { endOfPeriod, startOfPeriod } from '~/components/base/calendar/utils'

endOfPeriod(value, 'quarter') // 2026-09-30T23:59:59.999
startOfPeriod(minDate, 'quarter') // floor your own bound to match
```

Both dates of a range are the *first* day of their period too. For a range of whole months, give the
second one to `endOfPeriod`.

> [!WARNING]
> Bounds are read at period granularity, so the emitted value can be **earlier than
> `minDate`**: with `minDate = 2026-06-15` and `period="month"`, June is selectable and emits
> `2026-06-01`. Floor your schema bound with `startOfPeriod` or it will reject a selection the
> Calendar offered. See [ADR-0008](../../../../docs/adr/0008-calendar-period-value-is-the-period-start.md).

## Range

```vue
<script setup lang="ts">
const stay = ref<[Date, Date] | null>(null)
</script>

<template>
  <Calendar v-model="stay" mode="range" :months="2" />
</template>
```

The first pick is the start and the second one is the end. The model changes only when it has both, so it
never holds half a range.

| the user | result |
| --- | --- |
| picks a day after the start | the range is ready: `update:modelValue`, then `select` |
| picks a day before the start | that day is the new start |
| picks the start again | a range of one day, or no start when `isDateUnavailable` refuses that range |
| presses `Escape` | no start; the range in the model shows again |

Between the two picks, the range that the next pick would make shows under the pointer or the last arrow
key.

### The start, before there is an end

`v-model:pendingStart` is the start that has no end yet, or `null`. Read it to show the start
outside the Calendar. Set it to the start of the range in the model to let the user pick only the end. The
Calendar then opens on the current end, and shows it until the pointer or an arrow key moves the preview:

```vue
<script setup lang="ts">
const trip = ref<[Date, Date] | null>(null)
const start = ref<Date | null>(null)

const departure = computed(() => start.value ?? trip.value?.[0])
</script>

<template>
  <p>Departure: {{ departure?.toLocaleDateString() }}</p>
  <button v-if="trip" type="button" @click="start = start ?? trip[0]">
    Change the return
  </button>
  <Calendar v-model="trip" v-model:pending-start="start" mode="range" />
</template>
```

A parent can also put a picked start into `v-model` at once, together with the end that it has. Give the same `Date`
object as `pendingStart` and as the first date of `v-model`. The next pick is then another end, and `Escape` has no
start to drop.

A range with an Invalid Date as one end, such as `new Date('')` from an empty field, shows as no range.

A change of `v-model` from outside, such as a preset, ends the range that the user is picking: `pendingStart`
becomes `null`. A parent that does not take this `null` keeps its start, and the next pick is still the end.
When the model was empty already, setting it to `null` is no change: a "Clear" button must also set
`pendingStart` to `null`.

### Which days can end the range

A range cannot cross a day that `isDateUnavailable` refuses. Set `span-unavailable` when it can, as a
trip can cross a day without a flight. Such a day still cannot be the start or the end.

For each day after the start, `isDateUnavailable` also gets the start, and it then answers whether the range
can end there. The last day of a selected range gets the first one in the same way. In every other case, the
second argument is `null`. That is enough for a shortest and a longest stay:

```vue
<script setup lang="ts">
import { periodNumber } from '~/components/base/calendar/utils'

const stay = ref<[Date, Date] | null>(null)

function isDateUnavailable(date: Date, start: Date | null) {
  if (!start) return isBooked(date)
  // A count of days, which a change to summer time cannot make wrong.
  const nights = periodNumber(date, 'date') - periodNumber(start, 'date')
  return nights < 2 || nights > 14
}
</script>

<template>
  <Calendar v-model="stay" mode="range" :is-date-unavailable />
</template>
```

With this function, a stay can end on the first booked day, when the next guest arrives, and not after
it.

The start must be available too. When `isDateUnavailable` refuses it after the pick, for example because
the bookings arrive late, it is struck through and the next pick is a new start. When the user changes a
stay of their own, leave its nights out of `isBooked`. A start before `minDate` still works, so the user
can change the return of a trip that is under way.

> [!NOTE]
> A day that is free but cannot end the range is muted, and not struck through. The `#day` slot
> gets it as `isOutOfReach`. With `span-unavailable`, so is a refused day inside a selected range that is
> still allowed. To hide the price of a day without a flight, ask your own function and not `isUnavailable`.

Worked examples are the [flight search](../../../pages/playground/flight-search.vue) and the
[stay booking](../../../pages/playground/stay-booking.vue).

## Several months

`:months="2"` shows two months side by side, in every `mode`. They are one Calendar: one tab stop, one
preview, and arrows that go from one month to the other. The paging buttons move by one month.

- The headings are text. The month and year panels are only in a Calendar with one month.
- There are no Outside Days, because each day would be on the screen two times.
- `visibleDate` is the first month.
- With `maxDate` in the current month, the Calendar opens on the month before, so both months have days
  to pick.
- A count below 1 is one month, so a count from a measured width can start at 0.
- It does not wrap. On a narrow screen, pass `1`:

```vue
<script setup lang="ts">
import { breakpointsTailwind } from '@vueuse/core'

const isWide = useBreakpoints(breakpointsTailwind).greaterOrEqual('lg')
</script>

<template>
  <Calendar :months="isWide ? 2 : 1" />
</template>
```

`months` configures the day grid only, so it does nothing at a coarse period.

## Props

| prop | type | default | |
| --- | --- | --- | --- |
| `mode` | `'single' \| 'multiple' \| 'range'` | `'single'` | narrows `v-model` |
| `period` | `'date' \| 'month' \| 'quarter' \| 'year'` | `'date'` | the unit one selection covers |
| `pendingStart` | `Date \| null` | — | range mode only: `v-model:pendingStart`; see [Range](#range) |
| `visibleDate` | `Date` | — | `v-model:visibleDate`; see below |
| `months` | `number` | `1` | the months side by side |
| `locale` | `string` | the locale of vue-i18n | BCP 47 |
| `weekStartsOn` | `0`–`6` | `0` (Sunday) | |
| `fixedWeeks` | `boolean` | `true` | always draw 6 rows |
| `autoHeight` | `boolean` | `false` | let the body shrink to the current view |
| `showWeekNumbers` | `boolean` | `false` | ISO week column |
| `deselectable` | `boolean` | `false` | single mode only |
| `disabled` | `boolean` | `false` | whole calendar |
| `minDate` / `maxDate` | `Date` | — | inclusive, day granularity; the keyboard stops there |
| `isDateUnavailable` | `(date: Date, start: Date \| null) => boolean` | — | navigable, struck through; `start` is for range mode |
| `spanUnavailable` | `boolean` | `false` | range mode only: a range can cross unavailable days |
| `describeDate` | `(date: Date) => string \| undefined` | — | more text for the accessible name, such as a price |
| `labels` | `Partial<CalendarLabels>` | vue-i18n | replaces the translated texts one by one |

Other attributes, such as `id` and `class`, go to the root element.

### Events

| event | payload | |
| --- | --- | --- |
| `update:modelValue` | `Date \| null`, `Date[]`, or `[Date, Date] \| null` | the selection changed |
| `update:pendingStart` | `Date \| null` | the user picked or dropped the start of a range |
| `update:visibleDate` | `Date` | the calendar paged |
| `select` | `Date` | the user picked a cell, and its period is selected after the pick |

`select` fires also when the model does not change: a second click on the selected day in
single mode emits `select` and no `update:modelValue`. It does not fire for a disabled or
unavailable cell, or for a click that removes a value (multiple mode, or `deselectable`). In range
mode it fires for the end and not for the start. A wrapper that closes after a pick listens to
`select`.

### Exposed

`focus()` moves focus to the tab stop: the selected day, else today, else the first day in bounds. A
wrapper calls it when the user asks to enter the grid; the Calendar never takes focus by itself.

`showDate(date)` goes to the month of a date, and gives the tab stop back to the selection. A wrapper with two
fields calls it when the user goes from one field to the other. With `visible-date`, change that prop instead.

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
arrives — but **not in multiple mode**, where the user is paging deliberately. For a range, one of its
ends on the page is enough.

Pass `v-model:visibleDate` and you own it. A new model value then moves nothing. The Calendar still
emits `update:visibleDate` when the user pages, or picks a day of another month in single or range
mode.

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
`isOutside`, `isDisabled`, `isUnavailable`, `isOutOfReach`, `isTabbable`, `label`, and for a range
`range` (`'start'`, `'middle'`, `'end'` or `'single'`) and `isPreview`.

A screen reader does not hear this content, because the button has the full date as its name. When the
content is information, repeat it in `describeDate`:

```vue
<template>
  <Calendar v-model="date" :describe-date="date => `${fareOf(date)} dollars`">
    <template #day="{ day }">
      {{ day.dayOfMonth }} <small>${{ fareOf(day.date) }}</small>
    </template>
  </Calendar>
</template>
```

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
| `Enter` / `Space` | select; a held `Enter` counts one time |

A key never crosses `minDate`/`maxDate`: it stops on the bound. With `maxDate` on 10 October,
`PageDown` from 15 September goes to 10 October. Unavailable days take the focus. A click moves the
roving cell too, so the arrows continue from the clicked day. A key with `Alt`, `Ctrl` or `Command`
stays with the browser. `Escape` drops the start of an unfinished range. It bubbles, so that a wrapper can
use it, when the user picked no start here: there is none, or it came from `pendingStart`.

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
- Each day of a range is `aria-selected`, and the names of the two ends say which end they are. After
  the start, a live region tells the user to choose the end, and then it reads the range.
- The names are translated: `en` and `ja` ship. Add the `calendar` messages for another locale, or
  pass `labels`.
- In a high-contrast theme each selected day has a border, and each day of a preview has a dashed one.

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
  --calendar-month-gap: 1.5rem;                       /* space between months side by side */
  --calendar-range: …;                                /* the band between the ends of a range */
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

`data-selected` · `data-today` · `data-outside` · `data-unavailable` · `data-out-of-reach` ·
`:disabled`, and `data-current` in a panel that only navigates. In a range, `data-range` is `start`,
`middle`, `end` or `single`, and `data-preview` is on each day of a range without an end.

Focus is drawn on a `::after` pseudo-element, not an `outline`.

> [!WARNING]
> Do not restyle focus with Tailwind's alpha modifier — `outline-primary/55` and friends
> resolve to **white**, because `--color-primary` is a `light-dark()` value that `color-mix`
> cannot decompose. It fails silently and looks deliberate. Use `opacity` instead.

## Not supported

Time of day (`granularity`, in react-aria's sense), clicking a week number to select the week,
overriding "today", and the month and year panels beside `months`. See DESIGN.md.
