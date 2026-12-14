# TimePicker

A time-of-day field: a [SegmentInput](../segment-input/README.md) with an hour, a minute and,
when the clock needs them, a second and an AM/PM Segment. A popover shows a column for each
Segment, for picking with the pointer.

The locale sets the order, the separators, the AM/PM names and the default clock. The model
is always a 24-hour `HH:mm`.

This file is how to **use** it. For why the columns are only a pointer aid, and why the model
waits for a complete time, see [DESIGN.md](./DESIGN.md).

Terms in Title Case are defined in [CONTEXT.md](../../../../CONTEXT.md).

```vue
<script setup lang="ts">
const start = ref('')
</script>

<template>
  <TimePicker v-model="start" aria-label="Start time" :minute-step="15" />
</template>
```

## The model

`v-model` carries a complete time or `''`, and nothing between them.

- **The model is 24-hour.** `9:30 PM` in an `en-US` field is `'21:30'`. With `seconds`, it is
  `'21:30:00'`.
- **A Partial Entry stays in the field.** Clear the minute of `09:30`: the field shows `09:––`,
  and the model stays `'09:30'`.
- **Leaving the field with a Partial Entry reverts it** to the model. Focus that moves between
  the Segments, or to another window, is not a leave.
- **Emptying every Segment sets the model to `''`.** So does `clear()`.
- **The component never changes a value that you write.** A model of `'09:30:15'` in a field
  without seconds shows `09:30` and stays `'09:30:15'`. Text that is not a time shows an empty
  field.

## Range

`min` and `max` mark a time outside them invalid: the root gets `data-invalid` and each
Segment `aria-invalid`. The component does not change the model. Show the error and block the
submit in your form.

In the columns, an option is `aria-disabled` when no time that the field can still become is
in range. With `min="09:00"` and an empty hour, every minute stays enabled. With hour `17` and
`max="17:30"`, the column disables the minutes after 30. The keyboard does not skip disabled values.

## Props

| Prop | Type | Default | What it does |
| --- | --- | --- | --- |
| `modelValue` | `string` | `''` | `v-model`. A complete `HH:mm`, `HH:mm:ss` with `seconds`, or `''`. |
| `hourStep` | `number` | `1` | The interval between the hours in the hour column and for the arrow keys. |
| `minuteStep` | `number` | `1` | The interval between the minutes in the minute column and for the arrow keys. |
| `hourCycle` | `12 \| 24` | the locale's | A 12-hour clock adds an AM/PM Segment. |
| `locale` | `string` | the i18n locale | Sets the order, the separators, the AM/PM names and the Segment names. |
| `seconds` | `boolean` | `false` | Adds a second Segment and column. |
| `min` | `string` | — | The earliest valid time, as `HH:mm`. |
| `max` | `string` | — | The latest valid time, as `HH:mm`. |
| `labels` | `Partial<Record<'hour' \| 'minute' \| 'second' \| 'dayPeriod', string>>` | the locale's names | The accessible names of the Segments and the columns. |
| `disabled` | `boolean` | `false` | Disables the Segments and the popover. |
| `readonly` | `boolean` | `false` | Keeps the value, and keeps the popover closed. |

`id` goes to the first Segment, so a `<label for>` focuses it. Other attributes go to the
SegmentInput root: `aria-label`, `aria-labelledby`, `class`.

## Events

| Event | Payload | When |
| --- | --- | --- |
| `update:modelValue` | `string` | Every Segment holds a value and the time changed, or every Segment is empty. |

## Exposed

| Member | Type | What it does |
| --- | --- | --- |
| `focus` | `(key?: string) => void` | Focuses the Segment with this key, such as `'minute'`, or the first Segment. |
| `clear` | `() => void` | Empties every Segment. The model becomes `''`. |

## Keyboard

The keys of [SegmentInput](../segment-input/README.md#keyboard) apply in each Segment, and the
step is `hourStep` or `minuteStep`. `PageUp` and `PageDown` step the minute by the multiple of
`minuteStep` nearest to 15 from above, and the hour by three times `hourStep`. In 12-hour time,
`A` or `P` picks AM or PM from any Segment.

| Key | Also in a Segment |
| --- | --- |
| `Alt+ArrowDown` | Opens the popover. |
| `Alt+ArrowUp` | Closes the popover. |
| `Escape` | Closes the popover. |

A click in the field opens the popover. `Escape`, a click outside, or focus that leaves the
field closes it. A click on an option sets that Segment, keeps the popover open and focuses the
Segment. Each column keeps its selected option in its centre.

## Accessibility

The field is a `role="group"` of spinbuttons; see
[SegmentInput](../segment-input/README.md#accessibility). Name it with `aria-label`, or with a
`<label>` whose `for` matches the `id` you pass. The Segment names come from
`Intl.DisplayNames`, such as "hour" in English and 時 in Japanese. A screen reader hears an
empty Segment as the i18n key `timepicker.empty`.

The keyboard and screen readers need no popup: the spinbuttons do everything the columns do.
Each column is a `role="listbox"` named by its Segment. Its options are `role="option"` with
`aria-selected`, and they are out of the `Tab` order. Focus never enters the popover.

## Styling

| Hook | Element |
| --- | --- |
| `[data-slot="time-picker"]` | The root of the Popover. |
| `[data-slot="time-picker-popover"]` | The popover surface. |
| `[data-slot="segment-input"]` | The field box. See [SegmentInput](../segment-input/README.md#styling). |
| `[data-selected]` | The selected option in each column. |
| `[data-focus]` | Each option in the column of the focused Segment. |

## Gotchas

- **The steps filter the columns, not typing.** With `minute-step="15"`, the minute column
  shows 00, 15, 30 and 45, and the arrow keys snap to them, but the user can still type `07`.
- **In 12-hour time, `hourStep` should divide 12.** The hour grid holds the multiples of the
  step from 1 to 12. So `hourStep: 5` gives 5 and 10, not the 24-hour multiples 0, 5, 10, 15
  and 20.
- **The default clock follows the locale.** English shows 12-hour time and Japanese 24-hour
  time. Pass `hourCycle` to fix it.
- **`min` must not be after `max`.** A range over midnight is not supported.

Worked examples are in `pages/playground/time-picker.vue`.
