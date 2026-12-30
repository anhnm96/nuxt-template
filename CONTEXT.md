# Nuxt Template — Base Components

Hand-rolled, accessible base UI components under `app/components/base`. No headless
component library (reka-ui, radix-vue) is used; shared behaviour lives in composables
and `createContext.ts`. These components replace PrimeVue, which the project no longer
depends on.

## Language

### Shared

**Popover**:
A transient surface placed against a reference element and drawn in the shared `.popovers`
layer, rather than in the flow where it was written. Non-modal: it never traps focus and
never blocks the page behind it. Distinct from a Tooltip, which describes its Anchor rather
than being summoned by one, and from a Menu, which is content a Popover holds.
_Avoid_: Dropdown (that is the component pairing a Popover with a Trigger), overlay, popup,
flyout, panel

**Host**:
Whatever owns a Popover's placement and its dismissal. Content inside a Popover never names
its Host, and reaches it through the Host Context instead — which is how a Menu Item closes
the thing wrapping it. Every Popover has exactly one Host. A role, not a component: a bare
`Popover`, a `Dropdown` and a `ContextMenu` each play it.
_Avoid_: Wrapper, container, parent, popover

**Field Popover**:
A Popover whose Trigger is a text field — `Autocomplete`, `DatePicker`, `TimePicker` — or two of
them, as in `DateRangePicker`. The field keeps the keyboard and the focus throughout, so the
Host never toggles on click and never moves focus into the Popover on open. Focus enters only when the user sends it, as
`DatePicker` does on `ArrowDown`, and then the Popover's restore returns it to the field on
close. Each one owns its own keys; the name describes what they share, not a component.
_Avoid_: Combobox (that is a role one of them carries), input dropdown, typeahead

**Anchor**:
The element that a component with no element of its own belongs to and, unless a Reference
is given, is positioned against — by default the element the component was written inside. A Tooltip describes its
Anchor; a ContextMenu is summoned by a right-click on its Anchor. Not a Trigger: the Anchor
keeps its own role and its own activation, which neither component replaces (except where an
Interactive Tooltip owns the Tap).
_Avoid_: Trigger, reference, target

**Reference**:
What a Tooltip is positioned against when that is not its Anchor: an element or a virtual
box, given by the `reference` prop. The Anchor still takes the hover and focus. The hover
bridge spans only the gap between the Reference and the Tooltip. The week grid's event
tooltip uses a box as wide as the day column, so it opens outside the column.
_Avoid_: Anchor (that takes the hover), target

**Track**:
The full span a value is drawn against, and the coordinate space anything drawn on it sits
in. A Slider's Track runs from `min` to `max` and a press maps a position along it to a
value; a Progress Bar's runs from none to complete and nothing maps; a Switch's runs from off
to on, and is the root element rather than a child of it. Distinct from the Fill, which is
drawn on top of it.
_Avoid_: Rail, bar, groove

**Fill**:
The drawn part of the Track. Presentation only — it carries no value of its own. A Slider
fills between the Origin and a Thumb, or between two Thumbs; a Progress Bar fills from the
start of the Track to the Progress.
_Avoid_: Highlight, range (that is a Slider prop); and Progress, except in the Progress Bar,
where the Fill is the only thing drawing it

**Thumb**:
The drawn element whose position along the Track reports the state. A Slider's Thumb holds
DOM focus and reports one value; it is always rendered and always focusable whether or not it
is drawn, a Slider has one or two of them, and neither of two is "the lower one" — that is
whichever currently holds the smaller value. A Switch's Thumb holds no focus and no value:
the Switch itself is the control, and the Thumb is only where its state can be seen.
_Avoid_: Handle (that is dnd's grab-target selector), knob, grip

**Readout**:
A control's own state drawn as text inside it, for a human to read. Never announced: every
role that has one — `progressbar`, `switch` — makes its children presentational, so whatever
a reader should hear must be supplied again as the accessible name or as `aria-valuetext`. A
Progress Bar's Readout is the Progress, shown only on request and never while Indeterminate,
because there is no number to read; a Switch's is a fixed pair of strings, one per state.
Distinct from the accessible name, which is never drawn and is what a reader announces
instead.
_Avoid_: Label, value text, caption, percentage

### Select

**Item**:
An element of the `items` array a consumer passes in — raw, consumer-shaped domain data.
The `items` array is the single source of truth for option membership and identity. When
`items` holds Groups rather than Items, the Items are the Groups' children.
_Avoid_: Option (see below), record, row

**Option**:
The normalised view of an Item that the component works with: its Key, Value, Label and
disabled state. Slots may change how an Option looks, never which Options exist.
_Avoid_: Choice, entry

**Label**:
The string rendered for an Option and matched against by Typeahead and Search. Always a
string, never an object.
_Avoid_: Text, title, display name

**Keywords**:
Other words for an Option that the Search Query or the Query matches as well as its Label,
read by `itemKeywords`. Never rendered, and not matched by Typeahead.
_Avoid_: Aliases, tags

**Value**:
What `v-model` emits for a selected Option. May be any shape, including the whole Item.
Not usable for comparison.
_Avoid_: Model value, selection

**Key**:
The primitive, stable identity of an Option. Used to match `modelValue` back to an Item,
as the `v-for` key, and for set membership in a multiple Select. Distinct from Value: two
structurally-equal Values from different sources are not reference-equal, so matching is
always done on Key.
_Avoid_: Id, index

**Visible Options**:
The Options currently navigable — `items` narrowed by the Search Query, then clustered into
Groups. All keyboard navigation, Typeahead and index arithmetic operate over Visible Options,
never over the full `items` array. Their order is _visual_ order, which is why `items` is the
source of truth for membership and identity but not, once Groups exist, for order.
_Avoid_: Filtered items, shown options

**Group**:
A run of Options sharing a group label, drawn under a heading and announced as a unit.
Groups exist for presentation; keyboard navigation never sees them. A Group with no Visible
Options does not exist.
_Avoid_: Category, section, optgroup

**Row**:
One line of the list that takes height: a Group label or an Option in a list of Options, or a Visible
Node in a Tree. Only the view counts Rows. Keyboard navigation counts Visible Options or
Visible Nodes and never sees a Row.
_Avoid_: Item (that is the consumer's data), entry, line

**Virtual List**:
A list that draws only its Rendered Rows and keeps the scroll length of all its Rows. The
Visible Options of a list, or the Visible Nodes of a Tree, are the same as in a list that
draws every Row; only what is in the document differs.
_Avoid_: Virtual scroll, windowing, lazy list

**Rendered Rows**:
The Rows of a Virtual List that are in the document at this moment: the Rows in view, a few
on each side, and any Kept Rows. Not the Visible Options or the Visible Nodes, which can be
many more than the Rendered Rows.
_Avoid_: Visible rows, window, slice

**Blocked**:
A Select that cannot be opened right now because the popup would have nothing to show — the
Items are loading and none have arrived. Distinct from disabled: a Blocked Select is still
focusable, and the state clears by itself.
_Avoid_: Disabled, busy, inactive

**Active Option**:
The Option carrying visual focus — the one pointed at by `aria-activedescendant`. It is
highlighted by class, not by `:focus`, and holds no DOM focus.
_Avoid_: Focused option, highlighted option, hovered option

**Selected Option**:
An Option present in the current selection. Independent of the Active Option: the Active
Option is where the keyboard is, the Selected Option is what the model holds.
_Avoid_: Chosen option, current option

**Unresolved Value**:
A Value held by the model with no matching Item in `items` — either because the Items are
still loading, or because the Value is genuinely dangling. Not the same as no Value.
_Avoid_: Missing value, orphan value

**Search Query**:
The text that narrows a list. In the Select, it is the text in the search field, and it
derives the Visible Options; it resets when the popup closes. In the Tree, the consumer gives
it, and it derives the Visible Nodes. In the Autocomplete, it is the Dirty Query, and empty while the
Query is a Label. Distinct from Typeahead.
_Avoid_: Filter, filter text, search term

**Typeahead**:
Jumping the Active Option to the next Visible Option whose Label starts with recently
typed printable characters. A navigation aid only — it never narrows Visible Options.
_Avoid_: Search, filter, autocomplete

**Trigger**:
The element that holds DOM focus and opens the popup. Distinct from the control wrapper
around it, which owns layout and the focus ring but is not focusable. In Select it is
always a button with `role="combobox"`; when the Select is searchable, the search field inside
the popup is a second combobox, which takes the focus while the popup is open. In Autocomplete
the Trigger is the text input, and is itself the combobox.
_Avoid_: Input, button, control

### Autocomplete

An Autocomplete is a Select whose Trigger is the text input. It reuses Item, Option, Label,
Value, Key, Visible Options, Group, Active Option and Selected Option unchanged; the terms
below are the ones it adds or redefines.

**Query**:
The text in the Autocomplete's input. Distinct from the Select's Search Query, which is
internal and resets when the popup closes: a Query is modelled (`v-model:query`), survives
the popup closing, and is the only text surface the control has. An Autocomplete has no
Typeahead — the input owns every printable key.
_Avoid_: Filter, search text, input value

**Dirty Query**:
A Query that has text and does not describe the model: the user edited it since the last choice, or
there is no Value. The Value stays during the edit, except in Freeform. The list narrows
only by a Dirty Query, and Abandon undoes it.
_Avoid_: Unmatched query, invalid query, pending query

**Last Commit**:
The Option of the Value, remembered. Abandon puts its Label back. Usually it is the Selected Option.
They differ when a search on a server replaced `items`: the Value stays, `items` no longer hold its
Option, and the Last Commit is the only record of its Label. A Value set before its Items arrived has
none, and Abandon then leaves the text empty until the Items can supply a Label.
_Avoid_: Previous value, cached selection, pending option

**Abandon**:
Undoing the text when the user leaves it — by blur, by `Tab`, or by the second `Escape`. It undoes a Dirty
Query, and also an empty Query when the parent refused the clear and kept the Value. The Label of the Value
comes back, and the Value does not change. Freeform keeps the text.
_Avoid_: Cancel, revert, reset

**Freeform**:
The mode in which a Dirty Query survives Abandon and stands as the consumer's value, read as
`modelValue ?? query`. An edit therefore clears the Value at once. Not create-new-option entry: nothing is added to `items`, and no
Option is created. A Freeform Autocomplete still offers Options and still emits a Value when
one is chosen.
_Avoid_: Free text, custom value, freeSolo, combobox

### Tooltip

**Tooltip**:
A short, non-interactive description of its Anchor, shown on hover or focus and announced
as the Anchor's description. It never holds focus or anything clickable; on touch it is a
transient peek that never blocks the Anchor's own tap. Unless it is an Interactive Tooltip.
_Avoid_: Hint, title

**Surface**:
The element that holds a Tooltip's content, inside its positioned container. The Surface of
an Interactive Tooltip takes programmatic focus. Not the Anchor.
_Avoid_: Bubble, popup, body

**Interactive Tooltip**:
A Tooltip that may hold interactive content (e.g. Edit / Delete buttons). It is a preview,
so it uses no tooltip role. It shows on hover or a Tap. ArrowDown on the focused Anchor
shows it and moves focus into the Surface. Never follows the cursor.
_Avoid_: Hover card, rich tooltip, popover, toggletip

**Tooltip Group**:
A set of Anchors that take turns displaying one Tooltip. Moving between its Anchors
replaces the description within a continuous surface; different Tooltip Groups do not
share that continuity.
_Avoid_: Group (without Tooltip, ambiguous with Select), tooltip chain

**Tap**:
A touch press released without moving far enough to count as a drag. On the Anchor of an
Interactive Tooltip, a Tap opens the tooltip _instead of_ activating the Anchor; a press
that moves is a drag and opens nothing.
_Avoid_: Click, touch, press

**Sweep**:
A pointer moving between Anchors, measured as the window that follows leaving one. A
Tooltip opened during a Sweep skips its delay and entrance animation, because the pointer
is already reading tooltips. Movement within a Tooltip Group is a handoff of an existing
surface, not an entrance. A Tooltip merely being open elsewhere is not a Sweep.
_Avoid_: Repeat, chain, skip delay

### Calendar

**Period**:
The unit one selection covers — a date, a month, a quarter or a year. Every value the
Calendar carries is the first day of a Period, and every comparison it makes — selection,
bounds, the Today marker — is made at Period granularity.
_Avoid_: Granularity (that is time precision), view, type, unit

**Visible Date**:
The Date the Calendar is scrolled to. Distinct from the selection: a Calendar with no value
still has a Visible Date, and paging with the arrows changes it without changing the model.
What it anchors depends on the Period — a month's grid, a year's panel, or a page of years.
_Avoid_: Visible month, current month, displayed month, page

**Terminal View**:
The View that commits. It is whichever View matches the Period; every other View is a
Navigational Panel. `Escape` returns to the Terminal View, and from it `Escape` belongs to
whatever wraps the Calendar.
_Avoid_: Active view, final view, leaf view

**Navigational Panel**:
A View above the Terminal View, used to move the Visible Date rather than to choose a value.
Selecting in one never changes the model.
_Avoid_: Picker, chooser, overlay

**View**:
Which grid the Calendar is showing — days, months, quarters or years. Views replace one
another in place; they never layer. Changing View is navigation only; only the Terminal View
alters the selection.
_Avoid_: Mode (see mode), panel, screen

**Outside Day**:
A day cell in the grid belonging to the previous or next month. Drawn dimmed, but fully
selectable — selecting one moves the Visible Date to that day's own month. A Calendar that shows several
months has none.
_Avoid_: Padding day, adjacent day, spillover

**Selected Day**:
A day present in the current selection. Independent of which day holds focus: focus is where
the keyboard is, the Selected Day is what the model holds.
_Avoid_: Active day, chosen date, current day

**Today**:
The current day, read from the system clock while the Calendar is mounted. Ambient — never supplied
by a consumer. Independent of the selection; a day can be both.
_Avoid_: Now, current date

**Disabled Day**:
A day that cannot be selected and cannot be reached by the keyboard — it is outside what the
Calendar offers at all. Produced only by the Calendar's bounds.
_Avoid_: Unavailable (see below), invalid, blocked

**Unavailable Day**:
A day that is present and navigable but cannot be selected — a real, relevant date someone
cannot have. Focusable and announced as unavailable, and drawn struck through. Distinct from
a Disabled Day, which the keyboard never reaches; where both apply, Disabled wins.
_Avoid_: Disabled, taken, blocked

**Date Range**:
Every Period from a first to a last one, both included. A selection of a Calendar in range mode. Distinct
from a Range, which is a term of the Tree.
_Avoid_: Interval, span, period

**Pending Start**:
The first end of a Date Range that has no second end yet. It is not in the model: the model changes only when
the Date Range has both ends. The user picks it, or the parent gives it so that the user picks only the second
end.
_Avoid_: Anchor (that is a Tooltip and a Tree term), draft, partial range

**Out of Reach**:
A day that is free, or inside a correct Date Range, but that the next pick cannot take. Focusable, and drawn
muted when it is not selected. Distinct from an Unavailable Day, which is struck through.
_Avoid_: Unavailable, disabled, invalid

**Week Number**:
The ISO 8601 week a displayed row belongs to, defined as the ISO week of the Thursday inside
that row. Shown in its own non-interactive column. Because ISO weeks run Monday to Sunday, a
row starting on another day belongs to two of them, and the Thursday decides which is named.
_Avoid_: Week of year, week index, row number

### Menu

**Menu**:
A transient list of Menu Items, shown by a Menu Host and dismissed when one is activated.
It commands something that lives outside it; it holds no value of its own. Distinct from the
Select popup, which presents Options belonging to a model.
_Avoid_: Listbox, option list, dropdown, popup

**Menu Host**:
A Host whose Popover holds a Menu — `Dropdown` where a trigger element exists, `ContextMenu`
where only a cursor point does. A Menu owns no placement of its own, so every Menu has
exactly one Menu Host.
_Avoid_: Wrapper, container, popover, parent

**Menu Item**:
One row of a Menu. Activating it runs an effect and closes the Menu. Distinct from an Option:
an Option is a candidate Value the Select owns, a Menu Item is a thing to do.
_Avoid_: Option, action, entry, command

**Menu Group**:
A run of Menu Items bounded by `role="group"`, so a reader can tell where a set of Checked
Items starts and stops. Presentation and announcement only — navigation crosses Group
boundaries as if they were not there, exactly as a Select Group does.
_Avoid_: Section, category, radio group

**Checked Item**:
A Menu Item that reports a value its host already holds and sets that value when activated —
font size, text alignment. The host owns the value, so the Menu reads it and never stores it.
Distinct from a Selected Option, which the Select itself owns.
_Avoid_: Selected item, active item, radio item, toggle

**Focused Item**:
The Menu Item holding real DOM focus. A Menu roves `tabindex`, so where the keyboard is and
where focus is are the same place — there is no Active Option here, and no
`aria-activedescendant`.
_Avoid_: Active item, highlighted item, current item

### Slider

**Driven Thumb**:
The Thumb being dragged, or holding DOM focus. While a Thumb is driven the Slider does not
re-read Thumb positions from the model, because the model is the sorted projection of two
freely-ordered Thumbs and reading it back would teleport them through each other.
_Avoid_: Active thumb, current thumb, focused thumb

**Origin**:
The value the Fill grows from. Defaults to `min`, so a Fill normally starts at the Track's
left edge. A brightness Slider over `-100..100` sets it to 0 and fills outward from the
centre in whichever direction the value went.
_Avoid_: Start, base, zero, anchor

### Carousel

**Slide**:
One `CarouselItem`: the content that a Carousel scrolls as a unit.
_Avoid_: Item (that is the consumer's data in a Select), card, panel

**Page**:
A place where a Carousel rests, and the Slides that come into view together there. The buttons, the
indicators, the arrow keys, a drag and a swipe all stop at the same Pages. Counted from 1. How many
there are depends on the width: the last Slides cannot reach the leading edge, so Pages that would
rest at the same place are one Page.
_Avoid_: Slide (a Page can hold several), position, index, step

**Repeat**:
Slides that go round without an end: the first Slide comes after the last one. With too few Slides for
that, the Carousel scrolls back past them from the last Page to the first one.
_Avoid_: Infinite scroll, wrap

### Splitter

**Panel**:
One region of a Splitter, sized by the user through the handles beside it. The term means
only this. The surface a Popover draws is a Popover.
_Avoid_: Pane, section, column

**Layout**:
The sizes of all Panels of a Splitter, in percent of the space they share, adding up to 100.
A Panel sized in pixels still has a percent size in the Layout; the pixels are its limits and
its default, converted with the measured size. The column resizer in fit or fluid mode gives
its columns to the same arithmetic as a Layout: their widths in percent of the table width.
_Avoid_: Sizes, widths, split

**Draft Layout**:
The Layout a Splitter shows during a drag. It becomes the Layout on release, and Escape
discards it. The model never sees it.
_Avoid_: Preview, pending layout, live layout

**Landing**:
Where a drag that ends now puts a collapsible Panel that is between its collapsed size and its
minimum: collapsed, or expanded at its minimum. Set only while the Panel is in that range.
_Avoid_: Snap, target, destination

### Progress Bar

**Progress**:
How far a task has got, from none to complete. Forward-only and finite: a task ends.
Distinct from a measurement inside a known range — a battery level, a disk quota or a
strength score is a Meter, which this is not and does not become.
_Avoid_: Value, percentage, completion, status

**Indeterminate**:
A Progress Bar with no Progress to report: the task runs and nothing knows how far it has
got. Distinct from a task at none, which is a known zero. Indeterminate is a state of
knowledge, not a value, so there is nothing to announce and nothing to fill.
_Avoid_: Loading, busy, pending, infinite

### Switch

**Switch**:
An on/off control whose change takes effect at once. Distinct from a Checkbox, which states
an intention that a form submits later: a Switch has no pending state, is never required, and
is never one of a set of values. It is a `<button>`, so a `<label>` cannot name it and the
name must arrive as an attribute.
_Avoid_: Toggle, toggle button, checkbox

### Toggle Button

**Toggle Button**:
A button whose press leaves a state behind: it turns something on, and the next press turns it
off. The state is announced beside the name and never as the name, so the name holds still
while the state moves — a reader hears one fixed thing to do, plus whether it is already done.
Pressed is that state, drawn and announced from one attribute so the two cannot disagree. A
Pressed Toggle Button is still live: hover still answers, because pressing again turns it off.
Distinct from a Tab, which picks one of a set and cannot be un-picked; from a Checked Item,
whose value belongs to the host it commands; and from a Swap Button, which reports no state.
_Avoid_: Toggle, switch, checkbox, active, selected

**Swap Button**:
A button that renames itself. Each press advances to the next of a fixed list of states and
takes that state's name and glyph — "Switch to dark theme" becomes "Switch to light theme".
It reports no state of its own, because the name is the whole announcement and a state beside
it would say the same thing twice. Distinct from a Toggle Button, whose name is fixed.
_Avoid_: Toggle button, cycler, rotator

### Masked Input

A Masked Input is a text field that only accepts text of a fixed shape. One field carries
three readings of the same entry; the consumer writes exactly one of them.

**Masked Value**:
The text as the field shows it, literals and placeholder characters included —
`2026.01.0_`, `+1 (555) 123-4567`.
_Avoid_: Display value, formatted value, input value

**Unmasked Value**:
The text the user supplied, with the mask's literals and placeholders removed — `2026010`,
`15551234567`.
_Avoid_: Raw value, clean value

**Typed Value**:
The entry parsed into the type the mask describes — a `Date`, a `number`. Changes only at
two moments: a complete entry sets it, and an empty entry sets it to `null`. While the entry
is partial, it keeps the last complete entry, so the field and the Typed Value may disagree.
_Avoid_: Parsed value, real value, model

**Bound Value**:
The one reading the consumer writes. The other two are read-only consequences of it. A field
never accepts writes to two readings, because they could disagree. When the mask corrects a
written value — clamps `150` to `100` — the Bound Value takes the corrected form, so the
field and the model agree. A written value that the mask shows unchanged is not corrected,
even when the mask cannot hold all of it: a date field keeps the time of a written `Date`.
_Avoid_: Source value, primary value

**Partial Entry**:
An entry that is neither empty nor complete — `2026.01.1_`. It has no Typed Value of its
own. When the Typed Value is the Bound Value, leaving the field with a Partial Entry reverts
the field to the Typed Value. When the Unmasked Value or the Masked Value is bound, a
Partial Entry is a value like any other and stays.
In a Segment Input, a Partial Entry is a field where some Segments are empty: `09:––`.
_Avoid_: Incomplete value, invalid entry, draft

### Segment Input

A Segment Input is a field made of small inputs, one for each part of a value, such as the
hour and the minute of a time. `SegmentInput` is the base; `TimePicker` is built on it.

**Segment**:
One editable part of a Segment Input, with a range — the hour, from 0 to 23. Each Segment is
its own `role="spinbutton"` input. The text between two Segments, such as `:`, is a
**Literal**, and it is not a Segment.
_Avoid_: Field, part, column (the popover's columns show Segments; they are not Segments)

**Option Segment**:
A Segment whose values have names, such as AM and PM. It takes letters, not digits.
_Avoid_: Enum segment, toggle

**Pending Digits**:
Digits typed into a Segment that another digit can still follow — `1` in a 24-hour hour, which
can become `13`. The Segment shows them, but its value does not change until they commit: at
the next digit that completes the Segment, at a separator, at `Enter` or when focus leaves
the Segment.
_Avoid_: Buffer, draft, partial value (that is a Partial Entry)

### Tree

A Tree uses **Item**, **Label** and **Key** as Select defines them. Two Items with the same
Label are different Nodes when their Keys differ.

**Node**:
The normalised view of an Item in a Tree: its Key, Label, disabled state and its place in the
hierarchy. A Node is a thing the user can move to, and it is never only a heading. Distinct
from a Select Group, which navigation never sees.
_Avoid_: Option, treeitem (that is the ARIA role), entry, element

**Parent Node**:
A Node whose Item has a list of children, even an empty one, or says that it has children
that are not loaded yet. A Parent Node can be expanded and collapsed. A Parent Node can have no
children.
_Avoid_: Directory, folder, branch, group

**Unloaded Parent Node**:
A Parent Node whose Item says that it has children, and whose children are not in the Tree
yet. Expanding it loads them. When they arrive, it is an ordinary Parent Node.
_Avoid_: Lazy node, async node, pending node (loading is a moment, not a kind of Node)

**Leaf Node**:
A Node whose Item has no list of children and does not say that it has children. It cannot be
expanded.
_Avoid_: File, terminal node, child

**Expander**:
The control at the start of a Parent Node row. A click on it only expands or collapses the
Parent Node, and never changes the selection.
_Avoid_: Toggle (that is a Selection Behavior and a verb), chevron, caret, twisty

**Expanded**:
The state of a Parent Node whose children are shown. Expansion is view state that the
consumer can hold. It is never a property of the Item. During a search, the Tree holds a
separate expansion that starts with every ancestor of a Matching Node Expanded. The Tree
discards it when the Search Query changes or the search ends. The consumer's expansion does not
change, except that a load that fails collapses its Node there too.
_Avoid_: Open, unfolded

**Visible Nodes**:
The Nodes whose ancestors are all Expanded, in the order the Tree shows them. During a search,
only Matching Nodes, their ancestors, and the Nodes below a Matching Node that has no Matching
Node below it can be Visible Nodes. Keyboard navigation, Typeahead
and a Range operate over Visible Nodes only. A Node inside a collapsed Parent Node is not a
Visible Node.
_Avoid_: Flattened nodes, shown nodes

**Matching Node**:
A Node that the Search Query matches. Only a loaded Node can be a Matching Node. A Node that
a search hides keeps its selection, and a Cascade still reaches it.
_Avoid_: Filtered node, search result, hit

**Context Node**:
A Node that a search shows only because a Matching Node is below it. A Matching Node is not a
Context Node. A Node below a Matching Node with no Matching Node below it is not a Context Node
either: the user expanded that Matching Node to see it.
_Avoid_: Search context, match ancestor

**Focused Node**:
The Node where the keyboard is. A Tree roves `tabindex`, so its row, or a control in that row,
holds real DOM focus. There is no Active Node and no `aria-activedescendant`. In a virtual Tree a
key can move the Focused Node to a row that is not rendered yet; until that row mounts, DOM focus
stays on the row of the previous Focused Node.
_Avoid_: Active node, highlighted node, current node

**Activation**:
The user does the main thing with a Node: a plain click on its row, or `Enter` on the Focused Node.
The Tree reports it, and the consumer can cancel what the Tree does next. Space, a click on the
checkbox and a gesture with a modifier key change the selection and are not an Activation. A disabled
Node has no Activation.
_Avoid_: Row click (that is only the pointer), action, open

**Reveal**:
To expand the ancestors of a Node and scroll to it, so that the user sees it. Not possible for a Node
that is not loaded or that a search hides.
_Avoid_: Show, jump to, scroll into view (that is only the last step)

**Kept Row**:
A Rendered Row of a virtual Tree that stays in the document outside the view because the user
is still using it: the row of the Focused Node, the row that holds DOM focus while focus moves,
the row that Tab enters, or the row that started a drag. It stays at its own position in the
list.
_Avoid_: Pinned row, persisted row, sticky row

**Selected Node**:
A Node whose Value the model holds. Independent of the Focused Node: a Tree with no model
has no Selected Node and is still navigable. A checkbox, when the Tree shows one, is a view of
this state and not a second state.
_Avoid_: Chosen node, active node, checked node

**Selection Behavior**:
How a plain click changes the selection of a Tree, single or multiple. Under **toggle**, the
default, a click on a Node of a multiple Tree adds or removes it and keeps the other Selected
Nodes. Under **replace**, a click makes that Node the only Selected Node, and a modifier key
is needed to keep the others. Under replace, the selection also follows the Focused Node when
a key moves it.
_Avoid_: Selection mode (that is single or multiple), select style

**Anchor Node**:
The fixed end of a Range. An action without Shift that changes the selection or, under
replace, moves the selection sets it. An action with Shift extends a Range from it and never
moves it. A change of the model from outside removes it. Distinct from the Focused Node, which is
the moving end.
_Avoid_: Pivot, origin, last selected node

**Range**:
The Visible Nodes from the Anchor Node to a target Node, both included, in the order the Tree
shows them. A Node inside a collapsed Parent Node is never in a Range. A Node that cannot be
selected is in the Range but its selection does not change. Under toggle, every Node of the
Range takes the new state of the target Node.
_Avoid_: Span, block, contiguous selection

**Cascade**:
An opt-in rule of a multiple Tree: a selection change on a Parent Node also applies to the
Nodes below it, and a Parent Node shows the state of the Nodes below it. The Cascade Leaves
decide the state of every other Parent Node. A disabled Cascade Leaf keeps its state, and a
disabled Parent Node does not stop a Cascade. There is still one state: the selection.
_Avoid_: Propagation, check strictly, tri-state mode

**Cascade Leaf**:
Under a Cascade, a Node whose own Value carries its state: a Leaf Node, an empty or Unloaded
Parent Node, or a Parent Node with no enabled Cascade Leaf below it. "Leaf" in a Cascade rule
means a Cascade Leaf.
_Avoid_: Leaf Node (that is never a Parent Node), terminal node

**Partly Selected Node**:
Under a Cascade, a Parent Node that is not selected and has a selected leaf below it. It is
derived from the selection and never stored in the model. Its checkbox is indeterminate, and
its row has `aria-checked="mixed"`.
_Avoid_: Indeterminate node (that is the checkbox picture), partial checked, mixed (that is
the ARIA value), half-selected

**Move**:
A change of place of one or more Nodes inside one Tree, made with the pointer, the keyboard or a
control of the page, such as a menu in the row.
The Tree only says where the Nodes go. The consumer changes the Items. No Move starts or ends
during a search, because a Drop Position can be next to a hidden Node.
_Avoid_: Reorder (a Move can also change the parent), sort, transfer

**Moved Nodes**:
The Nodes that one Move carries. When the user moves a Selected Node, they are the Selected
Nodes that can move, without the ones below another Selected Node, because those go with their
ancestor. Otherwise, they are the one Node the user moves.
_Avoid_: Dragged nodes (a keyboard Move has no drag), drag items, payload

**Drop Position**:
Where the Moved Nodes go relative to a Node: **before** it or **after** it, as its siblings,
or **on** it, as its last children.
_Avoid_: Drop zone, insertion point, -1/0/1

**Drop Target**:
A Node and a Drop Position. After the last child of a Parent Node, one place on the screen can
be several Drop Targets: after the child, or after one of its ancestors. The user chooses the
level.
_Avoid_: Drop zone, landing spot (that is the `DragList` term), cursor

### Listbox

A Listbox uses **Item**, **Option**, **Value**, **Key**, **Group** and **Active Option** as Select
defines them.

**Listbox**:
A component that shows its Options with no trigger and holds which of them are selected. The list
in the popup of a Select or an Autocomplete, and each list of a Transfer List, has the ARIA role
`listbox` but is not a Listbox: there the component around the list holds the state.
_Avoid_: Option list, select list, Menu (its rows are commands and it holds no value)

### Transfer List

**Transfer List**:
A component that splits one set of Items into two lists, the Available List and the Chosen
List, and lets the user move Items between them. What it reports is which Items are Chosen;
every other Item is Available. A column picker and a calendar picker are both Transfer Lists.
_Avoid_: Dual list, shuttle, list builder

**Available List**:
The list that holds every Item that is not Chosen.
_Avoid_: Source list, left list, unselected list

**Chosen List**:
The list that holds the Chosen Items.
_Avoid_: Target list, right list, selected list

**Chosen Item**:
An Item in the Chosen List. Being Chosen is what the model records. A Chosen Item is not a
Checked Item: one is where the Item is, the other is what the user has ticked.
_Avoid_: Selected item (that is a Select term), picked item

**Checked Item**:
An Item ticked in a list that has checks. In check mode it waits to be Transferred. In click
mode only `chosenCheckable` gives checks, to the Chosen List, and they are for the consumer's
own actions: nothing Transfers them. Checking an Item does not make it
Chosen. Each list is a listbox, so a screen reader announces a Checked
Item as "selected"; the term stays Checked Item, because a Selected Option is what a model holds.
_Avoid_: Selected item, marked item, highlighted item

**Transfer**:
Moving Items of one list into the other. In check mode it moves all the Checked Items of a
list, or one Item from the button of its row. In click mode a click on a row moves its Item.
`Enter`, or `Space` in a list with no checks, moves the Item of the Active Option. The button in
the header of a list moves all its Visible Items. With `chosenCheckable`, a click on the check
area of a row checks it and does not move it. A Transfer never moves a Locked Item. The only
thing that changes which Items are Chosen.
_Avoid_: Move (that is a Tree term), shift, swap

**Reorder**:
Changing the position of one row in the Chosen List or in a Listbox, with `reorderable`: a drag on
the handle of the row, a choice in the menu of that handle, or `Alt` and an arrow on the Active
Option. It never changes which Items are Chosen or selected. In a Transfer List it writes the model,
and the Available List never Reorders. In a Listbox it writes the Items. Not possible while the list
hides a row or shows the rows in another order.
_Avoid_: Sort, move (that is a Tree term), rearrange

**List Filter**:
The consumer's own test that narrows one list, beside the Search Query. It hides Items; it
never changes which Items are Chosen, and an Item it hides keeps its check.
_Avoid_: Filter function, search (that is the Search Query), group

**Visible Items**:
The Items of one list that match the Search Query and pass the List Filter. Select all acts
on them, and so does the button in the header of a list in click mode; a Transfer of the
Checked Items does not stop at them.
_Avoid_: Filtered items, shown items, Visible Options (that is a Select term)

**Locked Item**:
An Item that cannot be Checked and is never Transferred: it stays in whichever list it is
in. Still shown, still counted and still reached by the keyboard, and never Checked by Select
all. The Lock fixes the list, not the position: a Locked Item in the Chosen List can Reorder.
_Avoid_: Hidden item, fixed item

### Skip Nav

**Skip Link**:
A link, placed before the repeated navigation, that moves the user past that navigation to a
Skip Target. Hidden until it holds focus, and never absent from the accessibility tree.
_Avoid_: Skip nav (that is the component), bypass link, jump link

**Skip Target**:
The element that receives focus when a Skip Link is activated; by default the main content
of the page. It is not required to be focusable beforehand.
_Avoid_: Anchor (that is a Tooltip term), destination, main-content id

### Docs

**Docs Site**:
The `/docs` section of this app. It renders the written knowledge about the base components
and composables for the people and agents building the app. Not a public library site.
_Avoid_: Documentation page, storybook, styleguide

**Component Page**:
The one Docs Site route for a component, such as `/docs/components/select`. It has up to three
tabs: Usage, which is the README; Demo; and Design, which is the DESIGN file. A tab exists only
when it has content, so a component with no Playground page has no Demo tab, and one with no
DESIGN file has no Design tab.
_Avoid_: Doc page, component docs

**Demo**:
A Playground page mounted inside a Component Page. It is the existing bench page for the
component, not a curated example. Pages that only type-check (`*-types.vue`) are never a Demo.
_Avoid_: Example, sandbox, story

**Example**:
A Playground page that solves one realistic task with the base components. The Docs Site shows it
with its source, at a route such as `/docs/examples/flight-search`, and the Demo tab of each
component that it teaches links to it. It is made to be read, not to be copied unchanged.
_Avoid_: Block, recipe, Demo (that is the bench page of one component)
