# Calendar — design

Why this component is built the way it is. For how to *use* it — props, slots, keyboard —
see [README.md](./README.md).

Terms in Title Case are defined in [CONTEXT.md](../../../../CONTEXT.md). Architectural
rationale lives in
[ADR-0005](../../../../docs/adr/0005-calendar-uses-roving-tabindex.md),
[ADR-0006](../../../../docs/adr/0006-calendar-selection-mode-is-an-enum.md) and
[ADR-0007](../../../../docs/adr/0007-calendar-never-mutates-its-model.md).

## Purpose

An inline date grid. The two pickers in [`base/date-picker`](../date-picker/README.md) wrap it:
`DatePicker` and `DateRangePicker` compose `Popover` + `MaskedInput` + `Calendar`, and
`Calendar` is the grid alone.

Splitting it this way follows the decision `base/select/DESIGN.md` already paid for: opening,
closing, teleport, floating-ui positioning, click-outside and focus restore are the
**Popover's** job, not a control's. Text entry is its own problem with its own solution (`MaskedInput` +
`imask`), and bundling it here would mean the grid couldn't ship until parsing was solved.
It also serves a real use case on its own — `app/pages/schedule/` wants an always-visible grid.

## Shape

```
base/calendar/
  Calendar.vue         mode narrows v-model; owns the texts; provides context
  CalendarHeader.vue   paging buttons; month/year buttons from Intl.formatToParts; the live region
  CalendarDayGrid.vue  one month: weekday header, week-number column, the two slots, the band of a range
  CalendarPanel.vue    the months, the quarters or the years
  CalendarCell.vue     the button of one period, in every view
  useCalendar.ts       the deep module: Visible Date, tab stop, cells, keymap, commit
  utils.ts             pure date maths — no Vue, no props, fully testable alone
  context.ts           createContext, per the accordion/carousel/dnd/select house pattern
```

**The four views are one grid.** They differ in two numbers, both in `utils.ts`: the columns of a
row, and the months of a page. A page is one month for days, twelve for months and quarters, and
144 for years. A view also has the name of the period that its cells show, so the Terminal View is
the view whose name is `period`, and there is no table that maps one to the other.

The first version had a component, a roving state and a select function for each panel, and a
second keymap beside the one of the day grid. Each rule was therefore written two to four times,
and two of the copies were wrong: the year panel did not follow the model, and paging it did not
report a new Visible Date.

`utils.ts` is in `nuxt.config.ts`'s component-scan ignore list, so it is not auto-registered.
`app/pages/schedule/` builds its month from `buildMonthMatrix` too.

## One date type

`v-model` carries `Date` at **local midnight**, in the browser's local timezone, and that is
not configurable.

A `Date` is an *instant*, not a day, so this is the less correct model — a civil
`{ year, month, day }` (what reka-ui and Temporal converge on) cannot be off by a day. It was
rejected because the call sites already hold `Date`, inside a vee-validate/valibot stack
that holds `Date` too. A second date type would grow a conversion layer at every one of
them, and the mixed vocabulary would cause more bugs than the timezone edge case will in
an app shipping `en` and `ja`.

The accepted cost: `.toISOString()` on an emitted value returns the previous day in JST.
`formatDateTime` in `app/utils/date.ts` is the sanctioned serializer.

**Everything compares at day granularity**, including `minDate`/`maxDate`. This is not
tidiness: `:max-date="new Date()"` is the most common thing anyone will write, and it carries
a time of 15:42 — at instant granularity that disables *today*. It also deletes the
`.endOf('day').isBefore(...)` gymnastics an instant-granular comparison forces on every
caller.

The consequence to know: an emitted array can hold mixed precision — our midnights alongside
timestamps the parent supplied and we refuse to rewrite (ADR-0007). Nothing breaks, because
comparison is day-granular everywhere, but `dates.includes(someDate)` returns `false` and will
confuse the first person who tries it.

## Intl for display, whole numbers for arithmetic

Every string a human reads comes from `Intl`. It is in the runtime, it works for locales the app has
never heard of, and it gives the exact glyphs the design calls for: `S M T W T F S` for `en-US`,
`日 月 火 水 木 金 土` for `ja-JP`. dayjs needs an import for each locale, and it can only change
the first day of the week through `updateLocale`, which changes it for the whole app.

### Period numbers

`periodNumber(date, period)` counts: days since 1970, months since year 0, quarters since year 0, or
the year. Consecutive periods have consecutive numbers, and `periodStart` is the inverse. A
comparison is then `<`, an arrow key is `+ 1` or `+ columns`, a bound is `Math.min`, and the
selection is a `Set`. The same line of code is right for a day and for a quarter.

The idea is from ui-sdk, which counts days in this way under its ISO strings. The strings themselves
did not come along; see "One date type".

The count of days reads the local year, month and day, and then uses UTC. A UTC day always has 24
hours, so a change to summer time cannot move a day.

**dayjs did this work before.** It was correct for the start of a period and wrong for the end: in a
time zone that sets its clock back at midnight, `endOf('day')` returns the first of the two
23:59:59, one hour early. A `Set` of numbers is also much cheaper than `isSame` for each pair of a
cell and a selected date.

### The header is built from `formatToParts`

```
en-US  →  [month:"September", literal:" ", year:"2026"]
ja-JP  →  [year:"2026", literal:"年", month:"9", literal:"月"]
```

**The order is reversed.** The header renders these parts in the order `Intl` returns them,
wrapping `month` and `year` as buttons and literals as text — so `[September][2026]` and
`[2026]年[9]月` both come out right with no conditional in the template.

This is why there are no separate `#month` / `#year` slots, and why `format('MMMM YYYY')`
would have been wrong: it hardcodes the English order for every locale.

The literal spans carry `whitespace-pre` (flex would collapse English's separating space) and
the buttons carry minimal horizontal padding, so 年 and 月 sit flush against their numbers.

### The Visible Date is the only source of the page

Every view computes its page from the Visible Date. A second state for the page of a panel goes
stale: the year panel had one, so it did not follow a new model value or a controlled
`visibleDate`. Paging a panel therefore changes the Visible Date, and `update:visibleDate` reports it.

A Navigational Panel must still let the user change their mind, so `Escape` undoes the paging in that
panel. A year that the user picked stays: the pick opens the month panel, and that panel starts from
the new date.

`Escape` undoes only what the user did. A date can arrive while a panel is open, for example when the
user types one in the field of the `DatePicker`. It ends the paging, and `Escape` then shows its month.

## `locale` and the texts come from vue-i18n

`locale` is a *formatting context*, not a string to display: it drives weekday names, month names
and the header's year/month ordering at once. There is exactly one correct value app-wide, and it
changes at runtime with the language switcher.

The texts have the same source. `labels` replaces them one by one, and it once had English defaults
with no lookup. Every consumer forgot it, so a Japanese page announced "Previous month" and
"2026年9月14日月曜日, selected". The failure is **silent and invisible to the people writing the
code**, because nobody sees an `aria-label` in review. A prop with an English default is the wrong
shape for such a text.

Without the i18n plugin, `useI18n` throws, as in `Select`, `DatePicker` and `TransferList`. There is no
fallback for a missing plugin. The app always has it, so a guard would serve only the specs, and
they install it with `testI18n` from `tests/utils/i18n.ts`.

## `weekStartsOn` is hardcoded to 0, not derived

Deriving it from `locale` is the principled answer, and `Intl.Locale.prototype.getWeekInfo()` can do
it: Node 24 and Chromium have it. The payoff today is **zero**. Both locales of the app, `en` and
`ja`, start on Sunday, so the derived value is `0` in every case the app can reach.

Do it when a Monday-start locale is added. It is one line, and a browser without the method gets the
`0` of today. Until then the prop is the escape hatch.

## Fixed weeks

`fixedWeeks` defaults to `true`: always 6 rows. The natural count is 4–6 (4 only for a non-leap
February starting exactly on the week-start day).

Paging is a rapid, repeated gesture. With natural rows the next/prev buttons and everything
below the grid move vertically between clicks, so the button you are aiming at shifts out from
under the cursor — the same class of problem as the hover-scroll jitter `Select` fixes. It also
means the `DatePicker` popup would resize and floating-ui reposition on every page.

A boolean defaulting `true` is an awkward shape — the off switch is `:fixed-weeks="false"`,
unreachable by attribute syntax. That wart is paid at the rare call site that wants natural
rows. Defaulting `false` pays it at *every* call site, as a grid that jumps until someone
files a bug.

## Outside Days are selectable

Dimming already says "another month"; a cell you can see and can't click is more frustrating
than one that does something mildly surprising. `fixedWeeks: true` puts up to eleven of them
on screen, so this matters.

**Outside and Disabled must not look alike.** Both default to "dim" in most designs, but they
behave oppositely — one is fully clickable, the other inert. Two states that look identical
and respond differently is worse than either looking wrong. So: Outside is normal colour at
reduced opacity and **keeps its hover tint**; Disabled is a different muted colour with **no
hover response**. The hover response is the discriminator, learned in one gesture. Nuxt UI
renders both as `text-muted`; that is the collision, and diverging from it is deliberate.

### "Visible" means "in the month being drawn"

Selecting an Outside Day pages the grid to that day's month (single mode). Under the literal
reading — *visible* meaning *painted somewhere on the grid* — clicking `1` in September's
trailing row would leave you on September with your brand-new selection rendered **dimmed**,
so the thing you just chose looks disabled. Hence the other reading.

Multiple mode follows nothing, so there the Outside Day is simply added and the grid stays
put. That is the right behaviour: paging-free accumulation across a month boundary is what
that row is good for.

## Visible Date ownership

Internal by default; `v-model:visibleDate` is an opt-in override. The follow rule reads **the prop**,
not a `defineModel` ref: a `defineModel` fallback becomes defined the first time we page, which would
silently switch the rule off after one click.

The follow rule is: a model value from outside moves the grid, in single mode only, and never when
the parent owns the Visible Date. **The single/multiple asymmetry is deliberate** and will look like
something to simplify: in multiple mode the user is deliberately accumulating dates across months,
and a grid that yanked itself back on every click would make that nearly unusable.

A pick by the user is not the follow rule. A picked Outside Day always asks for its month with
`update:visibleDate`, also when the parent owns the Visible Date. The parent decides, but it must know.

With no selection, the grid opens on the month in bounds that is nearest to today. The month of today
is wrong for a birth date or for a season next year: every day in it is disabled. With a selection it
opens on that selection, also out of bounds, because ADR-0007 shows such a value.

## Week numbers

ISO 8601, labelled by **the ISO week of the row's Thursday**.

With `weekStartsOn: 0` a displayed row straddles two ISO weeks, because ISO weeks run
Monday–Sunday. Concretely, in September 2026's first row:

```
Sun Aug 30 2026   ISO W35   ← first cell
Thu Sep 03 2026   ISO W36
Sat Sep 05 2026   ISO W36   ← last cell
```

The cell holds one number. The Thursday rule is not an arbitrary tiebreak — it is the ISO
definition itself (a week belongs to the year containing its Thursday), reused to settle a
question ISO does not answer. It picks the week holding six of the row's seven days, and is
correct unchanged for every `weekStartsOn`: with a Monday start the row *is* a whole ISO week
and its Thursday is simply inside it.

Locale week numbering was rejected. Its numbers always match its rows — it has none of the
inconsistency below — but if someone turns this column on, "W36" needs to mean what it means
in the spreadsheet they are cross-referencing. Internally consistent and externally wrong is
the worse trade; the column exists precisely to talk to the outside world.

**The accepted cost, so nobody "fixes" it:** with `weekStartsOn: 0`, the first cell of a row is
not in the week the row is labelled with. Click Sun Aug 30 in a row marked W36 and you have
selected a day ISO calls W35.

The cell is `role="rowheader"` and is **not focusable or clickable**. A `gridcell` there would
give every row a phantom eighth day for arrow keys to walk into and screen readers to announce
as selectable. Week-click-selects-the-week is out of scope: nobody has asked for it.

## Cell structure

```html
<td role="gridcell" :aria-selected="isSelected">
  <button type="button" :disabled="isDisabled" :aria-disabled="isUnavailable"
          :tabindex="isTabbable ? 0 : -1" aria-label="14 September 2026, selected"
          data-selected data-today data-outside data-unavailable>14</button>
</td>
```

A focusable `<td>` with no inner element was the first draft. It loses because the design puts
a **circle inset within the cell**, and a focusable `td` draws its focus ring around the whole
rectangle. react-aria and Nuxt UI both use an inner element for the same reason.

`aria-selected` is hoisted to the `td` because it is **invalid on `role="button"`**; both those
libraries do the same. Since focus sits on the child, the state is *also* appended to the
button's `aria-label` rather than trusting the `td`'s attribute to be announced.

Unlike those libraries this is a **native `<button>`, not `<div role="button">`**, because it
maps the disabled/unavailable split straight onto platform primitives:

| | mechanism | effect |
| --- | --- | --- |
| Disabled Day | native `disabled` | unfocusable, unclickable — free |
| Unavailable Day | `aria-disabled="true"` | focusable, announced — free |

With a `div` both are hand-maintained and the failure is silent. It also restores
`SelectControl`'s convention — native attribute for `disabled`, `aria-` for the softer state —
which a focusable `td` would have forced us to break.

**Every cell's accessible name is the full date**, not "14". Announcing a bare number is the
single most common calendar a11y failure.

**Today has `aria-current="date"`.** Bold and colour do not reach a screen reader. `aria-selected` is
left out of a cell that is not selected, as the APG example does. ui-sdk writes `false` there, and
some screen readers then say "not selected" on each day.

**The heading buttons are named after what they show**: "September, Choose month". With "Choose month"
alone, a user of speech input who says "click September" finds nothing (WCAG 2.5.3), and nobody hears
which month is open.

Explicit `role="row"` / `columnheader` / `rowheader` are required: `role="grid"` on the
`<table>` overrides native table semantics, and the implicit roles are stripped. A spec covers
this — it is invisible in the rendered DOM.

A panel is a `div`, so it has no native rows. Each panel puts its cells in `role="row"`
wrappers, because a `gridcell` whose parent is the `grid` itself is invalid ARIA.

## Disabled vs Unavailable

Not a styling distinction. Adopted from react-aria, where:

- **Disabled** — outside `minDate` and `maxDate`. Not selectable, **not reachable by keyboard**.
- **Unavailable** — a real, relevant date you can't have. Not selectable, **but focusable and
  announced**.

The split earns its keep on the screen reader. Arrowing across a month and hearing *"September
15, unavailable"* on a fully-booked day is information. Hearing it for every date past
`maxDate` is noise. The strikethrough matches: you strike through something that is *there*
and crossed out.

Range mode adds a third state, **Out of Reach**, for a free day that the next pick cannot take. It behaves
as Unavailable and looks as Disabled; see [Range mode](#range-mode).

A bound wins over `isDateUnavailable`: neither is selectable, and "not reachable" is the stronger
claim.

An Invalid Date is no bound. A form with an empty date field gives one, and a comparison with it is
always false, so without this rule it disabled every day.

Selected + Unavailable exists (ADR-0007 forbids stripping invalid values) and renders as ring
*and* strikethrough. The signals are independent, so they compose without a special case.

### There is no predicate for Disabled

A Calendar once had `isDateDisabled` too, for days that the keyboard skips. It is gone, and it should
not come back without a consumer that needs it:

- **It hides information.** Its days were skipped in silence, so a keyboard user could not find out
  why Sunday is missing. `isDateUnavailable` answers that, and it is one way to say one thing.
- **It breaks movement.** The days that the keyboard may reach were no longer one range. Each arrow
  had to scan for the next usable day, the scan needed a cap so that it ended, and a gap longer than
  the cap was a wall. With only bounds, the reachable days are one range, and a key is a clamp.

No page of the app used it.

## Movement

Arrows page across month boundaries. This breaks `Select`'s "clamp, don't wrap" rule
deliberately: a calendar's arrows navigate a *continuous* timeline that happens to be drawn a
month at a time, and clamping at the month edge would leave keyboard users unable to reach any
date outside it. The same is true of a panel: January follows December.

**A key goes to its target, or to the bound before it.** It never does nothing while a day in that
direction can be picked. `PageDown` from 15 September with `maxDate` on 10 October goes to 10 October.
The first version refused that move, while the button for the next month worked.

A key with `Alt`, `Ctrl` or `Command` belongs to the browser: `Alt`+`←` is "back".

In a right-to-left page the next day is on the left, so `←` goes there. The direction is read from the
computed style for each key, as `useSplitter` and `useColumnResize` do.

The keymap does not pick with `Enter` or `Space`. The cells are native buttons, which already have both keys.

**A held `Enter` is one press.** A button clicks again for each repeat of the key, so the keymap cancels each repeat
on a cell. In range mode the second click picked the same day as the end, and a new start lost the old end. A button
in the header still repeats, to go many months ahead. `Space` clicks on the way up, so it has no repeat.

## Moving real DOM focus

The roving tabindex is only half the job: `tabindex="0"` says where focus *should* be, and
something has to actually put it there. **Assert real focus, not the attribute** — in the first
version the attribute was correct in every focus bug.

### The tab stop is derived

`tabStop` is a `computed`. It takes the first of these that is on the page and in bounds:

1. the **cursor**, which is the period of the last arrow key or pick
2. the selection — or, in a Navigational Panel, the Visible Date
3. today
4. the first period in bounds

The cursor is the only state that the tab stop reads. The first version stored the result, in a separate ref for each view,
and every event that could make it wrong had to write it again. Some did not: today as the tab stop
while `minDate` was tomorrow, and yesterday's selection after the user typed another day in the
`DatePicker`. **Do not store the tab stop, and do not add a watcher that seeds it.** Add a candidate to
the list.

A model value from outside clears the cursor in single mode, so the tab stop goes to the new
selection. In multiple mode it stays on the day that the user clicked. "New" means another day and not
another `Date`: `:model-value="toDate(form.date)"` gives a new object for each render of the parent.

**A parent that owns the Visible Date can write it back late, or never.** A key can then ask for a day
that no page draws yet. That day waits beside the cursor, and the tab stop and the focus stay where they
are. When the page arrives, the cursor goes to that day. The next key counts from it in the meantime, so
two quick `PageDown`s go two months.

### One element has the focus, and the root moves it

`focusTabStop` waits for the render, and then focuses the one `tabindex="0"` in the body. It waits
because the cell often does not exist yet: `PageDown` draws another month, and `Escape` replaces the
whole grid.

Each cell once decided for itself whether to take the focus. A cell that mounts late must then know
that a request is open, so there was a counter, a token that one cell could claim, and an order in
which to claim it. The root knows all of that without a protocol.

Only a key, a drill-down and the exposed `focus()` call it. Paging with a header button does not, so
the button keeps the focus and `Enter` pages again.

### Focus does not leave the grid with its cell

The parent can remove or disable the focused cell: it changes `period` or a bound, or it writes a
controlled `visibleDate` back late. When focus was in the grid before such a change, it goes to the tab
stop after it. Focus outside the grid never moves, and neither does focus that the consumer moved to
another element in the same change, such as the next field after a pick.

The watcher reads `grids`, which changes each time that cells are replaced or disabled. It once read a
list of causes (the view, the page and the bounds), and the list had no `weekStartsOn` and no
`fixedWeeks`.

### A paging button at the bound is `aria-disabled`

The user reaches the bound by pressing that button. A native `disabled` on a button that has the focus
drops the focus to `<body>`, and the next `Tab` starts from another place.

### The live region

A paging button keeps the focus, so a screen reader has nothing new to say. The header has a hidden
`aria-live` text with the month, the year or the range of years. Range mode has a second one, because the
first pick changes only the name of the button that already has the focus.

### Safari and the click

Safari does not focus a button on a click, so the arrow keys after a click went nowhere. The cell
focuses itself. This is from ui-sdk, and it was not checked in Safari.

### Handing focus to a popover wrapper

`Calendar` exposes `focus()`, which moves focus to the roving cell. It exists because the two
obvious alternatives are both wrong:

- **Focus on mount.** Wrong for the inline case — the schedule sidebar renders a Calendar on
  page load, and a grid that grabs focus when it renders scrolls the page to itself.
- **Leave it to the Host.** A generic "focus the first focusable element in the Popover"
  reaches the header's « button, not the grid — and opening with the mouse left focus on the
  field entirely.

So the wrapper asks and the Calendar answers: `DatePicker` calls `focus()` from the field's
`ArrowDown`/`ArrowUp` handler, after it opens the popover. One `ArrowDown` opens the popover
*and* lands on the selected day; arrows navigate from there, and `Escape` restores focus to
the field.

### When nothing can take focus

Paging stops at the bounds, so the user cannot arrive at a page with nothing to pick. The parent still
can: it owns `visibleDate`, or it sets a value that is out of bounds. The grid element is then the tab
stop, and any key of the grid goes to the nearest day in bounds. Never while `disabled`, which must
skip the Calendar entirely.

### Paging asks about a direction, not a neighbour

A paging button works when a date in bounds is on *any* page in its direction, and it goes no further
than the bound. Two other tests were wrong:

- **Is the next page in bounds?** With `minDate` in 2060 and the grid on 2026, every page between is
  empty, and each one blocks the next. A range decades away is not an exotic input.
- **Is the same month of the next year in bounds?** `«` from March 2026 with `minDate` on 15 December
  2025 went to March 2025, where nothing can be picked. It now goes to December 2025.

## Three deliberate divergences from Select's keymap

1. **`Space` is unconditional.** Select makes it conditional on `!searchable` because Space
   must type a space in a search field. There is no text field here, so the exception has no
   reason to exist.
2. **`PageUp`/`PageDown` is a month, not a flat 10.** Select chose a flat 10 for determinism
   because a list has no natural page. A calendar does.
3. **`Home`/`End` is the displayed row, not the whole grid.** APG specifies the week for
   calendars.

Seven tab stops (`«` `‹` month year `›` `»` + one cell) is more than `Select` would accept —
it gives its clear button `tabindex="-1"` to avoid stop proliferation. These are the
Calendar's *primary* controls, not incidental affordances, and a keyboard user who wants to
skip them has `PageUp`/`PageDown` and `Shift`+ them covering every nav button without leaving
the grid. Hiding a redundant control from `Tab` is fine; hiding primary ones is the mistake.

## Views swap in place

Clicking the month or year label replaces the grid's contents. It is not a popover, although
the design was described as one.

A popover would drag `Dropdown` back inside a control, against the decision above, and
re-open the double-toggle bug `base/select/DESIGN.md` documents — where Dropdown's merged
click handler and the control's own handler fight, **only under a real mouse**, because a
genuine gesture leaves the JS stack empty for a microtask checkpoint while `el.click()` does
not. The tests would pass.

It would also give `Escape` two meanings inside the `DatePicker` — close the panel or
close the picker — needing stopPropagation choreography between two Dropdowns. In place,
`Escape` returns to the day view, one layer, no negotiation.

Focus is trivial: same container, the roving tabindex just retargets.

### The body is pinned in both axes

A month panel is 4 rows and 3 columns against the day grid's 6 and 7, so an unpinned box jumps
in *both* directions on drill-down. One custom property drives all of it:

```css
.calendar { --calendar-cell: 2.5rem; }
```

giving the day grid's column width, `min-width: calc(7 * var(--calendar-cell) + week column)`
and `min-height: calc(rows * var(--calendar-cell) + 1.25rem)`.

**The height pin derives from the grid's actual row count, not a hardcoded 6.** An earlier
draft tied pinning to `fixedWeeks`, which conflated two different jobs: `fixedWeeks` keeps the
day grid a constant height *while paging months*, whereas the pin keeps the body constant
*across a view swap*. They are independent — with `fixedWeeks: false` the grid varies by
month, and a panel would still have jumped. Deriving from `rowCount` makes every combination
coherent: the panels always match the grid they replaced, whatever it currently is.

`autoHeight` opts out of the pin altogether, accepting the drill-down jump. It is a separate
prop rather than more `fixedWeeks` overloading, for exactly the reason above.

### One token, or it does not fit anywhere

`--calendar-cell` drives the column width, the day button, the nav button, the panel row
height, the pinned box and the type scale. Every one of those was hardcoded at first, and
each hardcoded value was a latent bug the moment someone narrowed the token — which the
README explicitly invites. Fitting the calendar into the schedule sidebar found three in a
row: the day button kept its `size-8` and overflowed a 34px column, the header's four nav
buttons kept theirs and pushed the month label out of the box (silently, because the sidebar
clips horizontally), and `text-sm` on the root beat the consumer's `text-xs` on specificity
so the type never shrank at all.

The lesson is the one the token was for: **a documented knob that only moves some of the
dependent values is worse than no knob**, because the failure is a layout that looks nearly
right. If a dimension is not written as a function of `--calendar-cell`, it is a bug waiting
for the next narrow container.

Type is `calc(var(--calendar-cell) * 0.35)` rather than a fixed size, which lands on exactly
14px at the default 2.5rem cell and exactly 12px at the width a 272px sidebar allows. It is a
token and not a utility class because a scoped `.calendar` rule outranks a `text-xs` class on
the same element — the obvious consumer override loses, and loses quietly.

### Why not `transform: scale()`

The reflex for fitting a calendar into a 272px sidebar is `scale-72` on the box and a
counter-scale on its header. Scaling is the wrong tool even when it is available: it
shrinks the fonts and the hit targets along with the box, blurs the focus ring, and
leaves the element's layout size unchanged, so the container still reserves the
unscaled footprint. Deriving from the token gives crisp type at a deliberate size, hit
targets that stay proportional, and a real layout box.

### Why the day grid has explicit column widths

`w-full` on the table was wrong, and wrong in a way this codebase has already been bitten by.
`.calendar` is `inline-block`, and **a percentage width is ignored when sizing a shrink-to-fit
box** — so the browser used the table's intrinsic width and it stretched to fill the page.
This is the same rule as `base/select/DESIGN.md`'s note on `size="1"`, from the opposite
direction. The fix is real widths on the header cells, giving the table a true max-content
width equal to the pinned `min-width`.

## Selected and Active must not look alike

`base/select/DESIGN.md` records the same failure in a list: `.list-select-item` painted
selected, active and hovered the same colour, so you could not tell what you had chosen. A day
cell is worse, because the obvious focus treatment — a solid primary ring — is *exactly* what
Selected looks like.

They are separated on three axes at once:

| | weight | opacity | position |
| --- | --- | --- | --- |
| Selected | 1px | full | on the circle's edge |
| Active | 2px + 6px blur | 60% | detached by a 3px gap |

The gap is load-bearing, not decoration: a cell that is both selected and focused must show
both rings, and drawn flush they merge into one thick band that just reads as emphatic.

Dashed was considered and rejected. At 32px a dashed 2px ring resolves into four or five stubs
that read as a rendering artefact, and dashed borders already mean "drop target" or "empty
placeholder" elsewhere in most systems. A translucent blurred halo says "transient" without
borrowing another idiom.

Cell geometry moved from `size-9`/`m-0.5` to `size-8`/`m-1` to make room: the halo extends 5px
past the circle, which collided with the neighbouring button at the tighter spacing.

### Why it is a pseudo-element, not an `outline`

`outline-primary/55` **resolves to white.** `--color-primary` is a `light-dark()` value, and
Tailwind's alpha modifier compiles to a `color-mix()` that cannot decompose it, so the fallback
lands on white. Nothing errors; the ring simply renders as a crisp white circle that looks
entirely deliberate. It was caught by reading `getComputedStyle().outlineColor`, not by looking
at it.

A `::after` with plain `opacity` works on any colour function, and it lets the `box-shadow`
glow fade with the ring instead of needing its own alpha. Anything restyling focus here must
avoid the alpha modifier on any `light-dark()` token.

## Only the terminal view commits

Picking a month or year moves the Visible Date and drills down — year → month → day — without
touching `v-model`. That was once the whole rule ("panels navigate, never commit"); `period`
sharpens it to **only the view matching `period` commits**, which says the same thing at the
default `period: 'date'` because the day grid is the terminal view.

That deferral paid off as hoped. Because the view state and each panel's disabled logic
already lived in the composable as separate concerns, `period` landed as a terminal-view flag
rather than a rewrite. The four questions it was blocked on — what the predicate means for
a month, how bounds clip a partially in-range month, what `mode: 'multiple'` means at a
coarse unit, and whether a committed month is its 1st or its last — are answered below and in
[ADR-0008](../../../../docs/adr/0008-calendar-period-value-is-the-period-start.md).

Arrows inside a panel page at its edges, as in the day grid. They once clamped, because paging needed
its own bookkeeping for each panel. With one cursor it needs none.

## Periods

`period` chooses the unit one selection covers: `'date' | 'month' | 'quarter' | 'year'`,
defaulting to `date`.

It is **not** called `granularity`. In react-aria that name means time precision —
`day | hour | minute | second` — so the
name has to stay free for the meaning the ecosystem expects. `period` is also the word this
codebase already uses: `DateRangeFilter`'s `periodType`, and the `filter.day/month/quarter/year`
keys. `view` was unavailable outright — it is Calendar's internal navigation state.

### The value is `startOf(period)`

One rule, and it is the old rule generalised: the Calendar already emitted local midnight,
which *is* `startOf('day')`. So `date` is not a special case, and **`period` becomes the unit
of every comparison** — selection, the today marker, and the bounds.

The consequence worth knowing is that the emitted value can be *earlier* than a literal
`minDate`: with `minDate` on 15 June, June is selectable and emits 1 June.
[ADR-0008](../../../../docs/adr/0008-calendar-period-value-is-the-period-start.md) records
why that beats clamping the value, and `startOfPeriod` / `endOfPeriod` are exported so
consumers can floor their own bounds to match.

### Which views exist

| `period` | opens on / commits | above it |
| --- | --- | --- |
| `date` | day grid | month panel → year panel |
| `month` | month panel | year panel |
| `quarter` | quarter panel | year panel |
| `year` | year panel | — |

**Quarter is not a step in the `date` chain.** It sits between year and month in the
hierarchy, but picking a day still goes year → month → day; inserting a quarter stop would
make the common case a four-step drill for no benefit. The quarter panel exists only when
`period: 'quarter'`, reached from the year panel.

`Escape` returns to the terminal view, and **from** the terminal view it bubbles — there is
nothing to step back to, and a wrapping `Popover` owns it. The exception is a Pending Start, which it
drops first.

### Two panel roles, two vocabularies

Panel cells carried one state, `isCurrent`, styled `font-semibold text-primary` — which is
*precisely* the day grid's Today treatment. Harmless while panels only navigated; a collision
the moment a panel commits and needs Selected and Today as well.

The resolution is that the two never co-occur:

| role | signals |
| --- | --- |
| **navigational** | Current — the period the view below is parked on |
| **terminal** | Selected · the ends and the band of a Date Range · Today · Disabled · Unavailable · Out of Reach |

`isCurrent` is *meaningless* on a terminal panel: at `period: 'month'` the panel shows the
twelve months of a year and the Visible Date sits somewhere inside it, but which month it
points at is arbitrary because nothing below consumes it. So terminal panels never set it,
and bold-primary can serve Current and Today without ambiguity. No third look had to be
invented for a 40px cell, and the "month you came from" highlight is preserved byte-for-byte
where it means something.

### The predicate describes the unit being selected

`isDateUnavailable` receives **the Date that identifies the period**, which at the default `period`
is simply the day. Renaming it to `isPeriodUnavailable` was considered and rejected: the default case
is overwhelmingly dates, where the current name is exactly right and matches react-aria.

It applies **only to the terminal unit**. A navigational month panel ignores it, because a
day-level predicate cannot speak for a whole month — letting it try would block months
according to whatever their 1st happens to be.

The matching trap, which the README warns about rather than the code preventing: a day-level
predicate becomes near-meaningless at a coarse period. `d => d.getDay() === 0` asks whether
Q*n* happens to *start* on a Sunday. It looks like it works.

### What goes quiet

`fixedWeeks`, `showWeekNumbers` and `weekStartsOn` configure the day grid exclusively, so at a
coarse period they are silently inert. A runtime warning would be noise for something
obviously dead, and making them type-level unavailable means turning three props into
conditional types — which is the machinery ADR-0003 exists to warn about, for no real gain.

`--calendar-cell` still applies, so the pinned body keeps the day grid's height at every
period. That is what stops the box resizing when you drill from a 4-row quarter panel up to a
12-year one.

### `visibleDate`, not `visibleMonth`

The paging unit is a month at `period: 'date'`, a year at `month` and `quarter`, and twelve
years at `year`. A prop named for one of the four would be false in the other three, so it is
`visibleDate` — "the Date the calendar is scrolled to". The Calendar emits the first day of a month
at `period: 'date'`, and the first day of a year at the other three.

### What `period` costs its wrappers

One `<Calendar :period>` serves every unit, so `DatePicker` is one component rather than a
day picker plus a hand-built quarter picker beside it. The cost lands in the wrapper, not
here: a masked field has to agree with four different shapes, and a year cap in that field
rewrites the model through `MaskedInput`'s `v-model`. Both are in
[base/date-picker/DESIGN.md](../date-picker/DESIGN.md).

Clamping is the one the Calendar does own a share of. A picker that rewrites its model when a
bound moves past it is the behaviour [ADR-0007](../../../../docs/adr/0007-calendar-never-mutates-its-model.md)
argues against, and one `period` prop across four units means one answer rather than a
different one per unit.


### Quarter names come from `labels.quarters`

A panel that renders `Q{{ n }}` directly is wrong in `ja`: the translated name is
第1四半期. `Intl` has no quarter formatting, so the default is the message
`datepicker.quarter_no`, and `DatePicker.quarter.spec.ts` asserts the Japanese rendering against the
real locale files rather than a fixture.

## Year pages tile on 12

`start = floor(year / 12) * 12`. Today's page is `2016 – 2027`.

The design mock read `2010 - 2021` — twelve years anchored to a decade, which does not tile:
paging by 10 makes 2020 and 2021 appear on two consecutive pages, and paging by 12 abandons the
anchor after the first page. It was confirmed as placeholder content.

Tiling gives three properties worth keeping: every year on exactly one page, `‹` then `›`
returning to the identical page, and a header label always literally true of its contents. No
page is ever decade-aligned — boundaries land on 2004, 2016, 2028.

## Range mode

`mode="range"` selects every period from a first to a last one. The value is `[start, end]`, a tuple as in
the `Slider` with `range`. ui-sdk has the same model, with other rules for a pick before the start and for a
refused end.

### Half a range is not a value

The model changes only when both ends are picked. With `[start, null]`, each schema, each watcher and each
request must know about a state that exists for two seconds. The start waits in `pendingStart`.

It is a model of its own and not an event, because a booking form does both things with it: it shows the
departure before there is a return, and its "Return" field sets the departure again, so that the next pick
changes only the return. An event cannot do the second one.

A range that arrives from outside drops the Pending Start: the user pressed a preset, and the grid must
show it. The comparison is by day, so a parent that builds its dates again on each render drops nothing. A
parent that sets both in one change keeps its start. So does one that ignores the `null`: `DateRangePicker`
reads the start of its end field from the model, so the user can type an end and then pick another one.

### A start from the parent is not a pick

A Pending Start can come from the user or from the parent, and the same date means two things. After a pick,
the old range is no longer true. A "Return" field that gives the start of the selected range asks only for
another end, and the old one is still true.

The first version did not know the difference, and each wrapper with two fields had the same three problems.
The Calendar opened on the start of a trip of six months, so the user paged to the end that they came to
change. That end was not marked. `Escape` dropped the start, which the user had not picked, and only the
second one closed the popover.

So the Calendar remembers the start that the user picked in it (`pickedKey`). For any other start that is
also the start of the selected range, it opens on the old end, gives it the tab stop and draws the range up
to it. It is drawn as a preview, because only the start is sure. `Escape` drops every start, and stops the event
only for one that the user picked.

A parent can also take a picked start into its range at once, and then ask for another end. `DateRangePicker` does
this while the old end still fits. That start is no pick any more, so the Calendar draws the range up to the old
end, and `Escape` goes to the wrapper. The page and the tab stop stay on the picked day, because the user is there.
The Calendar knows such a start by its `Date` object, which is the same one in `pendingStart` and in the model. The
day is not enough: a pick on the first day of the selected range can also begin another range.

The user can then go to the end field, and expects the end there, as in a popover that opens from it. Nothing that
the parent gives changes at that moment, so the wrapper calls `showDate()`. It does the same for the start field:
the Pending Start then goes away, and the Calendar does not page for that, because a drop with `Escape` looks the
same.

### A pick before the start is a new start

ui-sdk and react-aria take it as the other end and swap the two. That is right for a report, where the ends
have equal rank. In a booking they do not: a user who clicks an earlier day has changed the departure. It
is also the way out for a user with no `Escape` key, whose start has no possible end. A second press
on the start is another one: it ends the range on the same day, or drops the start when that range is not
allowed.

The preview follows the same rule. Before the start it shows nothing, because a pick there makes no range.

### One predicate for every rule

ui-sdk has `minDays`, `maxDays` and `allowUnavailable`. Here, `isDateUnavailable` gets the start for each
later day, and it answers whether the range can end there. That covers the two limits, and also what no
number can say: a longer stay in August, or a check-out on the day that the next guest arrives. That day is
unavailable as a start and free as an end, and ui-sdk has no option for it.

**A range does not cross an unavailable day, unless `spanUnavailable` is set.** One default is
wrong for some consumer. With this one, a flight search sees at once that a pick does nothing. With the
other one, a hotel sells a room two times, and nobody sees it in a test.

The Calendar finds the first unavailable day after the start, and it looks from the start to the last day on
the page. It asks `isDateUnavailable(day, null)` there. A consumer that also refuses a *free* day as a
start, because the free nights after it are too few, must therefore set `spanUnavailable` and write
the whole rule itself, as `pages/playground/stay-booking.vue` does.

### Unavailable is the day, Out of Reach is the moment

After the start, most days of a page can be refused: too near, too far, or behind a booked one. Struck
through, they say that the whole month is sold out. So a day is struck through only when it can be neither a
start nor an end now. If it is free, it is Out of Reach: muted, with `aria-disabled`, and it takes the
focus.

The two questions stay two after the pick. A check-out on the day of the next guest is a correct value,
and the first version struck it through, because a stay cannot *start* there. The last day of the selected range
is therefore asked both ways too. This is the one case where the cells read the selection.

**With `spanUnavailable`, the answer for the last day is also the one for the days before it,** because the
consumer then owns the rule for the whole range. Each of these days was once asked whether the range can end
*there*, which is about a shorter stay. The only day inside a stay of two nights was then "too short" and
struck through, and a night that somebody else had booked since then was not. A day without a flight that a
correct trip crosses is not struck through either.

Without `spanUnavailable`, no range can cross an unavailable day, so such a day between the ends is struck
through.

### A start can stop being available

The bookings can arrive after the first pick, or a parent can set a departure that has sold out. The Calendar
once drew that start as a normal one and completed a range from it. It now holds no range: it is struck
through, the live region says so, and the next pick is a new start. Muting every later day until the user
drops the start was the other choice, and it is a dead end for a user with no `Escape` key.

A start that is only out of bounds still holds a range. It cannot come from a pick, because such a day is
disabled. It comes from the parent, and a trip that is under way needs it.

### The preview

It follows the pointer or the last key, and the last one that moved wins. It listens to `pointermove` and not
to `pointerenter`: when a key pages the grid under a pointer that rests, Chromium sends a `pointerenter` for
the new cell below it and no `pointermove`. The preview would then jump away from the focus.

It is never `aria-selected` and never in the name of a day. The user has only the start.

### The look

The ring of Selected does not work here. The band is behind the day, so it filled one half of the ring. The two
ends have a solid fill instead, and the end of a preview has the ring.

The band is on the `td`, because a round button leaves a gap to the next one. The `td` belongs to
`CalendarDayGrid`, and a state there would render the whole table for each move of the pointer. It reads the
state from its button with `:has()`, so a move renders two cells.

## Several months

`months` is one Calendar with more grids, and not two Calendars with a shared `visibleDate`. Two of them
have two tab stops, `→` on 30 September pages the left one under the user, and a range would need its
start, its preview and its pointer shared too.

- **A day is on the screen once.** Without that rule, 1 October is in both grids, and one of the two
  gets the focus. So there are no Outside Days, also not at the outer edges: with a band, days that show on
  one side only look like a mistake.
- **A key pages only as far as it needs,** and a value from outside that is visible moves nothing.
- **The headings are text.** A month from a panel could only become the first month, so the panel of the
  second heading would do something that it does not say. A booking is less than a year away, and
  `‹` `›` `«` `»` cover that.
- **It opens one month earlier when the second month has nothing to pick.** A report on the past ends
  today, and half of the space would show disabled days.
- **It does not wrap.** The consumer knows its container, and it can pass 1 on a phone. Months below each
  other are a scrolling list, which needs another design.

## The name of a day hides the `#day` slot

Each button has the full date in `aria-label`, which replaces its content for a screen reader. That is correct
for "14", and it also hid the fare below it. `describeDate` adds text to the name. The slot cannot do it:
its content is inside the button, and the name is on it.

## Selection semantics

- **Single mode: re-clicking the selected day is a no-op**, unless `deselectable`. In the
  `DatePicker`, clicking the highlighted date is a natural "yes, that one, close now"
  gesture, and silently emptying the field instead is destructive. The model does not
  change on that click, so `update:modelValue` cannot carry the gesture; the `select` event
  does, and `DatePicker` closes on it. `select` reports a pick that leaves the period
  Selected. A click that removes a value, in multiple mode or with `deselectable`, does not
  emit it. Clearing is an affordance,
  and affordances belong to the wrapper — the same reasoning that gives `Select` a clear button
  rather than overloading option clicks. The cost: an inline Calendar with no wrapper and no
  `deselectable` cannot be cleared by the user at all.
- **Multiple mode emits chronological order, always.** Insertion order sounds friendlier but
  breaks dirty-checking and equality invisibly: two identical *sets* produce different
  `JSON.stringify` output. Nobody has ever wanted the click order of dates.
- **`[]`, never `null`, for an empty multiple selection.** A nullable array makes every
  consumer write `value?.length ?? 0`.
- **`null`, not `undefined`, for an empty single selection.** This disagrees with
  `DatePicker` and `DateRangePicker`, which use `undefined` for a missing date, and matches
  `Select`'s `V | null`. The two pickers convert it. `undefined` is accepted on the way in.

## Today is ambient

It is read from the system clock each minute, through `useIntervalValue`, as the schedule's own views
do. A Calendar in a sidebar stays open for days, and with one read at setup it marked yesterday
beside a week view that marked today.

It is deliberately **not a prop**: half the visual vocabulary keys off it, and a consumer-supplied
`today` that disagrees with reality is a capability nobody has asked for. Specs pin it with
`vi.setSystemTime`.

`vi.useFakeTimers()` must be called as `{ toFake: ['Date'] }`. Faking `setTimeout` and
`queueMicrotask` as well stalls Nuxt's async bootstrap and Vue's `nextTick`, and the whole
spec file times out with no useful error.

## Hover and press on a cell

Three rules for `CalendarCell`, in every view.

**The fill transition is named and short.** `transition-colors` at its default speed leaves a
trail of half-faded cells behind the cursor when the arrows walk the grid, because a grid is
walked far more often than it is hovered. Only `background-color` moves, over 120ms.

**The focus halo is excluded from it.** The halo marks Active, and Active has to land on the
frame the key does. It is on `::after`, so naming `background-color` leaves it alone.

**Hover is gated behind `(hover: hover) and (pointer: fine)`.** On a touch screen an ungated
`:hover` leaves the fill stuck on the cell until the next tap lands somewhere else, which
reads as a second kind of selection next to Selected.

A cell also presses. It is the most-tapped target on the page, and `.btn`'s press rule is
keyed off `.btn`, so it does not reach here. The scale is deeper than a button's: these are
round targets around 32px, where a button's 0.96 is invisible.

## Performance

`isDateUnavailable` is a consumer function called ~42 times per page. There is no separate memo —
**the `grids` computed is the memo**. It runs again when the page, the bounds, the predicate, the
locale or the day changes. It reads neither the selection nor the tab stop, so a pick and an arrow key
call no predicate. Range mode is the exception: each pick changes the question, so it asks again, up to three
times for each day. The pointer and the arrow keys still ask nothing, and with no predicate a pick builds
nothing again. `selectedRange` gives its previous object for equal ends, for the same reason that the bounds
are numbers. The bounds reach it as numbers, because an inline `:max-date="new Date()"` is a new
object for each render of the parent.

Each cell compares its `key` with `tabStop` and gives it to `isSelected`, so an arrow key renders
two cells. In range mode, `selectedKeys` holds only the ends: a range with a sentinel for "no end date" has
three million days. **Nothing that the day grid reads may change with the tab stop.** `gridAttrs` once read
`tabStop` itself, and each arrow key then rendered all 42 cells; `Calendar.spec.ts` counts them.

A pick does render all the cells: the parent writes `v-model`, so the root renders, and Vue treats
slots that a component passes on as dynamic. The DOM of 40 of them does not change. To avoid it, the
slots would have to travel through the context.

## High contrast

A forced-colors theme removes `box-shadow`, and the ring of Selected is one. A selected day looked
exactly like every other day. In such a theme Selected is a border. It also removes the fill and the band of a
range, so each day between the ends has the border, and a preview has a dashed one.

## Out of scope

- **A date range field.** `Calendar` is the grid. The text fields are the job of
  [`DateRangePicker`](../date-picker/README.md#date-range), which has two of them above one Calendar in range
  mode. Presets and "no end date" are the job of the page, or of `DateRangeFilter` in this app.
- **Time of day.** `granularity` is reserved for it, in react-aria's sense (`day`/`hour`/`minute`/`second`) — which is why the selection-unit prop is called `period` and not that.
- **`#heading` slot** — superseded by the built-in month/year panels. Adding a slot later is
  backwards compatible if a call site ever needs to replace them.
