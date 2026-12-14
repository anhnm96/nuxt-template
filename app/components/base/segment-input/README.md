# SegmentInput

A field made of Segments: small numeric or option inputs, such as the hour and the minute of a
time, with literal text between them. Each Segment is a `role="spinbutton"`. The arrow keys
step it, digits fill it, and focus moves on when it is full.

It knows nothing about time or dates. The caller describes the Segments in a `layout` and
converts the values. [TimePicker](../time-picker/README.md) is built on it. For text of a
fixed shape that is not a set of numbers, such as a phone number, use
[MaskedInput](../masked-input/README.md).

This file is how to **use** it. For why each Segment is a real input, why the model waits for
Pending Digits and why the Segments run left to right, see [DESIGN.md](./DESIGN.md).

Terms in Title Case are defined in [CONTEXT.md](../../../../CONTEXT.md).

```vue
<script setup lang="ts">
import type { SegmentLayout, SegmentValues } from '~/components/base/segment-input/segmentModel'

const layout: SegmentLayout = [
  { key: 'minutes', label: 'minutes', min: 0, max: 59, digits: 2 },
  { literal: ':' },
  { key: 'seconds', label: 'seconds', min: 0, max: 59, digits: 2, step: 5 },
]
const duration = ref<SegmentValues>({ minutes: null, seconds: null })
</script>

<template>
  <SegmentInput v-model="duration" :layout="layout" aria-label="Lap time" />
</template>
```

## Layout

`layout` is an array of Segments and literals, in the order that the field shows them. A
Segment is a `SegmentSpec`, exported from `segmentModel.ts`:

| Field | Type | What it does |
| --- | --- | --- |
| `key` | `string` | Names the Segment in the model and in `data-type`. Unique within one layout. |
| `label` | `string` | The accessible name of the Segment. |
| `min`, `max` | `number` | The range. Typing and stepping stay inside it. |
| `digits` | `number` | The width that the text pads to, and the most digits that the Segment takes. Defaults to the digits of `max`. |
| `options` | `string[]` | Makes an Option Segment: one name for each value from `min`, such as `['AM', 'PM']`. It takes letters, not digits. |
| `aliases` | `string[]` | More names that a typed letter can match, in the order of `options`. |
| `step` | `number` | The interval for `ArrowUp` and `ArrowDown`. Default `1`. |
| `pageStep` | `number` | The interval for `PageUp` and `PageDown`. Defaults to `step`. |

A literal is `{ literal: ':' }`. Screen readers do not hear it.

**The step grid holds the multiples of the step,** not `min` plus multiples. With `min: 1`,
`max: 12` and `step: 2`, the grid is 2, 4 … 12. A value off the grid snaps to the next grid
value in the direction of the step: with `step: 15`, `07` steps up to `15` and down to `00`.

## The model

`v-model` is a `SegmentValues`: a record of each Segment's value by `key`, with `null` for an
empty Segment. AM is `0` and PM is `1` in `['AM', 'PM']`, because an Option Segment's value is
`min` plus the index of the name.

- **The model changes when a Segment is done.** Type `1` in a 24-hour hour and the Segment
  shows `1` with `data-pending`, but the model keeps the old hour: `13` and `19` are still
  possible. The second digit, a separator, `Enter` or leaving the Segment commits it.
- **A write from outside replaces the Pending Digits** of the Segment whose value it changes.
- **The component never changes a value that you write.** Only the user's input does.

## Props

| Prop | Type | Default | What it does |
| --- | --- | --- | --- |
| `modelValue` | `SegmentValues` | `{}` | `v-model`. A missing key reads as `null`. |
| `layout` | `SegmentLayout` | — *(required)* | The Segments and literals, in order. |
| `id` | `string` | — | Goes to the first Segment, so a `<label for>` focuses it. |
| `disabled` | `boolean` | `false` | Disables every Segment. |
| `readonly` | `boolean` | `false` | Keeps the values. The Segments can still take focus. |
| `invalid` | `boolean` | `false` | Sets `aria-invalid` on every Segment and `data-invalid` on the root. |
| `emptyText` | `string` | `'Empty'` | What a screen reader hears for an empty Segment. Pass it in the language of the page. |
| `parse` | `(text: string) => SegmentValues \| null` | — | Reads pasted text as values. Without it, a paste does nothing. |

Other attributes go to the root: `aria-label`, `aria-labelledby`, `class`.

## Events

| Event | Payload | When |
| --- | --- | --- |
| `update:modelValue` | `SegmentValues` | A Segment is done, is emptied, or a paste fills the Segments. |
| `focusSegment` | `string` | A Segment takes focus. |
| `leave` | — | Focus leaves every Segment. Focus that moves between Segments, or a switch to another window, is not a leave. |

## Slots

| Slot | Props | Content |
| --- | --- | --- |
| `segment` | `segment`, `props` | Replaces one Segment. Bind `props` on an `<input>`: they carry the ARIA, the value and the key handlers. |
| `literal` | `text` | The content of one literal. |
| `suffix` | — | Content after the Segments, inside the box, such as an icon. |

## Exposed

| Member | Type | What it does |
| --- | --- | --- |
| `focus` | `(key?: string) => void` | Focuses the Segment with this key, or the first Segment. |
| `clear` | `() => void` | Empties every Segment. |

## Keyboard

| Key | In a Segment |
| --- | --- |
| `0`–`9` | Fills the Segment. When no other digit can follow, focus moves to the next Segment. |
| A letter | Picks the option whose name or alias starts with it. A letter in a number Segment picks it in the layout's Option Segment. |
| A separator, such as `:` or `.` | Commits the Segment and moves on. Right after an automatic move, it does nothing. |
| `ArrowUp` / `ArrowDown` | Steps by `step` and wraps. An empty Segment starts at its first value going up and its last going down. |
| `PageUp` / `PageDown` | Steps by `pageStep`. |
| `Home` / `End` | Goes to the first or last value on the step grid. |
| `Backspace` | Removes the last Pending Digit, then empties the Segment, then moves back. |
| `Delete` | Empties the Segment. |
| `ArrowLeft` / `ArrowRight` | Moves to the Segment on that side. |
| `Tab` / `Shift+Tab` | Moves through the Segments, then out of the field. |
| `Enter` | Commits the Pending Digits. The key then does what it does in the page. |

Keys with `Alt`, `Ctrl` or `Meta` pass to the page.

A paste on any Segment goes through `parse`. A click after the last Segment, or on the
`suffix`, focuses the first empty Segment, else the first Segment. A click on a literal or
before the first Segment focuses the nearest Segment. A control in the `suffix` keeps its own
click.

## Accessibility

The root is a `role="group"`. Name it with `aria-label` or `aria-labelledby`.

Each Segment is an `<input role="spinbutton">` with `aria-label` from `label`, `aria-valuenow`,
`aria-valuemin`, `aria-valuemax` and `aria-valuetext`. The value text is the padded number or
the option name, or `emptyText` while the Segment is empty. Number Segments use
`inputmode="numeric"`, so phones show a number pad.

The component ignores keys during an IME composition and reads the committed text when the
composition ends. NFKC normalization turns full-width digits, such as `０９` from a Japanese
IME, into `09`.

## Styling

The root has the class `segment-input`, which `assets/css/components/input.css` styles as a
field box, as it styles `.inputtext`. A `class="invalid"` on the component gives the box the
invalid border.

| Hook | Element |
| --- | --- |
| `[data-slot="segment-input"]` | The root. Also `[data-disabled]`, `[data-readonly]` and `[data-invalid]`. |
| `[data-slot="segment-input-segment"]` | Each Segment. `[data-type]` is its key; also `[data-empty]` and `[data-pending]`. |
| `[data-slot="segment-input-segments"]` | The row that holds the Segments and literals. |
| `[data-slot="segment-input-literal"]` | Each literal, with `data-type="literal"`. |

## Gotchas

- **The Segments always run left to right,** also in an RTL page. `ArrowRight` moves to the
  next Segment in every direction.
- **Each Segment is a `Tab` stop.** A field with three Segments takes three presses of `Tab`.
- **No value depends on another.** A day Segment cannot limit itself to the days of the month
  that another Segment holds.
- **There is no hidden form input.** The component does not submit in a native `<form>`.

Worked examples are in `pages/playground/time-picker.vue`.
