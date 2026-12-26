# DatePicker — design

Why this component is built the way it is. For how to *use* it — props, the typed shapes,
keyboard, a11y — see [README.md](./README.md).

`DatePicker` is the composition layer: `Popover` opens and positions,
[`MaskedInput`](../masked-input/README.md) takes text, [`Calendar`](../calendar/DESIGN.md) is
the grid. It holds none of those three jobs itself, which is the same split
`base/select/DESIGN.md` already paid for. `DatePicker.vue` adds the per-period masks and
parsers, and the focus and combobox wiring between the field and the Calendar.

## No app-level dependencies

The component formats dates with plain `Date` arithmetic and `quarterIndexOf` from
`base/calendar/utils.ts`. It does not use `$dayjs`, and the separator is a prop rather than
the app's `DATE_SEPARATOR`.

That is not stylistic. `base/` has no imports from app code anywhere, and a base component
reaching for a Nuxt plugin global and an app constant would be the first exception — in
exchange for four `format` calls and one `'.'`. Making the separator a prop also removed a
silent assumption: a reusable date control that hardcodes one locale's separator is
under-specified, not neutral.

## The mask is rebuilt, never reconfigured

`MaskedInput` reads `maskOptions` once, when it mounts. Everything follows from that.

The field carries `:key="`${period}${separator}`"`, so either prop changing remounts it with
a fresh mask. That is the whole mechanism — there is no update path, and adding one would
mean reaching into `imask` state that the composable owns.

It is also why `min` and `max` are absent from the mask options. Two reasons, and the second
is the decisive one:

- `imask` refuses the final character of an out-of-range value, so a valid-but-out-of-bounds
  date shows as `2026.01.0_` while the user is still typing. [ADR-0007](../../../../docs/adr/0007-calendar-never-mutates-its-model.md)
  says the component keeps such a value and shows it rather than correcting it.
- They could not work anyway. A later change to `minDate` would never reach a mask that was
  read at mount. Bounds live in the Calendar, which disables the cells, and in the schema.

## Parsing is by hand, not by `dayjs`

Each period has an explicit `parse`, not `dayjs(text, format, true)`. The app does not load
the `customParseFormat` plugin, and without it strict parsing falls back to `Date`'s lenient
parser, which accepts text that is not a date at all.

The `date` parser also checks its own result:

```ts
const parsed = new Date(year, month - 1, day)
const isReal = parsed.getFullYear() === year
  && parsed.getMonth() === month - 1
  && parsed.getDate() === day
return isReal ? parsed : undefined
```

Without that, `2026.02.31` rolls into 3 March and the field silently agrees with a date the
user did not type.

## The year runs to 9999

The mask accepts 1900–9999 rather than a plausible 1900–2099, because `MaskedInput` writes a
corrected Typed Value back through `v-model` (ADR-0015). A capped mask does not merely *show*
a larger year wrongly: it rewrites the model to the cap.

A consumer that uses a sentinel year to mean "no end date" — `DateRangePicker` writes 9999 —
would have its sentinel silently turned into 2099, and its `isUnlimited` check would stop
recognising it on the next load. The cap is a model bug wearing a formatting bug's clothes.

## Focus and the combobox contract

Opening the popover does **not** move focus. The field stays the primary control, the mask
keeps receiving keystrokes, and `ArrowDown`/`ArrowUp` is the gesture that enters the grid —
opening it first if it is shut, so one keypress does both.

The reasoning, and the ARIA that goes with it, is in
[ADR-0005](../../../../docs/adr/0005-calendar-uses-roving-tabindex.md). Three mechanisms here
implement it:

- Building on [`usePopover`](../popover/README.md) rather than on `Dropdown`, so nothing
  competes for `ArrowDown` while `Escape`-to-dismiss still works. Same seam
  [ADR-0001](../../../../docs/adr/0001-select-uses-aria-activedescendant.md) opened for
  `Select`, and [ADR-0013](../../../../docs/adr/0013-popover-mechanism-is-separate-from-dropdown.md)
  generalised.
- `role="combobox"` with `aria-haspopup="grid"` and a gated `aria-controls`. `aria-expanded`
  alone is unsupported on the implicit `textbox` role, and a blanket `aria-haspopup="true"`
  would announce a menu rather than the Calendar's grid.
- `v-trap-focus.manual.no-restore` keeps the popover's tab ring without the directive's
  default grab of focus on mount, which is right for a modal dialog and wrong over a field.
  `.no-restore` leaves focus restore to the Popover, which restores only when focus is in the
  grid at close. The directive's own restore also ran after a click on empty page space, and
  pulled focus back into the field.

Entering the grid waits one tick, for the popover to mount the Calendar. `focus()` then waits for the
Calendar's own render.

## Closing after a pick

The popover closes on the Calendar's `select` event, not on `update:modelValue`. A second
click on the selected day means "that one" and writes nothing, so the model event does not
fire for it and the popover stayed open.

## Out of scope

- **Time of day.** `Calendar` has no time support, so a `showTime` prop would do nothing.
  `granularity` is reserved for the react-aria sense of the word.
- **Ranges.** `DateRangePicker` composes two of these and owns the pairing — which end is
  which, and how an end date rounds to the end of its period, is something only the range
  knows. See [ADR-0008](../../../../docs/adr/0008-calendar-period-value-is-the-period-start.md).
- **Locale-aware formatting.** `separator` is one character, not a format string. A real
  locale format would want the field, the mask and the Calendar's labels to agree, which is a
  larger change than a prop.
