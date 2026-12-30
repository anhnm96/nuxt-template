# Select — design

Why this component is built the way it is. For how to *use* it — props, slots,
keyboard, a11y — see [README.md](./README.md).

Terms in Title Case are defined in
[CONTEXT.md](../../../../CONTEXT.md). Architectural rationale lives in
[ADR-0001](../../../../docs/adr/0001-select-uses-aria-activedescendant.md) and
[ADR-0003](../../../../docs/adr/0003-select-handles-both-modes-in-one-component.md).

## Purpose

One accessible Select for both selection modes: `multiple` switches between them and
narrows `v-model` to match (ADR-0003).

The 25 call sites in this app set the ceiling for what it has to do. None of them use
slots, option groups, `editable`, or lists over ~50 options, which is why freeform entry is
out of scope below rather than deferred. A list of some thousand Options is opt-in through
`virtual`; `base/listbox/DESIGN.md` has the design.

## Shape

```
base/select/
  Select.vue          both modes; `multiple` narrows `v-model` (ADR-0003)
  SelectControl.vue   shared: wrapper, trigger, clear button, indicator, $attrs split
  SelectPopup.vue     the popup: the search field and the shared ListboxView
  SelectSearch.vue    the search field, apart so that a key does not render the Rows
  useSelect.ts        the policy: Search Query, when it may open, keyboard
  context.ts          createContext, per the accordion/carousel/dnd house pattern

base/listbox/         shared with Autocomplete (ADR-0012)
  props.ts            the props and slots that the three lists have in common
  ListboxView.vue     role="listbox": Groups, the empty state, the first-load state
  ListboxOption.vue   role="option" (NOT a <Button>)

composables/list/
  useOptionList.ts    the option-list model, shared with Autocomplete (ADR-0012)
  useListboxOpen.ts   the open protocol, shared with Autocomplete (ADR-0012)
  useActiveFollowsSearch.ts   the first match becomes the Active Option, shared with Listbox
  useOptionSelection.ts       one Value or an array of them, shared with Listbox
```

Items becoming Options, the Query narrowing them, Groups clustering them and the Active Option
moving over them all live in [`useOptionList`](../../../composables/list/useOptionList.ts), which
`Autocomplete` shares. What stays in `useSelect` is what makes a Select a Select: a Search Query
it resets on close, `isBlocked`, the two selection modes, and the keymap. The glossary is the
seam — Item through Visible Options and Active Option is shared; how a widget drives them is not.

`data-slot="dropdown-trigger"` is what Dropdown would merge on, so the control's
trigger uses `data-slot="select-trigger"`.

`SelectItem.vue` as it exists today is deleted — it encodes the rejected model where slot
children declare membership.

## Selection mode

`multiple` is declared **`M & boolean`**, never a bare `M`: a naked type parameter compiles to
`type: null`, Vue skips Boolean casting, and `<Select multiple>` arrives as `""` — falsy — so
the component silently behaves as single-select. The intersection emits `Boolean` while
TypeScript still infers the literal, which is what narrows `v-model` to `V[]` or `V | null`.

Two guards exist because that failure is invisible at runtime and to ordinary tests: the
`multiple: ''` case in `SelectModes.spec.ts`, and `pages/playground/select-types.vue`, which
`vue-tsc` checks. Neither is decorative — see ADR-0003.

`modelValue` has no `default`, since the modes would need different ones. The `#value` slot has
one signature for both: `{ modelValue, option, options, unresolvedCount }`.

## Core model

The `items` array is the single source of truth for option membership, order and identity.
Slots control presentation only; they can never add, remove or reorder an Option.

Each Item normalizes to an Option via four accessors, each `keyof T | ((item: T) => X)`,
mirroring `useCheckbox`'s `valueAdapter` overloads:

| prop | yields | notes |
| --- | --- | --- |
| `itemLabel` | `string` | rendered; matched by Search and Typeahead |
| `itemValue` | anything | what `v-model` emits; omit ⇒ the whole Item |
| `itemKey` | primitive | identity; **required** when `itemValue` is omitted |
| `itemDisabled` | `boolean` | optional |
| `itemKeywords` | `string[]` | optional; matched by Search, never rendered |

Groups are opt-in via a fifth accessor, `itemGroup`, yielding the Group's display label.

**Key is not Value.** Matching `modelValue` back to an Item is always done on Key, never on
Value. Two structurally-equal Values from different sources — a saved search restored from a
URL query vs. a freshly-fetched list — are not reference-equal, and `find(i => i[v] === val)`
would silently return `undefined`. Key also serves as the `v-for` key and gives multiple mode
O(1) `Set` membership.

With both `itemKey` and `itemValue`, a Value does not hold its Key, so it finds its Key through the Item with
the same Value. That comparison is by reference, on the raw objects: a page keeps its model in a `ref`, which
gives the object back as a proxy. A Value that no Item has then has no Key, and the trigger counts it as an
Unresolved Value.

### Groups

`itemGroup` takes flat rows and clusters them. **Groups appear in first-appearance order** —
a Group takes the position of its first member, and Options keep their relative order within
it — so already-clustered `items` pass through unchanged and grouping never reorders tidy
data. Options with no group form a Group with an empty label that renders without a header
and takes its place in the same ordering.

This is the one place `items` is *not* the source of truth for order: membership and identity
still come solely from `items`, but Visible Options is emitted in **visual** order so that
arrows, `Home`/`End` and Typeahead follow what the user sees.

Visible Options stays a flat array; `groups` is a derived view used only for rendering, so
keyboard navigation never learns about nesting. Because a Group is built *from* the matched
Options, a Group with nothing in it cannot exist — filtering removes empty Groups and their
headers automatically.

**Select takes both input shapes.** Flat rows use `itemGroup`; nested data passes
`itemChildren`, which switches `items` from Options to Groups. `itemGroup` always reads from
an element of `items` — the Option when flat, the Group object when nested — and every other
`item*` accessor keys off the **Option** type either way.

This was originally rejected on the grounds that deriving the Option type from the children
would need a second generic and would degrade `v-model`'s type. Measured rather than assumed:
key accessors (`item-value="gameId"`) infer correctly in every nested variant, and nesting is
verified at a call site in `pages/playground/select-types.vue`, including that `item-label="title"`
(a Group key) is rejected.

The one real limitation, which **predates nesting and applies to flat input too**: an accessor
that is itself a type parameter needs its function form typed explicitly.
`:item-value="(g: Game) => g.gameId"` infers, while `:item-value="g => g.gameId"` has no
contextual type at an inference site — the parameter reports TS7006, `VK` falls back to its
`undefined` default, and the prop reports TS2322 on top. The failure is loud, with
`noImplicitAny` on or off, which is why every accessor type parameter keeps the `= undefined`
default: a looser default could absorb the same arrow and drop to whole-Item mode in silence.

Only `itemChildren` and `itemValue` are type parameters. Every other accessor is typed over a
parameter that is already resolved by the time it is checked — `itemLabel`, `itemKey` and
`itemDisabled` over `OptionTypeOf<I, CK>`, `itemGroup` over `I` — so all of them take a
bare arrow, flat and nested alike. Prefer key accessors regardless.

Nested input is expanded inside `useSelect`, so filtering, grouping and keyboard navigation
keep seeing one flat array. Nested input and the equivalent pre-clustered flat input produce
identical output — there is a test asserting exactly that.

ARIA follows the structure Base UI uses: a `role="group"` wrapper whose `aria-labelledby`
points at an **`aria-hidden`** header, with options as *direct* children. The header is hidden
so the label is announced once, as the Group's name, rather than twice. Options are `div`s
rather than `li`s precisely so they can be direct children — `role="option"` overrides list
semantics anyway, so an `li` would only force a filler list element that exists to be ignored.

## Search and filtering

Two orthogonal props rather than one conflated `filter`:

- `searchable: boolean` — renders the search field (slot-overridable; default a text input)
- `filterFn?: (item, query) => boolean | number` — how an Option is matched; defaults to a
  substring of the Label or a keyword. A score ranks the Options, best first. The default does
  not rank, so a list keeps the order of `items` until a consumer asks for ranking
- `externalFilter: boolean` — the parent narrows `items` itself; render them untouched

`externalFilter` is the server-side search path, where the parent swaps `items` when its
request resolves. There is one filtering `computed`, not two code paths.

`externalFilter` exists as its own prop rather than as a `filterFn: false` sentinel because
the sentinel does not work. A `false | Function` prop union compiles to
`type: [Boolean, Function]`, and Vue's Boolean casting then defaults the *absent* prop to
`false` — so every call site that never passed a filter would silently have filtering
disabled. ADR-0003 records this as the casting rule in reverse.
`Select.spec.ts` guards it.

The Search Query resets when the popup closes. (The 15 existing `:reset-filter-on-hide="false"`
call sites were copy-paste, not a requirement.)

The `search` event fires for that reset too. Here the text is always a search, so the empty text means
"show everything" and a consumer with `externalFilter` must hear it: the next open would otherwise show
an empty field above the results of the old search. `Autocomplete` is different. Its text can be a
Label, so there `search` fires only for a change that the user made.

All keyboard navigation operates over **Visible Options**, never over `items`.

A non-empty Search Query puts the Active Option on the first enabled Visible Option each time
it changes. With a ranking `filterFn` that is the best match. Before this rule an Active Option
that still matched kept its place, so `Enter` selected the Option that was Selected before the
search, not the one the user searched for. An empty Search Query leaves the Active Option where
it is, because clearing the field is not a new search. `useActiveFollowsSearch` holds this rule for
`Listbox` too. `Autocomplete` moves its Active Option on each input too, with its own prefix rule
(`syncAutoHighlight`).

The Active Option stays on the first match until the user moves it, by a key or the pointer.
Under `externalFilter` the parent sends the matches after the Search Query changes, and an
Option that was first before the search can still be in them. Without this rule `Enter` would
then select that Option. A page that `loadMore` adds keeps the same first Option, so it does
not move the Active Option or scroll the list.

Known awkward state, accepted: in multiple mode, Selected Options can be filtered out of view —
the trigger says "3 selected" while none are visible.

## Select all

`selectAll` adds a Row before the Groups. It follows the select-all option of ui-sdk
(`packages/core/src/foundation/lists/listbox-select-all.ts`).

- **The Row is an Option in the listbox.** The control keeps DOM focus and points at the Active
  Option with `aria-activedescendant` (ADR-0001). A button outside the listbox could not be the
  Active Option, so the keyboard could not reach it. `useOptionList` takes it as `leading`: a
  Group of its own before the others, which the Search Query does not filter and which is not in
  `allOptions`. Its Key is a symbol, so it never equals the Key of an Option.
- **It covers the Options that the Search Query matches and that are enabled.** "Select all"
  after a search means "all of these". Selected Values outside the search stay, in both directions.
- **It is a checkbox over those Options.** `aria-checked` is `true`, `false` or `mixed`, and
  `aria-selected` is `true` only when all of them are selected. A minus shows the mixed state.
  Using it while checked unselects them; in every other state it selects the rest.
- **An automatic move skips it.** An open, a new Search Query (see "Search and filtering") and a
  lost Active Option go to `firstReachableIndex`, the first enabled Option after the Row. Otherwise
  `Enter` after a search would select every match, not the best one. `Home` and the arrows
  still reach it.
- **No Row when the Search Query matches nothing.** The listbox then shows its empty state, as
  it does without the Row. When every match is disabled the Row shows, disabled.
- **The `#option` slot does not draw it.** It has no Item, and a slot written for Items could
  read a field of `undefined`.
- Typeahead matches its Label, as it matches any Row that the user can see.

## Action Row

The `#action` slot adds a Row after the Groups, pinned at the bottom of the list, for an action
such as "Create new". The slot holds a `SelectAction`.

- **The slot adds the Row, and `SelectAction` gives it a handler.** The keyboard model is data:
  `useOptionList` flattens Options and one `trailing` Row, so a component that only renders could
  not join it. `Select` therefore adds the Row when `$slots.action` exists, and `SelectAction`
  registers `{ disabled, run }` when it mounts. A self-registering row would make order,
  filtering, the Virtual List and the pinned offset depend on mount order.
- **`$slots` is not reactive.** A computed over `slots.action` does not see a
  `<template v-if>` slot come or go. `Select` copies it into a ref in `onBeforeUpdate`: Vue
  updates the slots before that hook, and the ref renders in the same update.
- **`SelectAction` registers only inside `#action`.** `SelectContext` reaches every slot, the
  `#option` slot too, so a `SelectAction` there would take the handler of the Row. The popup
  wraps the `#action` content in `SelectActionScope`, which provides the handle, and
  `SelectAction` injects only that. Elsewhere it finds nothing, does nothing and warns in
  development. A second `SelectAction` in the slot also warns, because only the last one
  handles the Row. The popup warns when `#action` has no `SelectAction`.
- **The Row has no Label.** The consumer draws the content, so Typeahead cannot match it.
- **The Row has no tick column and no `aria-selected`.** The Row is never Selected, so it has
  `indicator="none"`. An empty column moved the content to the right of the Option labels. A consumer
  icon in a box of `w-4` takes its place.

- **The Row is an Option in the listbox, for the same reason as the select-all Row.** A button
  in a footer below the listbox cannot be the Active Option, so the keyboard cannot reach it:
  the control keeps DOM focus, and `Tab` closes the popup. For that reason `Select` has no footer
  slot. A footer that takes DOM focus would make the popup a dialog, with a different
  `aria-haspopup` and a different keymap. `useOptionList` takes the
  Row as `trailing`. It is the last Visible Option, so the arrows reach it, but it is not in
  `groups`, because `ListboxView` draws it outside the scrolling Groups.
- **`End` stops before it.** `End` goes to `lastReachableIndex`, the last Option. If `End` went to
  the Row, which never scrolls, the list would not scroll to its end, and `End` would not load
  the next page. `ArrowDown` goes on to the Row. With no Option, `End` goes to the Row.
- **It is pinned.** `ListboxView` draws it as the last child of the `role="listbox"` element with
  `position: sticky`, so it stays in the listbox and in view. `scrollToIndex` does nothing for it.
  The Row hides the Options behind it, so `scrollToRow` gets its height as `stickyBottom` and
  keeps the Active Option above it.
- **Automatic moves skip it.** `firstReachableIndex` and `lastReachableIndex` skip both Rows. An
  open from either end, a new Search Query and a lost Active Option therefore land on an Option.
- **The end of the list is before it.** `useListEnd` uses `lastReachableIndex`, so the last
  Option loads the next page. Otherwise only the Row would load it.
- **It shows when the Search Query matches nothing.** The select-all Row does not, because it
  acts on the matches. The action Row acts on the Search Query, which the `#action` slot reads. The
  listbox state therefore comes from `groups`, not from the Visible Options.
- **It closes the popup and changes no Value.** An action usually opens something else, such as
  a dialog. `run` is called before the close, so a handler that reads the Search Query still has
  it: the close resets it.

## Typeahead vs Search

Mutually exclusive, keyed off `searchable`. Both configurations will exist in this app
simultaneously, since the house pattern is `:searchable="xs.length > 6"`.

| | `searchable: false` | `searchable: true` |
| --- | --- | --- |
| trigger role | `combobox` (select-only combobox) | `combobox` |
| what owns `aria-activedescendant` | the trigger | the search input |
| printable char, closed | open + Typeahead | open + **seed the query with that character**, which puts the Active Option on the first match |
| printable char, open | Typeahead | goes to the search input |

The trigger is a `combobox` in both. A button takes its name from its `<Label>`, and then its
content, which is the value, is not in the accessibility tree: a screen reader says "Country,
button" and not "Country, Japan". A combobox has a name and a value. `aria-required` is also not
valid on a button. Base UI and ui-sdk keep the role for the same reason.

So an open searchable Select has two comboboxes for one listbox. Only the one with the focus names
the Active Option, because a screen reader reads `aria-activedescendant` only there.

The seeded character is not optional. DOM focus is on the trigger when closed, so opening the
popup and moving focus to the input swallows the keystroke that opened it.

## Keymap

Movement is over Visible Options, skipping disabled entries.

**Closed**

| key | behaviour |
| --- | --- |
| `ArrowDown` | open; Active = Selected, else first |
| `ArrowUp` | open; Active = Selected, else last |
| `Alt`+`ArrowDown` | open, Active unset |
| `Enter` / `Space` | open |
| printable char | see above |
| `Home` `End` `PageUp` `PageDown` | ignored |

**Open**

| key | single | multiple |
| --- | --- | --- |
| `ArrowDown` / `ArrowUp` | ±1, clamp at ends | same |
| `Home` / `End` | first / last enabled | same |
| `PageDown` / `PageUp` | ±10, clamped | same |
| `Enter` | select Active, close | toggle Active, stay open |
| `Space` | select + close — **only when `!searchable`** | toggle — **only when `!searchable`** |
| `Escape` | close, selection unchanged | same |
| `Tab` | close **without** selecting | same |
| `Alt`+`ArrowUp` | select Active, close | close |

Deliberate choices, so they don't get "fixed":

- **`Space` is conditional.** When `searchable`, Space types a space — otherwise searching
  "call of duty" selects something mid-word. The keymap is intentionally non-uniform. When
  not `searchable`, Space inside a Typeahead buffer is part of the typed text and does not select.
  See `base/menu/DESIGN.md`, "Space inside a Typeahead".
- **The keymap ignores keys during an IME composition.** In the search field, Enter confirms
  an IME candidate, the arrows walk the candidates and Escape cancels the composition. None of
  them selects, moves or closes. `isComposing` also counts Safari's key code 229.
- **The search waits for the end of a composition, and not on Android.** `v-model` waits by itself.
  `searchesInComposition` has the reason for Android.
- **A closed Select has no Search Query.** The browser ends a composition when the search field leaves the
  document, which is after the close, and `v-model` then sends its text. `useSelect` drops a text that
  arrives while the popup is closed, or it would filter the next open. This holds for a field in the
  `#search` slot too.
- **Clamp, not wrap.** APG doesn't require wrapping and it's disorienting in long lists. Add
  a `loop` prop only if asked. This is a listbox rule rather than a repo rule: `base/menu`
  wraps, because the APG menu pattern does
  ([ADR-0009](../../../../docs/adr/0009-menus-are-menus-not-listboxes.md)), and `Calendar`
  pages across month boundaries for its own reason
  ([ADR-0005](../../../../docs/adr/0005-calendar-uses-roving-tabindex.md)).
- **`Alt`+`ArrowUp` commits in a single Select**, as the APG select-only combobox does. It does not
  run the action Row, which is not a Value. With `multiple` there is no one Value to set.
- **`Tab` does not commit.** "Focus moved" and "value changed" must never be the same gesture,
  even though Chrome-autofill muscle memory expects otherwise in a searchable combobox.
- **`Shift`+`Home` and `Shift`+`End` stay with the text of the search field.** They select it, as in any field.
- **`Tab` in the search field leaves from the trigger**, or from the control that opened the popup. The
  surface handles it. Another control in the popup, such as a button in the `#search` slot, gets the focus
  first. See the [Popover design](../popover/DESIGN.md#tab-leaves-from-the-element-that-had-the-focus).
- **A held `Enter` or `Space` is one press.** The keymap cancels each repeat. Before this rule, the
  `Enter` that opened the popup also chose the first Option, and with `multiple` each repeat toggled the
  Active Option. In the search field, a held Space therefore types one space.
- **`PageUp`/`PageDown` is a flat 10**, not a measured viewport page — deterministic and
  testable, and independent of CSS.
- **Repeating a character walks same-letter Options.** A buffer of one character repeated is
  read as that character, so pressing `c` three times steps Charlie → Chess → Chrome instead
  of searching for `ccc` and sticking. APG requires it. It arrived with the move onto
  `useListNavigation`; before that, Select searched the buffer as typed.
- **A multi-character buffer still searches from the Option *after* the Active one**, so `c`
  then `h` steps past a Charlie already under the cursor onto Chess. That is APG's own
  behaviour, not an accident — see `base/menu/DESIGN.md`, "Typeahead follows APG's order",
  for the full three-step order and what Radix does differently.

The movement arithmetic lives in
[`useListNavigation`](../../../composables/list/useListNavigation.ts), shared with `base/menu`
([ADR-0009](../../../../docs/adr/0009-menus-are-menus-not-listboxes.md)). Only the algorithm
is shared: the cursor stays in `useOptionList` as the Active Option, because this widget moves a
virtual cursor (ADR-0001) where a Menu moves real focus. `Home` and `End` stay outside the
shared keymap — they pass the `-1` from an all-disabled list on to `navigate`, which is what
clears the Active Option, where the shared edge moves ignore an edge they cannot reach.

`SelectKeymap.spec.ts` covers this table. It was written against the pre-migration
implementation, so the swap had to reproduce the keymap rather than define it.

Edge states: zero Visible Options, or all Visible Options disabled ⇒ no Active Option, `Enter`
is a no-op, `#empty` slot renders, and arrow keys must not loop looking for an enabled option.

## Selected is not Active

One signal per concept: **a tick means Selected, a tint means Active.** `.list-select-item`
paints `aria-selected`, `data-selected` and `:hover` the same colour, so selected, active and
hovered were indistinguishable — in a single Select you could not tell what you had chosen
once you arrowed away from it, and in multiple mode the whole point is seeing several at once.

Select therefore owns `.select-option` rather than sharing `.list-select-item`. An option has
a three-state model (active / selected / disabled) the generic list item does not, and keeping
them separate leaves the four other `.list-select-item` call sites untouched.

The tick slot is **always rendered**, empty when unselected, so a first selection never shifts
the labels sideways. The icon is `aria-hidden`: `aria-selected` on the option already carries
the meaning. It is deliberately a tick and not a checkbox — drawing something that looks like a
control the user cannot focus or tab to invites them to try — and it must never be a real
`input`, which would be the same invalid interactive nesting as a `<button>` inside a `<button>`.

Known gap, accepted: the tint has a contrast of 1.1:1 with the popup, and WCAG 1.4.11 asks 3:1. A keyboard user
with low vision can miss which Option is Active. A thin outline on the Active Option was tried and removed on
purpose, because the tint alone looks quieter.

In forced colors, such as a Windows contrast theme, the browser replaces every background color. That
removes the tint, so there the Active Option has an outline. It also removes an Icon, which is a mask
over a background color, and `main.css` keeps its color. The three lists share these rules.

## Trigger structure

`clearable` forces this. `Button.vue` renders a real `<button>`, so a clear button inside the
trigger would be `<button><button/></button>` — invalid, reparented by the browser, and
unreachable for screen readers.

```
<div class="select-control">     ← wrapper: layout, border, focus ring
  <button data-slot="select-trigger">   ← `role=combobox`
  <button data-slot="clear">           ← sibling, not child
  <Icon chevron />
  <span role="status">                 ← in the document before the popup opens
</div>
```

Follow `form/InputWrapper.vue`, which already implements this exact pattern (absolutely
positioned sibling button, `ph:x-circle`, `text-field-icon group-focus-within:text-primary!`).

The clear button carries `tabindex="-1"`: it renders only when there is something to clear,
but a form like `SearchForm.vue` has nine Selects, and one Tab stop per filled field adds up.
`tabindex="-1"` removes the stop while **keeping the button in the accessibility tree**, so a
screen reader still reaches it by virtual cursor. Two mitigations make the keyboard path
discoverable: `aria-keyshortcuts="Delete"` on the trigger whenever there is something to
clear, and a `title` naming the shortcut on the button itself.

Known gap, accepted: a **sighted keyboard-only user who does not use a screen reader** sees the
✕, cannot Tab to it, and has nothing on screen telling them `Delete` exists. That is the cost
of removing the stop, and "they can use the mouse" is not an answer for someone who is
keyboard-only by necessity.

Clearing **returns focus to the trigger**, or to the search field while a searchable popup is open. The button unmounts the instant there is nothing
left to clear, so without this focus lands on `<body>` and a keyboard user loses their place
in the form — a Focus Order failure, not a missing nicety. It also earns the announcement for
free: focus landing on the trigger makes the new state read out.

`Delete`/`Backspace` clears **while the popup is closed** — and since the button left the Tab
order, this is the *only* keyboard path to clearing, not a convenience shortcut. An earlier draft rejected this on
the grounds that Backspace must edit the query when `searchable` — true only while the popup
is *open*. Closed, focus is on the trigger and there is no query, so the shortcut is
unambiguous in every configuration.

## Loading

One `loading` prop, meaning "the options list is not yet authoritative". It covers both
fetching options and an in-flight server-side search, rendered differently:

| state | render |
| --- | --- |
| `loading`, `items` empty | spinner in the popup body (`InnerLoading.tsx`) |
| `loading`, `items` non-empty | keep the list live and navigable, subtle indicator |
| `loading`, popup closed | indicator in the trigger |

`loading` does **not** disable the trigger — a disabled control just looks broken.

### Blocked

`loading` with **no** Items at all blocks opening: the popup would be an empty box showing a
spinner the trigger already shows. The guard lives in `useSelect.open()` **and** on Dropdown's
`disabled` prop, because Dropdown owns click-to-open — guarding only `open()` blocks the
keyboard while letting a mouse click through.

Blocked is announced as **`aria-disabled`, never the native `disabled` attribute**: the control
must stay focusable so a keyboard user can land on it and hear it is not ready. It is paired
with **`aria-busy`**, which tracks `loading` alone. The two conditions differ on purpose —
*is it updating* versus *can I operate it* — and will look like something to "simplify".

Blocked is deliberately **not** styled like `disabled` (no dimming). A Select that greyed out
for 300ms on every page load and came back is the flicker the loading design set out to avoid.

The second row is what stops server-side search flickering to a spinner on every keystroke.

## Unresolved Values

A Value whose Item is absent from `items`. Happens on first paint at every call site that
pairs `v-model` with `:loading` (e.g. `SearchForm.vue:167`).

| state | trigger renders |
| --- | --- |
| Value set, no matching Item, `loading` | skeleton / dimmed — *resolving* |
| Value set, no matching Item, not `loading` | `#value` slot if given, else placeholder |
| no Value | placeholder |

Rendering the placeholder while loading is a lie plus a flicker, which is the current
behaviour. Row two is a genuinely dangling Value — the parent's state disagrees with its
`items` — so the `#value` slot lets the parent render `modelValue` raw if it knows better.

With `maxLabels`, the `+N` count adds the Unresolved Values to the Labels past the limit. It is
a sibling of the truncated Labels and does not shrink, so a long first Label cannot hide how
many Values the form submits. The count uses no words, so it needs no translation.

## Status and default texts

`Listbox` and `Autocomplete` share both. See the Listbox design:
[the status region](../listbox/DESIGN.md#the-status-region) and
[the default texts](../listbox/DESIGN.md#the-default-texts-follow-the-app).

## Ids, labelling, validation

- One optional `id` prop, defaulting to `useId()` (SSR-safe). Option ids derive as
  `` `${id}-opt-${index}` ``, from the Option's position and not from its Key.
- `labelId` / `inputId` are dropped (17 call sites). The house pattern is `<Label :for="id">`
  plus `:id` on the control; Select should look like every other control in the app.
- **The popup copies the name of the trigger.** `aria-labelledby` with the id of the trigger looks
  right and is not: a browser reads the *content* of the element, so the list was named "Japan".
  `controlNameAttrs` in `utils/accessibleName.ts` reads the `aria-labelledby`, the `aria-label` or the
  `<Label>` of the trigger when the popup opens. Only a trigger with no name still names the list by its
  id (`popupNameAttrs`), because a list with a wrong name is easier to find than one with none.
- **No vee-validate coupling.** A plain `invalid?: boolean` sets `aria-invalid` and error
  styling; the parent passes `formContext.errors.x`. `required` is presentational
  (`aria-required` + the existing `Label` asterisk). A base component that imports a form
  library can't be used outside a form.
- `$attrs` is **split**: `class`/`style` → wrapper; `id`, `aria-*`, `data-*`, listeners →
  trigger. Vue won't do this; it's a small `computed` over `useAttrs()`. Getting it wrong
  fails silently — `aria-labelledby` on a div announces nothing — so it needs a dedicated test.
  `pt` / `PtSlot` stays for styling on top.

## Click handling

Select renders a bare `Popover`, which merges nothing onto its reference
([ADR-0013](../../../../docs/adr/0013-popover-mechanism-is-separate-from-dropdown.md)). The one
click handler is therefore Select's own: `SelectControl` emits `click`, and `Select.vue` calls
the `toggleShow` that `Popover` passes to its default slot.

Keep it to that one handler. Two toggles on one element only misbehave under a real mouse: a
genuine user gesture leaves the JS stack empty between listener invocations, so the browser
runs a microtask checkpoint, Vue flushes, and the second handler reads the already-open state
and flips it back — the popover vanishes the instant it appears. Scripted `.click()` /
`dispatchEvent` never reproduces it, because the calling script is still on the stack and no
checkpoint runs. Verify click behaviour with real input, not `el.click()`.

The click also focuses the trigger. Safari, and Firefox on macOS, do not focus a button on a click, and the keys
would then go nowhere.

A mouse open does not go through `useSelect.open()`. `useListboxOpen` sees `isOpen` rise
without it and positions the Active Option the way `ArrowDown` does. That is also why the
blocked state reaches `Popover` as `disabled`: a guard in `open()` alone would block the
keyboard and let a click through.

## `focus` and `blur` belong to the control

An open of a searchable Select moves the focus from the trigger into the popup. A native `blur` on the
trigger fires for that, and a form that validates on `blur` would show an error before the user can
choose. So both are events of the component, and `useControlFocus` reports them for the control and its
popup together.

- **It listens on the document.** The popup is teleported and mounts later, so no element holds both.
- **It reports a `blur` at once when another element takes the focus.** The `blur` of one control then
  comes before the `focus` of the next one, as with native events.
- **It waits for a timer when no element takes the focus.** The focus often comes back at once: the
  clear button unmounts under the pointer, and a Popover gives the focus back in a timer when it closes.
- **A switch to another window reports nothing**, because the document keeps its focused element.
- **The events have no payload.** The native event can come from the search field, so its target would
  say nothing about the control.

## Why the search field carries `size="1"`

**`.inputtext` is `width: 100%`, so inside a shrink-to-fit container it silently falls back
to its `size="20"` intrinsic width and sizes the container instead.** A percentage width is
ignored when sizing a shrink-to-fit box, so the browser uses the input's intrinsic width —
twenty average character widths of the current font. `size="1"` is the cheap defence wherever
`w-full` is supposed to be in charge.

Shrink-to-fit means `inline-flex`, `inline-block`, a float, a `w-fit` flex/grid item, or an
absolutely positioned popup — which is what this popup is: its width is the `max-content` of
its children.

Concretely: in Poppins at 14px the field's intrinsic width is ~280px, which beats the list's
`--trigger-width` and makes the popup visibly wider than the control that opened
it. `size="1"` drops that contribution to ~65px so the list is the only thing sizing the
popup; `w-full` still stretches the field to fill it. Do not remove it.

## Scrolling the Active Option

The list scrolls for **keyboard navigation only** (`navigate()`), never when pointer hover
sets the Active Option (`setActiveIndex()`). Hover-driven scrolling makes the "nearest" scroll
shift the list a few pixels to reveal a partly-visible row; the next `mousemove` then lands on
a different option and the highlight runs ahead of the cursor.

## Relationship to the Popover

Select builds on [`usePopover`](../popover/README.md) directly, not on `Dropdown`, for teleport,
floating-ui positioning, click-outside, `Escape` and focus restore. It does not use `Dropdown`
because `Dropdown`'s `ArrowDown` implements a competing roving-tabindex model (see ADR-0001),
and because Select supplies its own `aria-haspopup`, `aria-expanded` and `data-slot` anyway.
See [ADR-0013](../../../../docs/adr/0013-popover-mechanism-is-separate-from-dropdown.md).

A bare `Popover` merges nothing, so Select wires the one gesture it wants itself: a single
`@click` on `SelectControl`, taking `toggleShow` from the default slot. `SelectControl`
forwards every non-style attribute to its own button, so the handler lands there. One handler
rather than two chained ones, so the double-toggle hazard `Dropdown` documents cannot arise
here.

Sizing is Select's own business — the control is styled directly, and `--trigger-width` is
measured from the control and passed to `PopoverSurface` through `styleVars`.
`SelectControl`'s attribute split is still guarded by a spec: `class` and `style` describe the
control's box and stay on the wrapper, while everything else — `id`, `aria-*`, `data-*` and the
listeners — reaches the trigger button.

The Popover's deferred focus-restore on close bails out if the Popover reopened before the
timer fired. Without that guard, close-then-immediately-reopen restored focus to the trigger
*after* Select had deliberately focused its search field. That guard lives in `usePopover`, so
every Popover host has it; `ContextMenu` gained it by moving onto the same mechanism.

## Out of scope

- **Freeform / create-new-option entry** — explicitly not a goal. Tags are a *display*
  treatment for multiple mode, not arbitrary value entry.
