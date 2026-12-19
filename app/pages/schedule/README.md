# Schedule

A calendar page with four view families over one set of events.

- **Day** and **Week** share a component and differ only in how many columns
  they render. They are the calendar proper: a scrollable time grid with an
  all-day row pinned above it.
- **Timeline** is a different animal — rows are calendars and time runs
  horizontally, which makes it a resource timeline nearer to a Gantt chart than
  to a calendar. It shares the event data and nothing else.
- **Month** draws whole days only: six rows of seven, no hours anywhere. It
  shares the gesture core with the week's all-day row and nothing else, because
  an event here has a position in a day but not within one.

Events are fetched for the month around the selected day, padded by two weeks on
each side. Two, not one: the month grid always draws six rows, which in a short
month reaches fourteen days past its end. Creating, editing, deleting, dragging and resizing use
`useScheduleMutations`, which writes to `/api/schedule/events` and refetches the
list. A drag moves the event in the query cache at once and restores it if the
write fails.

The backend is an MSW mock (`app/msw/schedule-handlers.ts`). It holds the events
in memory, and a page reload seeds them again around today's date
(`app/msw/mocks/schedule/seed.ts`):

- The series have fixed start dates in 2024, so their occurrences do not move with
  today. Their exceptions do: a moved standup this week, a cancelled standup next
  week and a longer next sprint review.
- Each week within `WEEKS_AROUND` of the current week gets one-off events. Most
  come from a stable pseudo-random draw. The draw uses the week number, so a week keeps its
  events on every reload and when today moves to another week.
- The current week always gets the layout edge cases: overlapping events, an event
  that ends after midnight, a timed event longer than 24 hours and a multi-day
  all-day event. They also move with today.

The calendars come from `calendars.mock.json`.

## Event tooltip

`EventTooltip` shows the details of an event on hover. It opens outside the band
of the grid that holds the event, so it covers a neighbor band and never the other
events the event's own band holds.

A band is a `TooltipRegion` (`tooltipRegions` in `utils/index.ts`). It holds the
side and a getter for the band box. The side comes from the band index: a band
opens away from the nearer edge of the grid, which is where the room is. A grid of
one band has no outside to open into and gets no regions, so there the tooltip
falls back to its own `placement`.

The two grids differ only in the axis:

| Grid | Band | Opens | Source of the box |
| --- | --- | --- | --- |
| Week grid | the day column | left or right | `WeekGridBody` keeps a ref per column |
| Month grid | the week row | top or bottom | `MonthView` divides the grid box by the row count |
| Month day popover | the popover surface | right, then flips | `usePopover`'s `popoverEl` |

The month reads its row box by arithmetic rather than by a ref, for the reason
`indexFromPoint` gives: the CSS grid makes every row the same height.

The Reference is a box that takes the axis it opens along from the band, and the
other axis from the event. Do not use a large `offset` to place the tooltip
outside the band instead. The hover bridge spans the offset, so it would cover the
other events of the same band. See the Tooltip DESIGN.md, "The Anchor takes the
hover, the Reference takes the position".

The timeline opens it below the bar and follows the cursor along the bar.

## Repeating events

A series is stored once, with a `recurrence` rule and a list of `exceptions`.
The list endpoint expands it into occurrences with `expandEvent`
(`utils/recurrence.ts`), so the page only sees concrete events. Each occurrence
carries `seriesId` and `occurrenceDate`.

Saving, deleting or dragging an occurrence asks which occurrences change:

- **This event** stores an exception for that date. A rule change hides this choice.
- **This and following events** ends the series the day before and starts a new
  series at the occurrence. On the first occurrence, it acts as **All events**.
- **All events** moves the series start by the same amount as the occurrence moved
  from where it showed. When the rule gives the same dates, weekly weekdays follow the
  start, and the exceptions move with the series. A change to the end condition only
  keeps them.
- An exception keeps its slot in the series: its position for a daily or weekly rule,
  and its month or year for a monthly or yearly rule. An exception whose slot the moved
  rule skips no longer applies. A rule that gives other dates drops all exceptions.
- Other edited occurrences keep their own times. They take the title, calendar and
  all-day fields that an **All events** edit changed, and its change in length.

The rules follow RFC 5545 where they differ from a naive reading: a month without
the day (the 31st, a 5th Tuesday, Feb 29) has no occurrence, and a deleted
occurrence still counts toward an "ends after N times" end.

## Vocabulary

**Series** — A repeating event, stored once with its rule (`recurrence`) and its
exceptions.

**Occurrence** — One instance of a series, as the list endpoint returns it. Its
`occurrenceDate` is the date that the rule gave it. That date stays the same when the
occurrence moves to another day.

**Exception** — A change to one occurrence, keyed by its `occurrenceDate`: a cancelled
date, or an override with its own fields.

**Scope** — Which occurrences an edit or a delete applies to: this event, this and
following events, or all events.

**Time grid** — The scrollable body of the day and week views: one column per displayed
day, divided into hours. Shows timed events only.

**All-day row** — The band pinned above the time grid. Shows events that occupy whole
days rather than a span of hours, as bars that can cross columns.

**Slot** — One hour of one day column in the time grid. The unit the keyboard navigates
between, and the smallest region that carries a label of its own.

**Snap unit** — The granularity every time a gesture produces is rounded to. A gesture may
be asked for finer precision, in which case it rounds to the minute instead.

**Segment** — One day's slice of a timed event. An event crossing midnight has a segment
in each day it touches; the edges where it was cut are not its own edges.

**Promoted event** — A timed event long enough that the time grid would paint it as a full
column, so it is shown in the all-day row instead. It keeps its clock times; it has not
become an all-day event.

**Month grid** — The six-by-seven grid of day cells. It always draws six rows, whatever
the month needs, so the rows never change height as the months are paged through.

**Bar** — An event that covers whole days in the month grid, drawn as a filled span. An
all-day event is one; so is any timed event that reaches into a second day.

**Moment** — A timed event inside one day, drawn in the month grid as a dot and a clock
time with no fill. It marks a point in the day rather than a span, which is all the month
grid can say about it.

**Lane** — One row of bars within a week row. Bars are packed into the lowest lane that
is free across every column they cover, and a bar always takes a lane above a moment.

**Lane cap** — How many lanes a week row has room to draw, measured from the rendered row
height. The events past it are counted into the row's `+N more`, which opens the day in
full.

## Gestures

**Drag threshold** — The distance a pointer must travel before a press counts as a drag
rather than a click. One threshold for the whole view: it describes the hand and the
pointing device, not the thing being pointed at.

**Drag-to-create** — Pressing empty space, travelling past the drag threshold, and
releasing. Defines the new event's range directly: where the gesture started and where it
ended are its start and end.

**Double-click-to-create** — Two clicks on empty space. Creates an event of the default
length at the position clicked, for when the range does not need to be drawn.

**Default length** — The length given to an event created without a range being drawn —
by double-click, or from the keyboard.

**Create selection** — The provisional range drawn on screen while a drag-to-create is in
flight. It exists only once the gesture has become a create; a press being watched to see
whether it will travel is not yet a create and shows nothing.

**Clipped event** — An event with any part outside the displayed days or hours. It has no
true edges on screen to shift, so it cannot be moved as a whole.

## Accessibility

Two rules explain most of the keyboard map:

- **Axis** — vertical means minutes, horizontal means days. A timed event
  therefore resizes vertically only (its end cannot move in days), and an
  all-day bar resizes horizontally only.
- **Modifier** — a plain arrow moves *focus*, Shift moves the *event*, Alt
  resizes its end, and Alt+Shift resizes its start.

The view has three focus scopes. Each is a single tab stop with a roving
tabindex inside it, so Tab moves between scopes and arrows move within one.

### Slot grid — empty time

| Keys | Does |
| --- | --- |
| `←` `→`, `PageUp` `PageDown` | Previous / next day column |
| `↑` `↓` | Previous / next hour |
| `Home` `End` | First / last hour of that day |
| `Enter` `Space` | Create an event of the default length in that slot |

Modifiers are ignored here: `Alt`+`←` moves focus one column left like a bare
arrow, and is consumed either way, so it never reaches the browser as Back.

### Timed event

| Keys | Does |
| --- | --- |
| `←` `→` `↑` `↓` | Focus the previous / next event, in time order |
| `Shift`+`↑` `↓` | Move the event by one snap unit |
| `Shift`+`←` `→` | Move the event by one day |
| `Alt`+`↑` `↓` | Resize the end by one snap unit |
| `Alt`+`Shift`+`↑` `↓` | Resize the start by one snap unit |
| `Alt`+`←` `→` | Nothing — consumed. See the axis rule |
| `Enter` `Space` | Open the event |

A clipped event refuses to move, because it has no true edges on screen to
shift.

### All-day row

| Keys | Does |
| --- | --- |
| `←` `→` | Focus the previous / next bar |
| `Shift`+`←` `→` | Move the event by one day |
| `Alt`+`←` `→` | Resize the end by one day |
| `Alt`+`Shift`+`←` `→` | Resize the start by one day |
| `Enter` `Space` | Open the event |
| `←` `→` *from the empty track* | Step into the row, onto the first bar |

Vertical arrows are unused here and scroll as usual. There is no keyboard way
to *create* an all-day event yet — see Outstanding work.

`Escape` cancels a pointer gesture in flight, from anywhere in the view.

### Month — day cells

The month has two focus scopes of its own, one per layer: the day cells below
and the events above them.

| Keys | Does |
| --- | --- |
| `←` `→` | Previous / next day |
| `↑` `↓` | Same weekday, previous / next week |
| `Home` `End` | First / last day of that week row |
| `Enter` | Create an event of the default length on that day |
| `Shift`+`Enter` | Open that day in the Day view |

Every arrow is consumed, modifiers included, so `Alt`+`←` never reaches the
browser as Back.

The day number is not focusable. A focusable control there would be a third tab
stop in each of the 42 cells, so `Shift`+`Enter` is the keyboard route to the
Day view, and the cell's label says so.

### Month — events

| Keys | Does |
| --- | --- |
| `Shift`+`←` `→` | Move the event by one day |
| `Shift`+`↑` `↓` | Move the event by one week |
| `Alt`+`←` `→` | Resize the end by one day |
| `Alt`+`Shift`+`←` `→` | Resize the start by one day |
| `Enter` `Space` | Open the event |

Vertical arrows carry a whole week here rather than a snap unit: the month grid
has no minutes in it, and a week is what one row down means. A moment keeps its
clock time through either.

The `+N more` counters share this scope. They are in the events layer rather
than in the cells for that reason — an event past the lane cap is not rendered
at all, so without the counter in the roving order nothing could reach it.

### What gets announced

Edits are mirrored into a polite live region, because a keyboard edit otherwise
changes the screen with nothing said.

| When | Live region says |
| --- | --- |
| `Enter` on a slot | `Event created Mon 7 Sep 10:00` |
| A timed event is resized | `Standup end moved, now Mon 7 Sep 10:00 to 10:45` |
| …and it crossed 24 hours | the same, plus `, now in the all-day row` |
| A timed event is moved | `Standup moved to Tue 8 Sep 10:00 to 10:45` |
| An all-day bar is resized | `Sprint week end moved, now Mon 17 Aug to Thu 20 Aug` |
| …and a promoted one dropped under 24 hours | the same, plus `, now in the time grid` |
| An all-day bar is moved | `Sprint week moved to Tue 18 Aug to Fri 21 Aug` |
| `Enter` on a month day cell | `Event created Mon 7 Sep` |
| A month event is moved | `Standup moved to Tue 8 Sep` |
| A month event is resized | `Sprint week end moved, now Mon 17 Aug to Thu 20 Aug` |

A pointer drag announces nothing, in the month as in the week: it shows the user
where the event is going as it travels.

## Things worth knowing before you change it

**Every day is exactly 24 hours.** Minutes are counted from midnight and day
boundaries are a fixed 1440 minutes apart. That holds in fixed-offset locales; on
a daylight-saving transition day the grid stays 24 rows tall and is an hour out
after the change. Making it exact would mean a different pixel-to-minute mapping
in every column.

**Gestures work in minutes from the first displayed day's midnight.** A day
change is just ±1440, which is what lets a block be dragged across columns
without special cases. The all-day row uses whole day indices instead — the same
gesture code, a different unit.

**Columns are located by arithmetic, not by the DOM.** A pointer's column comes
from its offset within the grid's box, because a real drag captures the pointer:
every `pointermove` then targets the element that was grabbed, so reading a
`data-` attribute off the event target would name the column the drag started in
for the whole gesture. This assumes columns are equal width, which the CSS
guarantees.

**Header, all-day row and time grid share one scroll container.** That is what
keeps their columns aligned: a scrollbar narrows all three together. Giving the
grid its own scroller misaligns it from the header by the scrollbar's width.

**Pointer gestures focus their target by hand, and quietly.** Every gesture
calls `preventDefault` on pointerdown to stop text selection mid-drag, which
also suppresses the browser's focus handling — without help, clicking the
calendar leaves focus on the document and the next Tab restarts at the top of
the page. So the gesture focuses what was pressed. That focus passes
`focusVisible: false`, because focus moved by script otherwise matches
`:focus-visible` and lights the indicator up on a plain click. The keyboard
paths focus without that flag, which is what keeps arrows and Tab visible.

**A keyboard edit targets what holds focus, not the roving tab stop.** The
all-day row resolves the bar to act on from the focused element, because its
track is focusable too — clicking empty space lands there. Answering a keypress
with the tab stop's fallback instead would edit whichever bar happened to be
first, an event the user never selected.

**Focus follows an event that an edit relocates.** Moving one to another day
changes its segment key, so Vue mounts a new element rather than patching the
old; a resize past 24 hours re-homes it to the all-day row entirely. Either way
the focused element is gone and focus would fall to the document — outside every
handler here, where the next `Alt`+`←` reaches the browser as Back.

**An all-day event occupies at least one whole day.** A day-granular resize that
would carry one edge past the other's day is refused outright rather than
clamped to that day's last instant: clamping rewrites the timestamp to
`23:59:59.999`, the store keeps whole seconds, and every further press then
"moves" the event by a millisecond and announces it. A promoted event is exempt,
being a timed event drawn in that row: its floor is a snap unit, and shrinking it
under 24 hours is how it returns to the grid.

**Both of the week's surfaces preview through one drag state, by convention
rather than by construction.** `useDayIndexGestures` owns `dragPreview` and
`createDrag`; the week's time grid writes to the same refs for its own
gestures. Only one gesture is meant to be in flight across the two, but each
surface has its own `usePointerDrag`, whose re-entry guard covers only its own
gestures — so two simultaneous touches, one on an all-day bar and one on a
timed block, would both write. Making it structural means the composable
handing out a claim that refuses while another is live, instead of exposing the
refs. Not done; the month view has one surface and is unaffected.

**The month grid always draws six rows.** A grid that grew and shrank with the
month would change its row height as the months are paged through, moving every
event under the pointer. The cost is that a short month overhangs by up to
fourteen days, which is what the fetch padding is sized for; events in those
cells would otherwise be missing with nothing to show it.

**The month is two layers, and the gestures are split between them.** The cells
below are the create surface and the first focus scope; the events above are
`pointer-events-none` except on the bars themselves, so empty space inside a
row still starts a create on the cell underneath.

**An in-flight month drag is drawn in lane 0, lifted above the row.** Its real
lane is unknowable while it travels: the row it is crossing into has its own
packing, and re-packing on every pointer move would make the bar jump between
lanes under the cursor.

**The month packs lanes by column occupancy, not by lane end times.** Reusing
`assignLanes` would re-sort the row by start time, which lets a Monday-only
moment take the lane above a Monday-to-Friday bar — the opposite of the rule
that bars push moments down.

**Anything absolutely positioned inside the scroll container needs the container
positioned.** A `sr-only` live region caught this once — with no positioned
ancestor it resolved against the document and gave the page a second scrollbar.

**The unit test environment cannot measure layout.** `getBoundingClientRect`
returns a 0×0 box there, so anything mapping coordinates to columns or minutes is
covered by Playwright instead (`tests/playwright/e2e/schedule-month.spec.ts`).
The month's measured lane cap is in that set for the same reason. Pure layout
maths — segmentation, promotion, lane packing, the month's six rows — is unit
tested next to it (`utils/week.spec.ts`, `utils/month.spec.ts`).

## Outstanding work

See `docs/specs/schedule/week-view-gaps.md`.
