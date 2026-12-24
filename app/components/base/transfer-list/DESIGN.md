# TransferList — design

Why this component is built the way it is. For how to *use* it — props, slots, keyboard —
see [README.md](./README.md). Why the model is the Chosen Keys in the order they show, and not two
arrays, is in [ADR-0024](../../../../docs/adr/0024-transfer-list-model-is-the-chosen-keys.md).

## Rows are a listbox; the checkbox is a view

Each list is a `role="listbox"` with `aria-multiselectable`, and each row is an option whose
`aria-selected` says whether it is checked. The checkbox in the row is `aria-hidden` and takes
no focus: it only shows `aria-selected`, as the checkbox of a `Tree` does (ADR-0018).
`indicator="tick"` replaces it with the check mark of `Select`, another picture of the same
state.

A native checkbox in each row costs one `Tab` stop for each row. The Transfer buttons come after
the last row, so with 200 Items a keyboard user presses `Tab` about 200 times to reach them. A
listbox is one stop. It also makes the Virtual List possible: `ListboxView.vue` keeps the Active
Option rendered.

A screen reader announces a Checked Item as "selected". That is the word a multi-select listbox
has, and its support is better than `aria-checked` on an option. The glossary keeps the term
Checked Item, because a Selected Option is what a model holds.

The checked state comes from `useCheckbox`, one instance for each list, over the Visible
Items of that list. The Locked Item rule comes from it too; `useInlineListbox` keeps the anchor of a Shift
range, so a range from the keyboard and from the pointer starts at the same row. The list itself
is `ListboxView.vue` over `useOptionList`, the same pair that `Select` uses.

The focus, the keys and the ranges come from `useInlineListbox` in `base/listbox/`, which `Listbox`
shares. `useListboxReorder` and the handle and menu beside it are shared too. The pane keeps what only it
does: a Transfer, the buttons of a row, and the write of a new order into the model.

## The focus stays on the list

The list has the focus, and `aria-activedescendant` names the Active Option (ADR-0001), as in
`Select`. With `searchable`, the search field is a `combobox` with `aria-expanded="true"`: it
controls the list through `aria-controls` and names the same Active Option. A user can type and
arrow without leaving the field. `aria-controls` from a `combobox` is the ARIA way for a field to
point into a listbox. `aria-owns` from a `searchbox` also works in some libraries, but its support
in screen readers is uneven.

The field keeps the keys that a text field needs: `Space`, `Home`/`End`, `Shift` with an arrow and
`Ctrl`+`A`. So it gives the list only the arrows and the page keys, and `Enter` toggles there.
`Escape` clears the search. A combobox that is always expanded has nothing to close.

A press on a row does not move the focus (see `ListboxOption`). The list then takes the focus
itself, unless the pane has it already, so the keyboard continues from the row. A script gives
that focus, and a browser shows the ring for a focus from a script. So the pane gives
`focusVisible: false`: the ring shows for the keyboard, and not for a click.

## Where the Active Option goes

- A list has no Active Option until it gets the focus. The focus puts it on the first row.
  APG also allows the first checked row, but a list can have many checks, far down.
- A press puts it on the pressed row at once, and a click does too. A press that gives the focus
  does not put it on the first row: that would scroll the list, and the click would land on
  another row. A press on a Locked Item does not move it, as hover does not. If that press gives
  the focus, the focus puts it on the first row.
- Only the focus or a press gives a list an Active Option. Without the focus, hover does not move
  it, and a `:hover` style shows the row instead. A search does not make one either.
- It stays when the focus leaves, so a return continues from the same row. A style hides it, and
  the chevron of its row, while the pane has no focus.
- A new search puts it on the first match, and it follows the first match until the user moves
  it, as in `Select`.
- When a Transfer or the List Filter takes its row away, the row now at its position takes it.
  A keyboard user can then check the next row and Transfer again. If it were cleared, the user
  would start again at the top.

## A Locked Item is reachable

A Locked Item is a disabled Option. A `Select` takes such an Option out of navigation, but a Locked Item
is real content, such as a column that must always show, so the keyboard reaches it. The pane sets
`skipDisabled: false` for that, as `Listbox` does, and `useCheckbox` never checks the Item. APG lets a
listbox keep a disabled option focusable.

## A Shift range only checks

`Shift` + `Space` and `Shift` + click check every row from the anchor to the row, and uncheck
none. The anchor is the row the user last toggled, or reached with `Shift` and an arrow. Select
all and `Ctrl`+`A` clear it, because they toggle no single row. A Locked Item never becomes the
anchor, since nothing toggles it.

## Select all and a Transfer read the search differently

The search and the List Filter follow the same rules. Select all acts on the Items that the
search shows: a user who types "date" and checks Select all means the date columns. A Transfer moves every Checked Item, hidden ones included: a user
who searches for one Item, checks it, then searches for the next one is building one set. If a
Transfer moved only the visible checks, the first check would stay behind with no sign.

The header count shows the hidden checks (`3 / 11`), so the user can see what a Transfer will
move.

## The buttons use aria-disabled

A Transfer empties the list of Checked Items it moved, so the button that the user pressed has
nothing left to move. A `disabled` button loses focus, and the browser sends the focus to
`<body>`. A keyboard user must then find the component again. The buttons use
`aria-disabled="true"` instead, and `Button` ignores a click while it is set. `main.css`
dims a button with `aria-disabled="true"` as it dims a disabled one.

## The row button is a pointer shortcut

The button at the end of a row Transfers one Item with one click. It moves only that Item and
ignores the checks, because a row click that also moved the other Checked Items would surprise
a user who did not see them (the search can hide them).

It has `tabindex="-1"` and `aria-hidden="true"`. An option has no interactive children, so a
screen reader would find a button there with no role and no name. A keyboard user already has
the same action: `Space` on the row, then the Transfer button. Its `title` gives the pointer a
tooltip.

It shows only on hover or on the Active Option, so a long list does not show a column of
chevrons. A device with no hover cannot reveal it, so there it always shows. The rule is in
the `<style>` block of `TransferListPane.vue`, under `@media (hover: hover)`.

## Click mode keeps the listbox

In click mode a row is an action, not a choice, so a list of buttons was the other candidate.
A listbox keeps typeahead, the Active Option and one `Tab` stop for each list. A list of
buttons gives one `Tab` stop for each row, the same cost that ruled out a native checkbox in each
row. Each list therefore stays a listbox, with no `aria-multiselectable` and no `aria-selected`
(`indicator="none"` on `ListboxView.vue`). A hidden hint, linked by `aria-describedby`, tells a
screen reader user that `Enter` Transfers the row.

Click mode has no checks, so it does not write `v-model:checked`. The Keys that a consumer
passes stay as they are, and show again when the mode changes back. `Ctrl` + `A` does nothing:
one key that Transfers every Item is too easy to press by accident. The button in the header
Transfers only the Visible Items, as Select all checks only them.

`chosenCheckable` adds checks to the Chosen List in click mode, for a bulk edit of the Chosen
Items. It is opt-in, and it gives the row two actions: the checkbox checks, and the rest of the
row Transfers. The checkbox stays a picture with no focus and no pointer events, and the row
reads the target of the click. The list therefore keeps one `Tab` stop. On the keyboard, `Space`
checks and `Enter` Transfers. The row always shows a checkbox, because a check mark shows
nothing to click on an unchecked row. No button between the lists Transfers the checks: they
are for the consumer's actions, and a click already Transfers.

The hover shows which of the two actions a click does. In other rows a click anywhere checks the
row, so a hover on the row gives the checkbox its border. Here only the pointer on the check area
gives it the border, because a click on the rest of the row Transfers. The row keeps its tint and
its chevron on the check area: removing them across a narrow strip makes the row flicker. The
check area is as high as the row and covers its padding and the gap before the Label, so it is
about 28px wide and not only the 16px checkbox (WCAG 2.5.8). The keyboard never shows the border:
the tint of the Active Option shows the position, and `Space` and `Enter` give both actions.

## The `#filter` slot passes `setQuery`

The slot replaces the markup of the search field, not the search. A consumer that adds a
group select often wants a text search beside it, and the built-in matching on the Label and
`itemKeywords` is the same one that Select uses. So the slot gets `query` and `setQuery`, and
the List Filter applies on top of the search. Narrowing `items` instead would break the model:
an Item filtered out of `items` leaves the Chosen List too, and its Key becomes an Unresolved
Value.

## Each list has its own item slot

The two lists often show an Item differently: a short row to pick from, and a richer row for
what is chosen. `#available-item` and `#chosen-item` give each list its own template, and each
falls back to `#item`, so one template for both lists still works.

Compound components were the other option: the consumer writes out the two panes, and the
panes share the model, the checks and the live region through a context. That gives more
control of the layout, but each consumer then writes out both panes and the buttons to get a
TransferList at all. Named slots give a template for each list at no such cost.

`TransferList` passes one `#item` slot to each pane, always, and picks the slot of the list
inside it. A slot under `v-if` would make the slots dynamic, and Vue would then render both
lists again on each render of the parent. A slot that renders nothing lets the next one, and
then the pane's own content, show.

## The checks are an optional model

A consumer can need the Checked Items. For example, a row slot shows a setting, and a change on
a checked row applies to every Checked Item. So `v-model:checked` exposes the checks of both
lists. It is optional: without it, `defineModel` keeps a local value, and the component keeps the
checks itself.

The model is one object with a list of Keys for each list, not two models. A Transfer changes
the checks of one list, and a consumer reads both from one place. Each write assigns a new
object, so the consumer gets an `update:checked` for each change and never a mutation.

## The live region is emptied before each message

Two Transfers of the same size give the same text. A screen reader may not read a live region
again when its text does not change. So `announce` empties the region and writes the new text
on the next tick.

## Each list says its own matches

Each pane mounts the `ListStatus` that `Listbox` uses, and it announces only while the focus is in its pane.
It is apart from the live region above, which the two lists share. A Transfer during a search changes the
number of matches, and one region would then replace "1 item moved to Chosen" with "2 results" before a
screen reader reads it. See
[the status region](../listbox/DESIGN.md#the-status-region).

## A Virtual List is the one of `ListboxView`

`virtual` goes to `ListboxView.vue` through `provideListbox`, so both lists use the engine that
`Select` uses: fixed row heights, the Active Option kept rendered, and the same overscan. Checks,
Select all, a Shift range and a Transfer work on the Items, not on the rows, so they need no
change.

The row height is the consumer's to give. A description or an item slot makes a row higher
than 32px, and only the consumer knows its own content. A default that guessed from
`itemDescription` would still be wrong for a slot. A warning in development covers the usual
mistake.

A list needs a fixed height, or a Virtual List renders every row. The list is `h-64` with
`flex-auto`: the height is 256px, and the list grows when the TransferList has a height. With
`flex-1`, the list took the height of its content and did not scroll.

The `title` of a row button is made when the row first renders, and kept until the other list
or the locale changes. A list of 10,000 Items then does not format 10,000 labels on each
Transfer.

## Reordering

`reorderable` gives each row of the Chosen List a handle at its end. Why it is built in and not
a slot is in ADR-0025.

- **The handle, not the row, starts a drag.** The start of the row is the check area, and a
  click on the rest of the row checks it or Transfers it. `DragList` reads the handle through
  its `handle` prop.
- **A click on the handle opens the Reorder menu.** It is the way to Reorder with one pointer and
  no drag (WCAG 2.5.7). One menu serves all rows of a pane, so a Virtual List does not make a
  Popover for each row.
- **The handle is `aria-hidden`.** An Option has no interactive children, as for the row
  button. A keyboard user moves the Active Option with `Alt` and an arrow, and a hint names the
  keys through `aria-describedby`.
- **The hit area is the full height of the row.** It also covers the end padding of the row,
  so the handle is about 24px wide and as high as the row (WCAG 2.5.8).
- **A Locked Item has a handle.** Its row takes no pointer events, so the handle turns them on
  again. The row is dimmed, and the handle is dimmed with it.
- **No Reorder while a search or a List Filter hides an Item.** The handles show as disabled.
  `useListboxReorder` checks that the search shows every Item, so a search that matches every
  Item does not stop a Reorder. The pane adds the List Filter, which only it knows.
- **The move is announced.** The live region says the Label and the new position, for example
  "Chloe moved to position 3 of 8". It waits for the new order in the model, so a parent that
  refuses the order causes no announcement.
- **A Key with no Item keeps its place in the model.** The list writes only the Keys that it
  shows, in the slots that they had.

## Out of scope

- **A drag of the Checked Items as a group.** `DragList` drags one item.
- **A Transfer by double-click.** A double-click also toggles the check two times. The row
  button gives the one-click Transfer instead.
- **Groups.** `ListboxView.vue` draws them for `Select`. A TransferList has no use for them yet.
