---
status: accepted
---

# TimePicker is a Segment Input, not a Masked Input

`TimePicker` renders a `SegmentInput`: one `role="spinbutton"` input for each part of the time,
in the order that the locale writes it. The columns in its popover are a pointer aid. The
keyboard and screen readers use the Segments.

## Why

1. **A mask has one caret for several values.** The masked field found the active column from
   the caret. It read the caret back on `keyup`, and it saved and restored the selection around
   each write, because imask moved the caret to the end. Each Segment is its own input, so the
   focused input is the active Segment.
2. **A screen reader heard one string.** The field announced `09:MM`, placeholder letters
   included. A spinbutton announces its name, its value and its range: "hour, 9".
3. **The arrow keys went the wrong way.** The columns were listboxes, so `ArrowUp` moved to the
   previous option, a smaller number. A spinbutton goes up on `ArrowUp`, as a native time input
   does.
4. **A mask cannot follow the locale.** `HH:MM` is fixed. Japanese 12-hour time puts 午後
   before the hour, and English puts PM after the minute. The Segment layout comes from
   `Intl.DateTimeFormat.formatToParts`.

## Considered options

- **Keep the mask and add AM/PM to it.** Rejected; it keeps the caret bookkeeping, the single
  announcement and the fixed order.
- **A Time Input with no popover, as in ui-sdk.** Rejected for now; the schedule dialog's users
  pick quarter hours with the pointer. The columns stay, as a pointer aid only.
- **Fill empty Segments with `00` on leave, as the mask did.** Rejected; a cleared hour became
  midnight, a valid time that nobody entered. A Partial Entry now reverts to the model.

## Consequences

- **`TimePicker` no longer uses `useMask`.** Its exposed `instance`, `masked` and `typed` are
  gone; it exposes `focus` and `clear`.
- **Each Segment is a `Tab` stop.**
- **The default clock follows the locale.** An English page shows 12-hour time.
- **`v-model` keeps its shape.** It carries a 24-hour `HH:mm`, or `''`. Call sites did not change.
