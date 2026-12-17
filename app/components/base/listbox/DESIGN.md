# Listbox — design

`Listbox.vue` and `ListboxOption.vue` are the listbox that `Select` and `Autocomplete` show in
their Popover. An application does not compose with them; only a host does. For how a host
uses them — the props, the slots, `provideListbox` — see [README.md](./README.md).

They exist because the two hosts drew the same thing twice: the Group loop, the option row, the
flat index, the empty state and the first-load state.
[ADR-0012](../../../../docs/adr/0012-autocomplete-is-separate-from-select.md) keeps the two
hosts separate in policy. This folder shares the view, which holds no policy.

## What it draws arrives as props, and the live state arrives as context

The two halves are separate on purpose.

- **Props on `Listbox`:** `state`, `groups`, `query`, the ids and the texts. These decide what
  is on screen.
- **`ListboxContext` for `ListboxOption`:** `activeKey`, `isSelected`, `setActiveIndex`,
  `onOptionPress` and `onOptionSelect`. These decide how a row that is already on screen looks
  and what a press or a click on it does.
- **`ListboxContext` for `Listbox`:** `virtual` and `setScrollToIndex`. `virtual` is a mode and
  not content, so no host freezes it, and the context saves a prop through each host's popup.

`AutocompletePopup` is the reason. It freezes what it draws from the moment the popup starts to
close, because Abandon writes both models during the leave transition, and a live list would
change from "No results" to every Option while it fades. A `Listbox` that read `groups` from
the list itself could not be frozen from outside. A `Listbox` that takes `groups` as a prop
draws whatever snapshot its host passes.

The rows keep reading live state. Nothing is navigable while the popup closes, so a live
highlight on a frozen list is not visible.

## The three states are ordered by the host

`state` is `loading`, `options` or `empty`. `Listbox` does not compute it. The two hosts mean
different things by a first load: `Select` refuses to open at all while it loads with nothing
to show, and `Autocomplete` opens and shows the spinner, because the keystroke that starts the
request is the one that opens the popup.

While `state` is `loading`, no element carries the listbox `id`. A host must then remove
`aria-controls` from its control. Each host takes both answers from one condition:
`isBlocked` in `useSelect`, and `isLoadingFirstPage` in `useAutocomplete`.

## The flat index is computed here

Options render per Group and navigate as one flat list of Visible Options. `layoutRows` in
`useVirtualRows.ts` computes each Group's offset one time for each list, and each row receives
its index within Visible Options. Pointer hover passes that index to `setActiveIndex`, and a
press passes it to `onOptionPress`.

## `Listbox` scrolls, and the model does not

Nothing in the list has DOM focus
([ADR-0001](../../../../docs/adr/0001-select-uses-aria-activedescendant.md)), so the browser
does not show the Active Option by itself. `Listbox` gives `useOptionList` a `scrollToIndex`
function through `setScrollToIndex`. `navigate` calls it for a key, and `positionOnOpen` calls
it for an open. The model does not read the document.

The reason is the Virtual List: the Active Option can be a Row that is not in the document
(`End`, `PageDown`, Typeahead, the Selected Option when the popup opens), and only `Listbox`
knows where that Row is. One owner for both modes is simpler than a model that knows two.

Only keyboard navigation scrolls. Pointer hover calls `setActiveIndex`, which does not; the
comment on `scrollActiveIntoView` in `useOptionList.ts` has the reason.

Both modes scroll by one function, `scrollToRow` in `composables/useVirtualListScroll.ts`. A
key scrolls the smallest distance that shows the Option; an open puts the Selected Option in
the middle of the view (see below). A Virtual List computes where the Option is.
A list that renders every Row measures it with `rowTopIn`. Neither uses `scrollIntoView`,
because it also scrolls the page and every other scrolling ancestor of the popup.

`rowTopIn` reads `offsetTop`, not a client rect. The popup scales while it opens, which is when
the Selected Option scrolls into view, and a transform changes the rect but not `offsetTop`. So
the list is `position: relative` in `select.css`: it must be the `offsetParent` of its Options.

The label of a Group is `position: sticky`, so an Option can be in view and under the label.
`scrollToRow` takes the height of the label and keeps the Option below it, in both modes.

An open puts the Selected Option in the middle of the view, below the label of its Group
(`align: 'center'`, from `positionOnOpen` in `composables/useListboxOpen.ts`). The smallest
scroll would put it at the lower edge, with no Options after it to show where it is in the
list. The keyboard keeps the smallest scroll: an Active Option in the middle of the view would
move the list on each key. An open with no Selected Option goes to the first or the last
Option and uses the smallest scroll. For a Selected Option near an end of the list, the
browser clamps `scrollTop`, so that Option stays near the edge of the view.

## The Virtual List

`virtual` on a host makes its listbox a Virtual List: only the Rendered Rows are in the
document. `useVirtualRows.ts` is the engine. The target is a list of about 10,000 Options
whose Items are all in memory. Only the rendering changes; `useOptionList` still makes an
Option from every Item and the default filter still reads every Label.

### Fixed heights

Every Option has one height and every Group label has one height. The position of a Row is
then arithmetic, the scrollbar has its final length from the first render, and a jump to a
far Option (`End`, the Selected Option on open) is exact.

Measured heights accept any slot content. Their cost is a scrollbar that changes length while
Rows are measured, a far jump that goes to an estimate and then corrects, and behaviour that
the test DOM cannot cover, because it has no layout. `virtual` is opt-in, so a list with rows
of different heights keeps the mode that renders every Row.

`Listbox` writes the height on each Row as an inline style. The number that the layout counts
with and the height that the browser draws then cannot differ. The space above a Group label
(`mt-1` without `virtual`) is removed in a Virtual List for the same reason: every label Row
must have one height.

### An engine of our own

With fixed heights the engine is small: the top of each Group, a binary search for the first
Group in the range, and a division for the first Option in that Group.

- **VueUse `useVirtualList`** needs `itemHeight` as a function for two heights, and it then
  adds the heights from index 0 on each scroll event. Its `scrollTo` always puts the Row at
  the top edge. The keyboard needs the smallest scroll that shows the Row, so the offsets
  would be computed here in any case.
- **`@tanstack/vue-virtual`** is a new dependency, and most of it is for measured heights.

`composables/useVirtualListScroll.ts` has the part that does not know the Rows. It reads the
scroll position, gives the range of the Rows near the view, and scrolls to a Row. The
virtual `Tree` uses it too.

### One template, and the Groups keep their wrappers

`rendered` in `useVirtualRows` gives Groups with their rendered Options. Without `virtual`
that is every Group with every Option, so `Listbox` has one template for both modes.

A Group that has a Rendered Row is rendered with its label and with its full height: a spacer
before and after its rendered Options holds the height of the others. Two things follow.

- The label stays `position: sticky` over its Group, as without `virtual`.
- The label is always in the document when one of its Options is, so `aria-labelledby` on
  the Group wrapper always resolves.

Groups that have no Rendered Row are spacers: one before the rendered Groups, one after them,
and one between two rendered Groups that are not next to each other.

### The Active Option stays rendered

`aria-activedescendant` must name an element that is in the document. A scroll with the wheel
or the scrollbar does not move the Active Option, so it can take that Option far from the view.
`Listbox` therefore passes the index of the Active Option to `useVirtualRows` as `keep`, and
`rowsBetween` renders that Option also when it is outside the range. It is the same fix as
`keep` in the virtualizer of ui-sdk
(`packages/core/src/foundation/lists/virtualizer.ts`). A `reorderable` list passes the index to
`DragList` instead; see [Reorder by drag](#reorder-by-drag).

Without `reorderable`, the kept Option has its real position. Its Group renders with its label
and its spacers, as any Group with a Rendered Row does, so the scrollbar keeps its length and
the Option keeps its `aria-posinset`, its `aria-setsize` and its Group. A Group with the Rows
near the view and the kept Option has two runs of Options, with a spacer between them. With
`reorderable`, the kept Option is out of the flow and not visible; it keeps its
`aria-posinset` and its `aria-setsize`, and the spacers still count it at its real position.

`keep` is a number that is `-1` while the Active Option is near the view. A move of the Active
Option inside the view therefore does not build `rendered` again. The index comes from
`groups`, not from the host, because `groups` can be a frozen snapshot.

### The width is fixed

Without `virtual` the list follows the widest Label, between the width of the trigger and
`25rem`. With only some Rows in the document that width changes during a scroll. A Virtual
List has the width of the trigger, with the same 180px minimum, by one CSS rule on
`data-virtual`.

### `aria-posinset` and `aria-setsize`

A screen reader counts the Options that are in the document. A Virtual List sets both
attributes on each Option. The values count within the Group, because the set of an Option in
a `role="group"` is that Group. A list that renders every Option does not set them; the
browser computes the same values.

### Known limitations

- **Screen readers are not tested.** The attributes follow the ARIA definition of the set.
  How NVDA, JAWS and VoiceOver announce the count in a grouped listbox is not verified.
- **Content that is higher than the Row is cut.** A consumer with a higher Option passes
  `optionHeight`.
- **Chromium only.** The scroll and the keyboard were checked in Chromium. Safari, Firefox
  and a touch device are not checked.
- **A fast drag of the scrollbar can show a gap for one frame.** The overscan is 4 Options on
  each side (`VIRTUAL_LIST_OVERSCAN` in `composables/useVirtualListScroll.ts`). A host can
  raise it with `:virtual="{ overscan }"`, at the cost of more Rows in the document. It counts
  Option heights, so a range that crosses Group labels holds a few Rows less.

## Loading more at the end

A host with `loadMore` loads the next page when the user reaches the end of the list.
`composables/useListEnd.ts` decides; `Listbox` and the Active Option only report.

- **Three ways reach the end.** A scroll within `END_DISTANCE` of the end, which `Listbox`
  checks on each scroll and after each render. The Active Option on the last enabled Option,
  by the keyboard or the pointer. A list too short to scroll is at its end after its first
  render. Disabled Options after the last enabled one cannot take the Active Option, so they
  do not delay the next page.
- **The host owns the pending state**, as `Tree` owns the loading state of a Node
  ([ADR-0020](../../../../docs/adr/0020-tree-owns-the-loading-state.md)). `loadMore` returns
  a promise, and a request cannot stay shown after its promise settles. A `load-more` event
  with a consumer flag was the other option. It can leave a spinner that never stops.
- **One request for each end.** The key of a request is the Query and the count of Visible
  Options. A page that adds no Options gives the same key, so the requests end with no
  `hasMore` prop. A new Query or new `items` give a new key.
- **The end is checked again when the host can load.** That is when a request settles, and
  when the `loading` prop of the host becomes false. A short page can leave the end in view, and no
  scroll comes to report it.
- **Only the user asks again for a failed page.** A failed request keeps its key, so a check
  that a render or a settled load starts does not repeat it. Otherwise a failure with the end
  in view asks again at once, in a loop while the server fails. A consumer that sets `loading`
  around its own `loadMore` makes the same loop through the check above.
- **What the user does asks again.** A scroll, or a `wheel` gesture down, which is the only
  signal of a list at its end or too short to scroll. A key or the pointer that moves the Active
  Option onto the last enabled Option, or `ArrowDown` there. The host reports a key or the pointer
  through `onUserMove`. An open, a new Query or a lost Active Option also moves the Active
  Option, but not for the user, so it does not ask again for a failed page.
- **The spinner row is after the spacers.** A Virtual List counts no height for it, so its
  layout does not change. It is `role="presentation"`, and the listbox has `aria-busy`.

## The CSS classes still say `select`

The rows and the list use `.select-list`, `.select-option` and `.select-group-label` from
`assets/css/components/select.css`. `Autocomplete` already used those classes before this
folder existed. The stable hook for both hosts is `data-slot="listbox"`.

## Checkbox hover in a Row

A checkbox in a Row shows the pointer with its border, not with its halo. The halo is the
round `::before` that a checkbox shows on hover in other places. Three reasons:

- **The tint of the Row also shows the Active Option.** The halo has almost the same tint, so
  it does not show on a Row. A fainter Row tint would show the halo again, but the keyboard
  position in every `Select`, `Autocomplete` and `TransferList` would then be harder to see.
- **The halo does not fit a Row.** For a mouse it is a 40px circle, and a Row is 32px high. In
  a list it goes into the Rows above and below. A Virtual List hides the part outside the Row.
- **The checkbox takes no pointer events.** Only a rule on the Row, or on its check area with
  `checkArea`, can show a hover.

The border shows only the pointer. The keyboard shows only the tint of the Active Option.

A row of a `.data-table` keeps the halo. It has no Active Option, and a click on the row does
not check it, so the checkbox is its own target. Its hover tint is faint enough for the halo to
show.

## Reorder by drag

With `reorderable`, the Listbox renders its Rows through `DragList`. The Listbox already owns
the Rows and the Virtual List, so the drag goes beside them. A slot that let the host render
`DragList` itself would have to copy the keys, `aria-posinset` and the window of the Virtual
List. Why `TransferList` reorders at all is in ADR-0025.

- **`DragList` orders a copy.** It moves the dragged Option inside its own array during the
  drag. The copy is `dragOptions`, and `groups` keep the old order. On `dragend`, `DragList`
  sends `move` for a drop in the list, and the Listbox emits `reorder` with the Key and the new
  index of that Option. `from` is also an index in `groups`, because the copy has their order
  until the drag starts. After each drag the copy goes back to `groups`, and a host that takes
  the move writes new `groups` in the same tick.
- **A press on the handle is not cancelled.** `ListboxOption` cancels `mousedown` to keep the
  focus on the host's control, and a cancelled `mousedown` starts no drag. In a Row of
  `DragList`, a press inside `[data-reorder-handle]` keeps its default and still calls
  `onOptionPress`, also in a Row that cannot be selected. The handle cannot take the focus, so
  the browser gives it to the nearest focusable ancestor.
- **The copy is shallow.** Each Option stays the object of `groups`, so the host finds it with
  `indexOf` as before.
- **The plain `div` elements of `DragList` have no role.** The Options stay owned by the
  listbox, and `aria-activedescendant` still names them.
- **One Group with no label.** A drag in `DragList` is a move in one flat array. A move across
  Group labels would need a rule for the Group of the moved Option.
- **In a Virtual List, `DragList` keeps the Active Option.** `useVirtualRows` gets no `keep`,
  so the Rows are one run, and `visible` gives that run to `DragList`. The Listbox passes the
  Active Option to the `keep` prop of `DragList` instead. A second run would mount `DragList`
  again when it comes or goes, also in the middle of a drag. The kept Row is out of the flow
  and not visible, and the spacers count it at its real position. During a drag, `DragList`
  keeps the dragged Row and not the Active Option.
- **`useDragAutoScroll` scrolls the list.** A native drag does not scroll a container.
- **Every host imports `DragList`.** `Select` and `Autocomplete` carry it with no use for it. A
  lazy import is possible later, if the size matters.

## Out of scope

- **`TimePicker`'s columns.** They are a pointer aid with no Active Option, one for each
  Segment of one field. See `base/time-picker/DESIGN.md`.
- **`Menu`.** A menu is not a listbox
  ([ADR-0009](../../../../docs/adr/0009-menus-are-menus-not-listboxes.md)).
