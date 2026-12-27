# DatePicker — design

Why `DatePicker` and `DateRangePicker` are built the way they are. For how to *use* it — props, the typed shapes,
keyboard, a11y — see [README.md](./README.md).

`DatePicker` is the composition layer: `Popover` opens and positions,
[`MaskedInput`](../masked-input/README.md) takes text, [`Calendar`](../calendar/DESIGN.md) is
the grid. It holds none of those three jobs itself, which is the same split
`base/select/DESIGN.md` already paid for. `DateInput.vue` adds the per-period masks and parsers, and the
combobox wiring of the field. It is a file of its own because `DateRangePicker` has two of these fields
above one Calendar. It is internal: the pickers add the Popover and the hand-off of the focus.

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

The mask in `DateInput` carries `:key="`${period}${separator}`"`, so either prop changing remounts it with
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

A consumer that uses a sentinel year to mean "no end date" — `DateRangeFilter` writes 9999 —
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

## A date range is one model

`DateRangePicker` has one `v-model` with `{ start, end }`, and not `v-model:start` and `v-model:end`.

A pick in the Calendar can change both dates. With two models that is two events, and after the first one the
parent has the new start with the old end. A parent that compares the dates then reports an error that the
user did not make. A third event for both dates avoids that, and makes a worse trap: a page that binds only
the two models gets the typed dates, and loses each pick without an error.

A parent may have to know which date is new, for example to round only that one. A date that stays in its
period therefore keeps its `Date` object, and `===` answers the question. The Calendar gives both dates of a
range as new objects at midnight, so without this rule a pick of the end also removes the time of the start.

### A new start keeps the end

A picked start that the old end fits changes the model at once, and the next pick is another end. The first
version emptied the end field after each new start, as ui-sdk does. The user then had to pick the same end again,
although a typed start and a pick from the end field each change only one date.

The end field cannot show the old end without that change. The two fields then show a finished range that the
page does not have, and a click outside removes the start again. So a field with a date always has the date of
the model, and an empty end field says that the range is not finished.

When no end fits the start, the start is not in the model and the end field is empty. The model still has the old
range, so a popover that closes too early brings it back. The picker does not take the start as the end too, and
does not move the end by the same number of days: the user chose neither of them. It does not give a start after
the end as a typed one does, because a click must not make an error.

The focus and the page stay on the picked day until the user goes to a field. The Calendar then shows the date of
that field. When the user pages to another month and comes back to the same field, the page does not change.

The picker does not move the focus to the end field by itself, although the user could then type the end over its
selected text. After `Enter` on a day, the arrow keys would no longer be in the grid. A phone would open its
keyboard over the Calendar. And a click from a screen reader looks like one from a mouse.

The cost is one more change for a user who picks both dates, and no undo: `Escape` closes the popover and leaves
the new start, as it does for a typed one.

### A start that waits for its end

The picker keeps that start apart from the field that the user is in, and derives the Pending Start of the
Calendar from the two. The first version had one ref for both. The Calendar drops the Pending Start when the
range changes, so a typed end also lost the field. The picker put it back one tick later, and each typed end
drew every day again without need.

"No end date" completes such a start without a pick, and the picker does not know that control. In a place
of its own, a click on it closes the popover, and the start is gone before the control changes anything. The
app's `Checkbox` with a label stops its click, so it worked there by accident. In the slot, the control is
part of the reference of the Popover, and a click there is inside. The slot also gives the start: a parent
that sets only the end gets a second change for the start, which is the wrong pair in between again. A parent
that writes another start with the fixed end, such as a saved range that arrives late, keeps its own.

## Out of scope

- **Time of day.** `Calendar` has no time support, so a `showTime` prop would do nothing.
  `granularity` is reserved for the react-aria sense of the word.
- **The last day of a period.** `DateRangePicker` gives the first day of the end period, as the Calendar
  does. Only the consumer knows whether it needs the last instant for a query. See
  [ADR-0008](../../../../docs/adr/0008-calendar-period-value-is-the-period-start.md).
- **Presets and "no end date".** `end-fixed` is all that the picker knows of the second one. In this app,
  `DateRangeFilter` has both.
- **Locale-aware formatting.** `separator` is one character, not a format string. A real
  locale format would want the field, the mask and the Calendar's labels to agree, which is a
  larger change than a prop.
