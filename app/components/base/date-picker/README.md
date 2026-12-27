# DatePicker

A date input: a masked text field with a [Calendar](../calendar/README.md) in a popover. One
component for all four periods — day, month, quarter and year — selected with `period`.
[`DateRangePicker`](#date-range) is the same for a start and an end.

This file is how to **use** them. For why they are built this way — why the popover does not take
focus, why the mask is rebuilt rather than reconfigured, why a range is one model — see
[DESIGN.md](./DESIGN.md).

```vue
<script setup lang="ts">
const due = ref<Date>()
const dueId = useId()
</script>

<template>
  <label :for="dueId">Due date</label>
  <DatePicker v-model="due" :input-id="dueId" period="date" />
</template>
```

The model is the **first day of the period**: `period="quarter"` emits 1 July for Q3, never
30 September. `Calendar` emits the same value. See
[ADR-0008](../../../../docs/adr/0008-calendar-period-value-is-the-period-start.md).

## Date range

`DateRangePicker` has one field for the start and one for the end, with one Calendar for both.

```vue
<script setup lang="ts">
const stay = ref<{ start?: Date, end?: Date }>({})
const today = new Date()
</script>

<template>
  <DateRangePicker v-model="stay" :min-date="today" />
</template>
```

The model is one object with both dates, and a missing date is `undefined`. Each change gives a new object.
The `Date` that the user did not change is then the same object as before.

**The end is also the first day of its period.** With `period="month"`, January to March gives 1 January and
1 March. When you need the last instant, use `endOfPeriod(end, period)` from `base/calendar/utils.ts`.

| The user | Then |
| --- | --- |
| opens the popover from the start field | the next two picks are the start and the end |
| opens it from the end field | one pick changes the end; without a start, two picks as above |
| picks a start on or before the end | the start changes at once, the end stays, and the next pick is another end |
| picks a start and no end fits it | the end field is empty, and `v-model` does not change until there is an end |
| goes from one field to the other | the Calendar shows the date of that field |
| closes the popover before there is an end | both fields show the range of the model again |
| types in a field | only that date changes |
| types an end for a start that waits for one | both dates change |

When the user picks both dates, `v-model` can thus change two times. A page that sends a request for each change
sends one for the new start with the old end too, as it does for typed dates.

The field that gets the next pick has a highlighted border. The Calendar shows two months when the window is
at least 768px wide, and one month below that. What each pick does is in the
[range section of the Calendar](../calendar/README.md#range).

With `end-fixed`, the end field is disabled and the user picks only the start. Use it for "no end date",
together with an `end` of your choice. The mask accepts years up to 9999.

Put the control for it in the default slot, which is after the end field. A click there does not close the
popover. A click on a control in another place closes it first, and a new start that has no end yet is then
gone. The control keeps its width, and the two fields share the rest of the row. In a narrow place it goes to a
line of its own. The slot prop `start` is the date in the start field, so that you can write both dates in one
change:

```vue
<script setup lang="ts">
const NO_END = new Date(9999, 11, 31)
const contract = ref<{ start?: Date, end?: Date }>({})
</script>

<template>
  <DateRangePicker v-slot="{ start }" v-model="contract" :end-fixed="contract.end === NO_END">
    <Checkbox
      :model-value="contract.end === NO_END"
      label="No end date"
      @update:model-value="contract = { start, end: $event ? NO_END : undefined }"
    />
  </DateRangePicker>
</template>
```

## Props

### `DatePicker`

| Prop | Type | Default | What it does |
| --- | --- | --- | --- |
| `modelValue` | `Date \| undefined` | — | `v-model`. The first day of the period. |
| `period` | `'date' \| 'month' \| 'quarter' \| 'year'` | `'date'` | The unit the user picks, and the shape of the mask. |
| `minDate` | `Date` | — | Earliest selectable date. Compared at day granularity. |
| `maxDate` | `Date` | — | Latest selectable date. Compared at day granularity. |
| `inputId` | `string` | Generated ID | The input ID. Use the same value in the label's `for` attribute. |
| `disabled` | `boolean` | `false` | The field is disabled and the popover never opens. |
| `separator` | `string` | `'.'` | Between the parts of the typed value, and the literal in the mask. |

Every other attribute goes to the `<input>`: `aria-label`, `class`, `style`, `name`, `aria-invalid`, `data-*` and
listeners. The attributes that make it a combobox stay. A `class="invalid"` gives it the error border. An `id` does
the same as `inputId`.

### `DateRangePicker`

| Prop | Type | Default | What it does |
| --- | --- | --- | --- |
| `modelValue` | `{ start?: Date, end?: Date }` | `{}` | `v-model`. The first day of each period. |
| `period` | `'date' \| 'month' \| 'quarter' \| 'year'` | `'date'` | The unit the user picks, and the shape of both masks. |
| `minDate` | `Date` | — | Earliest selectable date. Compared at day granularity. |
| `maxDate` | `Date` | — | Latest selectable date. Compared at day granularity. |
| `disabled` | `boolean` | `false` | Both fields are disabled and the popover never opens. |
| `invalid` | `boolean` | `false` | Shows the error border on both fields and sets `aria-invalid`. |
| `endFixed` | `boolean` | `false` | The end field is disabled, and the Calendar picks only the start. |

Other attributes go to the group around the two fields: `class`, `aria-label`.

| Slot | Props | What it is for |
| --- | --- | --- |
| `default` | `start?: Date` | A control after the end field, such as "no end date". See [Date range](#date-range). |

There are no exposed methods, and `DatePicker` has no slots.

There is no `placeholder` prop. An empty field shows the shape of the value: `YYYY.MM.DD`,
`YYYY.MM`, `YYYY.Q_` or `YYYY`, with the `separator` you set.

## What the field accepts

| `period` | Typed as | Model |
| --- | --- | --- |
| `date` | `2026.09.14` | 14 September 2026, local midnight |
| `month` | `2026.09` | 1 September 2026 |
| `quarter` | `2026.Q3` | 1 July 2026 |
| `year` | `2026` | 1 January 2026 |

Years run from 1900 to 9999. A model value outside that range displays clamped to the
nearest end — year 500 displays as `1900.09.14`, with the month and day intact — and the
field writes the clamped date back to the model.

An impossible date is rejected rather than rolled over, so `2026.02.31` leaves the model
untouched instead of becoming 3 March.

## Keyboard

| Key | In the field |
| --- | --- |
| `ArrowDown` / `ArrowUp` | Opens the popover and moves focus to the selected day |
| `Escape` | Closes the popover, focus stays in the field |
| `Tab` | While focus is in the field, moves on normally. Once focus is in the grid, it cycles the popover. |

Everything else is the Calendar's: see its [keyboard section](../calendar/README.md#keyboard).

A click on the field opens the popover and never closes it, so a click in an open field only
moves the caret. `Escape`, a pick and a click outside close the popover. A pick includes a
pick of the day that is already selected.

## Accessibility

The field is a `role="combobox"` with `aria-haspopup="grid"`, `aria-expanded`, and
`aria-controls` pointing at the Calendar while the popover is open. Opening does **not** move
focus — the field stays the primary control, and an explicit arrow key enters the grid.

Name a `DatePicker` with a `<label for>`, an `aria-label` or an `aria-labelledby`.

The fields of `DateRangePicker` have names of their own, "Start date" and "End date". The texts are
`datepicker.start_date` and `datepicker.end_date` in the locale files. They are in a `role="group"`. Give it
an `aria-label` or an `aria-labelledby` that says what the range is for. A `<label for>` cannot name a group.

## Gotchas

- **The mask is read once per mount.** Changing `period` or `separator` remounts the field,
  which is deliberate; changing `minDate`/`maxDate` does not reach the mask at all. Bounds are
  enforced by the Calendar (which disables the cells) and by your schema, not by the field.
- **An out-of-range value is kept and shown**, not corrected. A model value outside
  `minDate`/`maxDate` renders in the field and as a disabled-but-selected Calendar cell. See
  [ADR-0007](../../../../docs/adr/0007-calendar-never-mutates-its-model.md).
- **`DateRangePicker` does not compare typed dates.** A typed start after the end reaches the model. Reject
  it in your schema, and show the error with `invalid`. A pick in the Calendar cannot do that.
- **No time support.** `Calendar` has none, and a `showTime` prop here would do nothing.
- **`separator` is not locale-aware.** It is one character for the whole field. A locale that
  wants `2026/09/14` has to pass it.

Worked examples are in `pages/playground/date-picker.vue`.
