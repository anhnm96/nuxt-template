# Autocomplete — design

Why this component is built the way it is. For how to *use* it — props, slots, keyboard, a11y —
see [README.md](./README.md).

Terms in Title Case are defined in [CONTEXT.md](../../../../CONTEXT.md). The architectural
rationale lives in
[ADR-0012](../../../../docs/adr/0012-autocomplete-is-separate-from-select.md), which also
explains why [ADR-0003](../../../../docs/adr/0003-select-handles-both-modes-in-one-component.md)
does not extend to it.

## Purpose

An editable combobox: one Option or none, chosen by typing. Two things make it a different
widget from a searchable Select rather than a mode of one.

The Trigger is the text input, so there is no second field inside the popup and `role="combobox"`
never moves. And in `freeform` the value may be text that corresponds to no Item — which breaks
the invariant Select is built on, that `items` is the single source of truth for membership and
identity.

## Shape

```
base/autocomplete/
  Autocomplete.vue          root: props, both models, the open/clear/toggle gestures
  AutocompleteControl.vue   the control box: input, clear button, chevron, $attrs split
  AutocompletePopup.vue     the frozen view, around the shared ListboxView
  useAutocomplete.ts        the policy: two models, Last Commit, Abandon, keyboard
  context.ts                createContext, per the house pattern

base/listbox/               shared with Select (ADR-0012)
  props.ts                  the props and slots that the three lists have in common
  ListboxView.vue           role="listbox": Groups, the empty state, the first-load state
  ListboxOption.vue         role="option" (NOT a <Button>)

composables/
  useOptionList.ts          the option-list model, shared with Select (ADR-0012)
  useListboxOpen.ts         the open protocol, shared with Select (ADR-0012)
```

The folder mirrors `base/select/` deliberately, and the two share their model: Items become
Options, a Query narrows them, Groups cluster them and the Active Option moves over them, all in
[`useOptionList`](../../../composables/useOptionList.ts). What stays here is the policy — the two
models and the rule between them, the Last Commit, Abandon, the open positions and the
keymap. See ADR-0012 for why the boundary falls there.

The widget decides which text is a search and gives the list only that: `searchQuery` is the Query while
it is Dirty, and empty while it is the echo of a Label. The popup and the status region read the same
one. `useOptionList` holds no opinion about the reason. Its only *policy* hook is `skipFilter`, which
takes `externalFilter`; the rest of its options describe the list itself (`filterFn`, `loop`,
`typeahead`). See "Debouncing and the minimum Query belong to the consumer" for the second hook that was
removed.

## When the Value changes

Everything below is derived from one rule, rather than decided separately:

> The Value changes only when the user chooses an Option or empties the text. In Freeform, any edit
> clears it.

Two models can disagree. Pick Japan and delete a character: the model says `jp` while the box says
`Japa`. The component allows that, and marks the Query as Dirty until the user chooses, empties the
text, or leaves.

**Why the Value stays.** The first version cleared it on the first edited character, and Abandon wrote
it back. The model never lied, but a consumer acts on what it emits. A city that depends on a country
was cleared by the `null`, and the `jp` that followed did not bring it back: one `Backspace` and one
`Tab` lost data in another field. A model that reports choices has no such event. ADR-0012 records the
mistake.

**Why the difference is safe.** It lasts only while the focus is in the field. Every exit runs Abandon,
which puts the Label back, and `Enter` does not submit a form before that. The Value does not come late
either: a choice and a clear emit at once.

**Why Freeform clears it.** The text is the value there, and the consumer reads `modelValue ?? query`.
An old Value would win over the new text.

What falls out of the rule:

- **Dirty Query.** There is text, and the user edited it (`isEdited`) or there is no Value. The second
  half covers text with no choice behind it: Freeform text, or a Query that the consumer restored.
- **Filtering.** Filter only while the Query is Dirty. Any other text is the echo of a Label, so the
  list shows everything and a filled field stays browsable. `query === someLabel` cannot replace the
  flag: a user who types a full Label by hand is still searching.
- **No conditional model type.** `freeform` narrows nothing, so ADR-0003's `M & boolean` casting
  problem does not arise.

### Where the rule is

In `handleInput`, not in a watcher. A watcher on `query` would also run for the Label that `commit` and
`abandon` write. `handleInput` is the only place the Query changes by typing, which makes it the only
place that has to care.

One watcher does exist, on the Value and the Option it resolves to. It writes the Label for a change
from *outside*: an initial model, a form reset, or an Item that arrives with a later `items`. It leaves
an edit alone. The Value stays during an edit, so new `items` resolve it again after each server search,
and a Label written then would replace what the user types.

### `Enter` with a Dirty Query

With no Active Option, `Enter` passes through, so a form submits. Not with text that Abandon would undo:
the form would send `jp`, or `null`, under a text that says `zzz`. The user has two ways on: choose an
Option, or press `Escape` until the Label is back.

## Abandon

Blur, `Tab` and the second `Escape` share one policy, because they are one intention.

The empty-Query branch is the part worth not "fixing". Putting the Label back over an empty
field would mean the field has no "off" — and emptying the field is the keyboard path to
clearing, since `Delete` and `Backspace` are text keys here and cannot carry Select's clear
shortcut. A partial Query is genuinely ambiguous, a slip or an abandoned edit, so the
conservative reading wins there and not for empty.

That leaves one seam, accepted: delete down to `Fra` and leave, and Japan comes back; delete all
the way and leave, and the field is empty. The same gesture, decided by one character.

### Blur closes before it abandons, and the order is the point

A press outside takes the focus on `mousedown`; click-outside closes the popup on `click`. Abandoning
first would put the Label back while the popup was still open, and the list would visibly flip from "No
results" to every Option in the gap between those two events. So `onBlur` calls `close()` and
then `abandon()`.

Closing on blur is right on its own terms as well: a field that has lost focus should not leave
a popup behind. It is always safe here, because every pointer gesture inside the control
prevents `mousedown`.

### A switch to another window is not a leave

The browser fires a native `blur` on the input for it, and Abandon once ran there. A user who went to
copy a name from another window came back to a field without their text. The input is still the focused
element of its document then, and `useControlFocus` reports a `blur` only when it is not. So Abandon runs
from that one, and the component has one answer to "did the user leave?".

What this gives up: the difference between the Value and the text can last while the window is in the
background. Nothing can submit the form from there.

### The popup freezes what it draws while closing

Closing first is not sufficient. `Popover` keeps its surface mounted through its leave
transition, and the Label that `abandon()` writes lands inside that window, so the swap would still
be visible on the way out. `AutocompletePopup` resolves the whole render into one `view` value and
stops updating it while `isOpen` is false.

It watches `isOpen` as well as the view, so reopening picks the live state back up. The popup
does remount on each open today, which would hide the omission — and would leave this depending
on a detail of how `PopoverSurface` nests its `v-if` inside its `<Transition>`.

`useAutocomplete` is untouched by any of this: it keeps reporting the truth, and only what is
drawn is frozen. Nothing is navigable while the popup closes, so the freeze costs nothing.

### Focus is not restored on close

A Popover returns focus on close only when focus is inside a Popover surface at that moment.
Focus never leaves the input here, so the restore never runs, and the component sets no
option for it.

### Last Commit holds the Label, because `items` may not

Abandon needs the Label of the Value. Usually the Selected Option has it. Under `externalFilter` each
search replaces `items`, so the Option of the Value is often gone by the time the user leaves.
`lastCommit` keeps it.

A watcher on the resolved selection records it, not `commit`. A Value from the parent, or one whose Item
arrives with a later `items`, is then remembered too. It is dropped when the Value is another one, so
Abandon cannot show an old Label for a new Value.

A Value set before its Items arrive has no Label at all, and the field looks empty for that whole
window. Loading `items` asynchronously is a supported shape, so the window is not the consumer's
mistake. Abandon then goes back to empty and the Value stays. The watcher writes the Label when the Item
arrives.

### The parent writes the Value

A Value from the parent ends the edit, and its Label replaces the text. Without a Label the text goes
empty, for a `null` and for a Value with no Item: the old Label would name a Value that the model no
longer has.

A text that changed *together with* the Value stays, unless it is a Label that the component wrote. The
parent then gave both, as for a Freeform draft that it opens again. Or it cleared the Value because of
the user's edit, and the edit is what the user typed.

The parent can also not keep a choice: it refuses the Value, or adds it to a list and resets the model
in the same tick. The model then never changes in the eyes of the component, so no watcher runs, and the
field would show a Label over a model without it. `commit` therefore reads the model again after the
update, and goes back to the Value that stayed. A parent that takes the Value later shows its Label then,
as in `Select`, whose trigger always shows the model.

So the component must tell its own writes from the parent's. In Freeform it writes `null` itself during
an edit, and the text must stay. Every write goes through `writeValue`, which records what it wrote.

The watcher compares Values by Key and not by identity. A parent that builds its object in the template
gives a new one on each render, and each keystroke can render the parent. `undefined` and `null` count as
the same Value, because a form that normalises its shape takes nothing away.

A parent that changes its dataset must also reset the Value. The component cannot detect the change:
under `externalFilter` every search replaces `items`, and a Value missing from the results is the normal
case there.

## Escape is two-stage

The first press dismisses the popup and leaves the text alone; the second puts the Label
back. They are different intentions that share a key: "get this list out of my way" is not
"undo my edit".

Stage one has to stop propagation, because
[`Popover` owns `Escape`](../popover/usePopover.ts) with `stopImmediatePropagation` and would
otherwise close the popup before this component could tell the two stages apart. Stage two is
consumed only when there is an edit to undo, so an enclosing dialog still sees the key in every
other case. Freeform text is never undone, so there the key always passes.

## Auto-highlight, and why it is a prefix match

Typing with no Active Option means `Enter` does nothing, and every selection costs an extra
`ArrowDown`. Highlighting the first match fixes that, and lays a trap in `freeform`: the user
types a custom value in full, presses `Enter` meaning *"use what I typed"*, and commits a
suggestion they were ignoring.

So `autoHighlight` defaults to `!freeform` and matches on a **prefix** of the Label. The default
filter matches substrings, so the top row may merely *contain* the Query — committing that on
`Enter` is the trap in miniature. Falling back to no Active Option makes `Enter` mean "use my
text", which is the safe reading.

The highlight moves through `navigate`, which also scrolls. A user who paged down and then typed would
otherwise have an Active Option above the view, and `Enter` would commit an Option that they cannot
see. When the Query highlights nothing, the list goes back to its top, because the matches of a new
Query start there.

New Options get a highlight only after an edit, while the popup stays open (`followsQuery`). Under
`externalFilter` they are the matches of that edit. In a list that the user opened to browse, they are a
page from `loadMore`, and a highlight would scroll the list from its end back to its top.

`freeform` still does exactly one thing. `autoHighlight` is a separate prop that merely *starts*
in the sensible place for each mode, so a consumer who wants freeform with auto-highlight writes
one attribute. Under a coupled design they could not.

### `autoHighlight: undefined` is load-bearing

A `boolean` prop compiles to `type: Boolean`, and Vue's Boolean casting turns an *absent* prop
into `false` unless the options object carries a `default` key. Without
`autoHighlight: undefined` in `withDefaults`, "not set" and "off" become the same value and the
`!freeform` default can never fire.

Nothing else fails when that regresses — the component merely stops highlighting, which reads as
a missing feature rather than a bug. `AutocompleteState.spec.ts` guards it directly. This is the
same casting rule as ADR-0003, and the same one that ruled out a `filterFn: false` sentinel in
Select.

## Opening

| gesture | Active Option |
| --- | --- |
| typing | none; auto-highlight then decides |
| `ArrowDown` / `ArrowUp` | the Selected Option, else first / last |
| click on the input, or the chevron | the Selected Option, else **none** |
| `Tab` into the field | the popup does not open |

A click is browsing, not navigating. Activating whichever Option happens to be first would make
`Enter` commit something the user never looked at, so `selected-or-none` exists as its own
position for pointer opens.

`Tab` must not open: a form of six fields should not fire six listboxes open and shut, and
open-on-focus would fight Abandon — the restore runs, focus returns, and the popup reopens.

Clicking the input when it is already open does nothing. Repositioning the Active Option there
would move the highlight out from under a user who only wanted the caret.

## Relationship to the Popover

This component is a **Field Popover**: it builds on
[`usePopover`](../popover/README.md) directly rather than on `Dropdown`. See CONTEXT.md for
the term, and [ADR-0013](../../../../docs/adr/0013-popover-mechanism-is-separate-from-dropdown.md)
for the split.

A bare `Popover` merges nothing onto its reference, so none of this component's requirements
need stating as options.
It does not toggle on click, does not take `ArrowDown`, and does not move focus into the
Popover — which is exactly what an input Trigger needs, because clicking must place a caret and
every printable key belongs to the field. No option is set against the default: focus never
enters the Popover, so its restore never runs.

This replaced four props on `Dropdown` whose only job was to switch `Dropdown` off
(`manage-keyboard`, `focus-on-open`, `triggers="[]"`, `dismiss-on-click-outside`). Three of them
no longer exist anywhere; `dismissOnClickOutside` remains, as a plain boolean.

The control is the Popover's reference, and click-outside treats the reference as inside (see
[the Popover's DESIGN.md](../popover/DESIGN.md)). A click that places the caret therefore never
dismisses. The chevron is the only pointer gesture that closes from inside the control.

**`dismissOnClickOutside: true` in `Popover`'s `withDefaults` is load-bearing**, by the same
casting rule as `autoHighlight` above. Without the entry Vue casts the absent prop to `false`,
and click-outside stops silently for this component and for every other `Popover` host. It
shipped broken that way once, on `Dropdown`, and no existing test noticed. `Popover.spec.ts`
and `Dropdown.spec.ts` now guard it.

### The attribute order in `AutocompleteControl`

`v-bind="inputAttrs"` is spread **before** the input's own attributes. With `inheritAttrs: false`,
anything in `$attrs` or `pt.input` lands on the input, and after them it would silently replace the
combobox's `id`, `data-slot` or `aria-haspopup`. It failed that way the first time: this component
still used `Dropdown`, which merges its trigger attributes onto whatever it is given, and every test in
the suite went red at once. `SelectControl` orders its trigger the same way, for the same reason.

## Loading never blocks

Select refuses to open while loading with no Items, because the popup would be an empty box with
a spinner the trigger already shows. Here that is backwards: the keystroke that starts the
request is the same one that should show the popup.

`listboxIsRendered` lives in the composable rather than being recomputed in the popup and the
control. The popup branches on it and the input's `aria-controls` / `aria-activedescendant` hang
off it; an `aria-controls` pointing at an id that resolves to nothing is worse than no
relationship at all, so the three must not drift.

## The popup sizes itself, not its list

`.select-list` carries Select's `min-width: max(var(--trigger-width), 180px)`, and only two of
the three popup states render it. The loading state has no list, so the
popover collapsed to the width of a spinner or a line of text. `.autocomplete-popup` takes the
sizing instead, so every state is the same width.

Select never showed this: it refuses to open while it has nothing to list, so that branch is
nearly unreachable there. An Autocomplete always opens, which puts the loading state on the
path of every server-backed search.

## Two empty states, not one

Loading-with-nothing and loaded-with-no-matches are ordered rather than combined. Collapsing the
first into the second is the common bug: a field announcing "No results" while it is still
fetching them is wrong, and under `externalFilter` it would be wrong for the length of every
request.

## The Query waits for an IME composition to end

Japanese, Chinese and Korean text goes through an IME in steps, and each step fires `input`.
`AutocompleteControl` sends the Query only when no composition is in progress, and again on
`compositionend`, because Chrome and Firefox fire the last `input` before it. On a desktop, a step
therefore never filters the list, clears the Value or moves the auto-highlight. The keymap ignores keys
during a composition too: Enter confirms the IME candidate and must not commit an Option, and
Escape cancels the composition and must not close the popup (`usePopover` checks it as well).

Safari fires a last `input` after `compositionend`, so the confirmed text arrives twice. `handleInput`
ignores a text that the Query has already.

**On Android each step searches.** Some Android keyboards keep every word in composition, Latin text
too. A Query that waits would show nothing until the user types a space. `base-ui` turns its check off
there for the same reason. `searchesInComposition` decides it for this input and for the search fields of
`Select`, `Listbox` and `TransferList`. Not tested on a device.

**A render does not touch a composition, and a commit or a clear does.** Vue writes `value` to an input on
each render of its component. The reply of a server search can arrive while the user composes the next
word, and it would write the old Query over that word. So `useAutocomplete` keeps the text of the
composition, and the input shows it in place of the Query. A choice of an Option, a clear or a new Query
from the parent ends it.

`v-model` is not enough here, although the search fields of the other lists have it. It also leaves the
input alone during a composition, but then for every write. The user composes `ech` and taps "Echo Valley":
the input kept `ech`, sent it again when the composition ended, and in Freeform the Value was lost. A tap
on an Option does not end the composition, because the Option cancels `mousedown`. On Android that is the
usual way to choose.

`Tree` needs no such guard. Its search field belongs to the consumer, outside the Tree.

## Debouncing and the minimum Query belong to the consumer

The `search` event fires at once for each new text. A debounced event would hide the moment that the
user typed more, and the consumer needs that moment: it makes the list stale, starts the spinner and
invalidates the request in flight. `query` cannot be debounced either. In `freeform` it is the value,
which would then lag on a timer.

The same argument retired a `minQueryLength` prop that this component used to carry. The consumer who
debounces also decides which texts are worth a request, so a prop restating the number gave the
component a second copy of a decision it could not make. It also cost a rule nobody could guess: the
minimum gates *searching*, so it must not apply to the Label of a choice, which is often shorter. The
prop kept a `suppressOptions` hook alive in `useOptionList`, which is the settings bag ADR-0012 argued
the shared module must not become.

### Why `search` is an event and not a watcher on `query`

A consumer could already watch `query`. That watcher also ran for every Label that the component wrote,
so it had to look at the Value to skip a Selected Option, and it needed a counter to invalidate old
requests. The recipe was 45 lines and three reviews each found a defect in it: a clear that came late, an
old reply that was accepted, and a "No results" before any request.

`search` fires only when the user changes the text. An edit and the clear button both do that. A choice,
Abandon and a write from the parent do not. The recipe in the README then has one handler that runs at
once, and one debounced request that only delivers.

Two consequences are accepted. The component cannot tell the consumer that a text is no longer a search,
so under `externalFilter` the list keeps its last results after an abandoned edit. And a parent that
resets the Value resets its own results, because it gets no event for its own write.

### `emptyText` moves with the minimum

Below the minimum the component sees an empty list and no loading, so it says "No results", which is
false. Only the consumer knows the minimum, so only the consumer can word it:

```html
:empty-text="canSearch ? 'No results' : 'Type at least 2 characters'"
```

## `focus` and `blur` belong to the control

They are events of the component and not native listeners on the input. Abandon runs first, so a
consumer that validates on `blur` reads the Query that stays. `useControlFocus` reports them for `Select`
too: see its [DESIGN.md](../select/DESIGN.md#focus-and-blur-belong-to-the-control).

## Out of scope

- **Multiple selection** — one Option or none. Tags are a display treatment for a different
  component, not this one.
- **Create-new-option entry** — `freeform` already makes the typed text the value, so a
  "Create «foo»" row would be a second way to do what typing did.
- **Inline completion** (`aria-autocomplete="both"`) — the completed text looks like a choice that the
  user did not make, it is hostile in `freeform`, and it makes `Backspace` behave differently from every other field.
- **A minimum Query length** — the consumer who debounces already decides which Queries earn a
  request, so the component would hold a second copy of that number. See "Debouncing and the
  minimum Query belong to the consumer" for the rule it cost.
