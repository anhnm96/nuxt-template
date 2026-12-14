# SegmentInput — design

Why this component is built the way it is. For how to *use* it, see [README.md](./README.md).

`TimePicker` is the only consumer today. The model and the keyboard come from ui-sdk's Date
Input (`packages/core/src/components/date-input/` in ui-sdk), with the date fields taken out.

## The model knows nothing about time

`segmentModel.ts` holds pure functions over one `SegmentSpec`: type a digit, type a letter, step,
remove. Time lives in `base/time-picker/timeSegments.ts`, which builds the layout from `Intl`
and converts the values to `HH:mm`.

A date input is the second plausible consumer. It is the reason for the split, and it is also
what the split does not cover yet: a day Segment needs a `max` that depends on the month and the
year. Add that, as a function of the other values, when a date input needs it, not before.

## Each Segment is a real input

The alternatives were one text input with a mask, or
`contenteditable` spans. One input reads the active Segment from the caret. That needs the caret
read back on `keyup`, a selection snapshot around each mask write, and screen readers then hear
one string with placeholder letters. A `contenteditable` span gets no `inputmode`, so phones
show a full keyboard.

A real `<input>` per Segment gives native focus, `Tab` order, `inputmode` and a spinbutton role.
The cost is a `Tab` stop for each Segment, which native time inputs also have.

## The browser never writes a Segment's text

`beforeinput` is cancelled for every edit, and the composable decides the next text. The
browser still writes text in two cases: an IME commit, which is not cancelable, and an edit that
sends no `beforeinput`. `adopt` reads that text, takes its digits after NFKC, and writes the
state's text back. `keydown` handles `Backspace` and `Delete` itself, because WebKit sends no
`beforeinput` when a field has nothing to remove.

## A local copy of the values

`useSegmentInput` keeps `current`, a copy of the model that a write updates at once. A
controlled `v-model` updates its prop only after the parent renders. One keystroke can fill two
Segments: `0930` from an IME, or a done digit followed by a separator. The second write must read
the first, so the composable reads `current` and never the prop.

## Pending Digits are held back

A digit that another digit can still follow stays out of the model. Otherwise typing `13` in an
hour would report `01:…` and then `13:…`, and a form would validate a time the user never
meant. The Segment shows the Pending Digits with `data-pending` until the second digit, a
separator, `Enter` or a `focusout` commits them.

## The component owns the leave

A consumer that reverts a Partial Entry needs to know when focus leaves the whole field, not one
Segment. `focusout` fires between two Segments too, and during it the next element does not
have focus yet. So the composable checks `document.activeElement` one task later and emits
`leave` only when it is outside the root. A switch to another window keeps
`document.activeElement` in the field, so it is not a leave.

## Direction

The Segments sit in a `dir="ltr"` row. In an RTL page a flex row would reverse them, and
`16:05` would read `05:16`. The order inside the row is the order of `Intl`'s `formatToParts`,
which is logical, not visual. For an Arabic locale with AM/PM, the period therefore shows on
the right, where bidi text would put it on the left. Fixing that needs the visual order of the
parts, which `Intl` does not give.

`ArrowLeft` and `ArrowRight` follow document order, which is the order on screen inside the
row.

A click after the last Segment means the space to the right of it, also in an RTL page. That
space acts as the empty part of a text box, so the click starts the entry at the first empty
Segment. A click on a literal is aimed at a Segment, so it goes to the nearest one.

## The step grid anchors at 0

`stepValue` snaps to the multiples of the step, not to `min` plus multiples. A 12-hour hour runs
from 1 to 12. With a grid anchored at `min`, `step: 2` would give 1, 3, 5, which are the odd
hours of a 24-hour clock. Anchored at 0, it gives 2, 4 … 12, and 12 is hour 0.

## Known limitations

- **No dependent bounds.** See the first section.
- **No hidden form input.** The app's forms use vee-validate, not native submission.
- **A letter in a number Segment goes to the first Option Segment that matches it.** That is
  right for `9p` in a time. A layout with two Option Segments, such as month names beside AM/PM,
  would need the spec to name the target.
- **`Home` and a 12-hour column disagree on the first hour.** `Home` gives the first grid value,
  1, and the column starts at 12.
