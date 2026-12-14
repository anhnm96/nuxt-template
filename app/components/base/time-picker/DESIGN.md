# TimePicker — design

Why this component is built the way it is. For how to *use* it, see [README.md](./README.md).
Why it is a Segment Input and not a Masked Input is in
[ADR-0023](../../../../docs/adr/0023-time-picker-is-a-segment-input.md).

## The columns are a pointer aid

The Segments are spinbuttons, so a keyboard or screen-reader user can do everything with them.
The columns add nothing for those users, and two focus models for one field would be one too
many. So focus never enters the popover, plain `ArrowDown` steps the hour instead of opening
the popover, and the field carries no combobox role.

The columns keep `role="listbox"` and `role="option"` with `aria-selected`, so a screen reader
in browse mode can still read and click them.

A disabled option has `aria-disabled`, not `disabled`. A browser may not send the `mousedown`
of a disabled button to the column, so the column could not cancel it, and focus would leave the
field.

## The selection stays centred

`ArrowUp` adds to a Segment, as a spinbutton does, and each column lists its values in
ascending order from the top. So `ArrowUp` moves the selected option down its column. Both
conventions stay. A column that starts at 23 is slow to read. An `ArrowUp` that subtracts
breaks the spinbutton contract that screen readers announce.

Instead, each column scrolls the selected option to its centre at once, as a wheel picker
does. The selection stays still and the values move under it. Near the ends of a column, the
selection moves, because the column does not scroll past its first or last option. The scroll
is not smooth: a smooth scroll is slower than a held arrow key. `scrollIntoView` is not used,
because `block: 'center'` also scrolls the page.

## It does not use the shared listbox

`Select` and `Autocomplete` share `useOptionList`, `useListboxOpen` and `base/listbox/`. These
columns share none of it. They have no Active Option, because no key moves through them. Their
options are a fixed range with no accessors, Keys, Groups or filter. Each column belongs to a
Segment, and the focused Segment marks its column.

## The model waits for a complete time

`values` holds the Segment values, Partial Entry included. `time` carries only a complete time
or `''`, so a form schema never sees half a time. This follows ADR-0015's rule for a bound Typed
Value: a Partial Entry keeps the last complete value, and leaving the field reverts the field
to it.

The old field filled an empty Segment with `00` on blur. A cleared hour then became midnight,
which is a valid time that the user never entered.

SegmentInput emits `leave` when focus leaves every Segment; see its DESIGN.md.

## The model is compared through the format

A written `'09:30:15'` in a field without seconds shows `09:30`. Comparing `'09:30:15'` with
`'09:30'` as text would find a change and rewrite the model. Both sides go through
`timeToValues` and `valuesToTime` first, so the component never rewrites a value that it shows
unchanged.

## Range disables, it does not clamp

`min` and `max` set `data-invalid` and disable column options. They never change the model,
as Calendar never changes its own (ADR-0007). An option is disabled when no time that the Segment
values can still become is in range. `possibleHours` lists the 24-hour hours that the hour and
AM/PM Segments allow, so an hour with no AM/PM yet counts both halves of the day. It and `reachable` live in
`timeSegments.ts`, beside `hourOf`, so the 12-hour rules stay in one file.
