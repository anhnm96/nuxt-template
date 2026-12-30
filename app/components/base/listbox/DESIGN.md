# Listbox — design

The folder has two components.

- **`Listbox.vue`** is the public one. It holds the value and has the focus. See
  [README.md](./README.md).
- **`ListboxView.vue`**, with `ListboxOption.vue`, is the internal view. It draws Groups, Options, the
  empty state and the first-load state. It has no value, no keys and no focus. Its hosts are `Listbox`,
  `Select`, `Autocomplete` and each list of a `TransferList`.

```
listbox/
  Listbox.vue           the value, the search field, the box
  useInlineListbox.ts   focus, keys and ranges of a list in the page; shared with TransferList
  useSelectAll.ts       the select-all Row; shared with Select
  props.ts              the props and slots that Listbox, Select and Autocomplete have in common
  ListStatus.vue        the live region of a search and a load; shared with the other three hosts
  useListboxReorder.ts  the Reorder menu, the keys and the rule for when; shared with TransferList
  ListboxReorder.vue    the hint, the live region and the menu of a reorderable list; shared
  ListboxReorderRows.vue   the Rows of a list that can Reorder, in a `DragList`; `reorderRows.ts` loads it
  ListboxReorderHandle.vue, ListboxReorderMenu.vue   shared
  ListboxView.vue       role="listbox"
  ListboxOption.vue     role="option"
  context.ts            the live state a host provides to the view
  useVirtualRows.ts     the Virtual List
```

## Why `Listbox` is a host and not a mode of the view

The view does not own its list, because each host builds it in its own way
([below](#the-view-what-it-draws-arrives-as-props-and-the-live-state-arrives-as-context)). A `Listbox` that did both would take
`groups` and `state` in one mode and `items` and `v-model` in the other, and would throw or not
without a provider. `Listbox` is one more host instead. The view needed two additions for it: the
checkbox of a Row shows the mixed state of select-all, and a reorderable list can have that Row above
the Rows that move.

PrimeVue does the opposite: its `Listbox` owns the value, and `PickList` wraps it. That does not fit
`TransferListPane`, whose rows also Transfer, reorder and hold buttons. `Listbox` would need props that
only that one host uses.

## A listbox in the page

A list in a popup has its focus elsewhere: on the trigger or on a field. `Listbox` and the lists of a
`TransferList` have it themselves. `useInlineListbox` holds what follows from that: where the Active
Option goes, the keys of the list and of its search field, and ranges. It holds no value. A host says
what an action does to an Option (`act`), because a row of a `TransferList` can Transfer.

`TransferList`'s [DESIGN.md](../transfer-list/DESIGN.md) has the reasons for the focus on the list, for
the `combobox` role of the field and for a range that only checks. They hold here too. `Listbox`
decides these for itself:

- **The arrows never select.** In a single list of ui-sdk they do. Here a move and a change are never
  the same key, as in `Select` and `TransferList`, so a watcher on `v-model` does not run on each arrow
  key.
- **The keyboard reaches a disabled Option.** `Select` skips it. A `Listbox` is always on screen, so a
  value that must stay selected is content that a keyboard user must find. `skipDisabled: false` of
  `useOptionList` does this, and the host refuses the action.
- **The focus starts on the Selected Option of a single list, and on the first Option of a `multiple`
  one.** The first of many Selected Options can be far down the list. A single list also scrolls to
  its Selected Option on mount, because nothing else shows it.
- **The default indicator depends on the mode.** In a list that is always in view, a checkbox tells
  the user that several Options can be selected. `Select` shows a tick in both modes.
- **`autofocus` is a prop.** `Menu` takes the focus whenever a Popover holds it. A `Listbox` can be in
  a Popover beside other fields.
- **The title and the count belong to the page.** They are layout, and a consumer can have its own.
- **A Reorder writes `items`, and not the selection.** The order of a `TransferList` is its model. Here
  the model is what is selected, so a watcher on `v-model` does not run for a move. `Tree` reports a
  move instead, because its data is nested and it reads the children through an accessor
  ([ADR-0021](../../../../docs/adr/0021-tree-reports-a-move-and-the-consumer-changes-the-items.md)). A
  `Listbox` that reorders is one flat array, so it can build the new one.
- **Groups cannot reorder.** A move to another Group would change the Item, and only the consumer knows
  how.
- **The texts of a Reorder are translations with no props.** Seven more props would only repeat the
  texts that `TransferList` has.

## The attribute of the Active Option does not render the host

`useInlineListbox` writes `aria-activedescendant` on the list and on the search field from a watcher.
A binding in the template of `Listbox` looks simpler and costs a render of every Row for each arrow
key. `Listbox` forwards its slots to `ListboxView`, and Vue treats forwarded slots as dynamic when the
consumer gives no slot, or a slot with a `v-if`. A render of `Listbox` then renders `ListboxView` and
each `ListboxOption`. With 200 Options, one key updated 200 Rows. It now updates 2.

The search field of a `TransferList` can be in the `#filter` slot, so its host has no reference to it.
`fieldProps.onFocus` takes the field from its event instead, in a `Listbox` too. A field that did not have
the focus yet has no attribute, and no screen reader reads it there.

`Select` and `Autocomplete` bind the attribute in the template of their control, which has no Rows. The
search field of a `Select` is in the popup beside the Rows, so it is a component of its own,
`SelectSearch`.

The Search Query has the same cost. `ListboxView` uses it only for the `#empty` slot, so `SelectPopup` and
`AutocompletePopup` give it to `ListboxView` only in the `empty` state. Under `externalFilter` a keystroke
leaves the Options unchanged, and it then renders no Row. This does not hold for an `Autocomplete` with a bound
`v-model:query`: the parent renders for each keystroke, and with it every Row. The `#action` slot of a `Select` gets the Search
Query in every state, and `SelectActionScope` renders that slot apart from the Rows.

## The status region

The focus stays in the field during a search, so a screen reader user types and hears nothing about the
matches. `ListStatus` is a `role="status"` element that says that the list loads, that it is empty, or
the number of matches (WCAG 4.1.3). Four rules:

- **The host mounts it with its control, and not in `ListboxView`.** The view of a popup mounts on each
  open, and a region that arrives together with its text may stay silent.
- **It takes one object of getters, and draws its own text.** A host that read the text in its template
  would render every Row for each announcement, as with the Active Option above.
- **It waits 500 ms after the last change.** A count for each keystroke would talk over the user.
- **It says nothing when there is no news**: not on an open with Options, not for a filled Autocomplete,
  whose text is a Label and not a search, and not for a list in the page that the user is not in.

The visible empty text stays inside the listbox. The `#trailing` Row and the attributes that a host puts
on the list need that element also when nothing matches, and the region already gives the text.

## What the three components have in common

- **`props.ts` holds their props and slots.** A prop has one type and one description. The props of
  `multiple` and of the search field are apart, because an `Autocomplete` has one Value and is a search
  field itself, and so are those of a popup. Vue reads the interfaces when it compiles a component, and
  `multiple?: M & boolean` keeps its Boolean type through `extends`, as
  [ADR-0003](../../../../docs/adr/0003-select-handles-both-modes-in-one-component.md) needs.
- **`useOptionSelection` turns a model into a list of Values and back.** `Listbox`, `Select` and
  `Tree` use it. A second copy once removed only the first of two equal Values, and the other one removed
  both.
- **`useActiveFollowsSearch` puts the Active Option on the first match.** `Select` and
  `useInlineListbox` use it. `Autocomplete` does not: its search can leave no Active Option, so `Enter`
  can mean "use my text".
- **The default texts stay in each component.** Each one has its own set, and one place for them would
  only move four lines.

## The default texts follow the app

`Listbox`, `Select` and `Autocomplete` read their default texts from the `listbox` keys with `useI18n()`.
The props stay, and win. With plain English defaults, a page that forgets `emptyText` shows English to a
Japanese user, and an English-reading developer does not see the mistake.

i18n is a dependency of the app, so there is no fallback for a missing plugin, as in `DatePicker` and
`TransferList`. The keys are apart from similar ones such as `select_all`, because a page can then change
its text without a change in every list.

## The view: what it draws arrives as props, and the live state arrives as context

The two halves are separate on purpose.

- **Props on `ListboxView`:** `state`, `groups`, `query`, the ids and the texts. These decide what
  is on screen.
- **`ListboxContext` for `ListboxOption`:** `activeDescendantId`, `isSelected`, `setActiveIndex`,
  `onOptionPress` and `onOptionSelect`. These decide how a row that is already on screen looks
  and what a press or a click on it does.
- **`ListboxContext` for `ListboxView`:** `activeIndex`, `virtual` and `setScrollToIndex`. The context
  saves a prop through each host's popup.

A view that takes what it draws is easy to test and to reuse: a spec gives it Groups, and needs no list and
no search. The live state is in the context because a prop for it would render every Row when the Active
Option moves.

A Row compares the id of the Active Option with its own, and not the Key. Two Options can have one Key, such
as one in "Recent" and in "All". With the Key, both Rows showed as Active and the arrows never left the first
two Groups.

## The three states are ordered by the host

`state` is `loading`, `options` or `empty`. `ListboxView` does not compute it. The hosts mean
different things by a first load. `Select` refuses to open at all while it loads with nothing
to show. `Autocomplete` opens and shows the spinner, because the keystroke that starts the
request is the one that opens the popup. `Listbox` is always in view, so it shows the spinner in its
box. A `TransferList` has no first load.

The `role="listbox"` element is there in each state, and has `aria-busy` while `state` is `loading`. Before, a
spinner replaced it. A refetch that emptied `items` then took the focus from a `Listbox`, each host had to
remove its `aria-controls`, and a `Select` named an action Row that was not in the document.

## The flat index is computed here

Options render per Group and navigate as one flat list of Visible Options. `layoutRows` in
`useVirtualRows.ts` computes each Group's offset one time for each list, and each row receives
its index within Visible Options. Pointer hover passes that index to `setActiveIndex`, and a
press passes it to `onOptionPress`.

## `ListboxView` scrolls, and the model does not

Nothing in the list has DOM focus
([ADR-0001](../../../../docs/adr/0001-select-uses-aria-activedescendant.md)), so the browser
does not show the Active Option by itself. `ListboxView` gives `useOptionList` a `scrollToIndex`
function through `setScrollToIndex`. `navigate` calls it for a key, and `positionOnOpen` calls
it for an open. The model does not read the document.

The reason is the Virtual List: the Active Option can be a Row that is not in the document
(`End`, `PageDown`, Typeahead, the Selected Option when the popup opens), and only `ListboxView`
knows where that Row is. One owner for both modes is simpler than a model that knows two.

Only keyboard navigation scrolls. Pointer hover calls `setActiveIndex`, which does not; the
comment on `scrollActiveIntoView` in `useOptionList.ts` has the reason.

Both modes scroll by one function, `scrollToRow` in `composables/list/useVirtualListScroll.ts`. A
key scrolls the smallest distance that shows the Option; an open puts the Selected Option in
the middle of the view (see below). A Virtual List computes where the Option is.
A list that renders every Row measures it with `rowTopIn`. Neither uses `scrollIntoView`,
because it also scrolls the page and every other scrolling ancestor of the popup.

`rowTopIn` reads `offsetTop`, not a client rect. The popup scales while it opens, which is when
the Selected Option scrolls into view, and a transform changes the rect but not `offsetTop`. So
the list is `position: relative` in `select.css`: it must be the `offsetParent` of its Options.

The height of the list can change after a scroll. A Popover limits its list only when it places it, and a
phone keyboard or a rotation changes it later. The Option can then be outside the view, so `ListboxView`
repeats its last scroll when the height changes. It does not when the user scrolled since then.

The label of a Group is `position: sticky`, so an Option can be in view and under the label.
`scrollToRow` takes the height of the label and keeps the Option below it, in both modes.

An open puts the Selected Option in the middle of the view, below the label of its Group
(`align: 'center'`, from `positionOnOpen` in `composables/list/useListboxOpen.ts`). The smallest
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

`ListboxView` writes the height on each Row as an inline style. The number that the layout counts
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

`composables/list/useVirtualListScroll.ts` has the part that does not know the Rows. It reads the
scroll position, gives the range of the Rows near the view, and scrolls to a Row. The
virtual `Tree` uses it too.

### One template, and the Groups keep their wrappers

`rendered` in `useVirtualRows` gives Groups with their rendered Options. Without `virtual`
that is every Group with every Option, so `ListboxView` has one template for both modes.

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
`ListboxView` therefore passes the index of the Active Option to `useVirtualRows` as `keep`, and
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
Option inside the view therefore does not build `rendered` again.

### The width is fixed

Without `virtual` the list follows the widest Label, between the width of the trigger and
`25rem`. With only some Rows in the document that width changes during a scroll. A Virtual
List has the width of the trigger, by one CSS rule on `data-virtual`. Both are at least 180px wide.

### `aria-posinset` and `aria-setsize`

A screen reader counts the Options that are in the document. A Virtual List sets both
attributes on each Option. The values count within the Group, because the set of an Option in
a `role="group"` is that Group. Groups with no label have no role, so their Options are one set: the
select-all Row is the first of the Options after it. A list that renders every Option does not set them; the
browser computes the same values.

### Known limitations

- **Screen readers are not tested.** The attributes follow the ARIA definition of the set.
  How NVDA, JAWS and VoiceOver announce the count in a grouped listbox is not verified.
- **Content that is higher than the Row is cut.** A consumer with a higher Option passes
  `optionHeight`.
- **Chromium only.** The scroll and the keyboard were checked in Chromium. Safari, Firefox
  and a touch device are not checked.
- **A fast drag of the scrollbar can show a gap for one frame.** The overscan is 4 Options on
  each side (`VIRTUAL_LIST_OVERSCAN` in `composables/list/useVirtualListScroll.ts`). A host can
  raise it with `:virtual="{ overscan }"`, at the cost of more Rows in the document. It counts
  Option heights, so a range that crosses Group labels holds a few Rows less.
- **The build reads each accessor through `props`,** also without `virtual`. `props` is a proxy, and
  `allOptions` reads about 6 accessors for each Item. At 10,000 Options this adds about 6 ms to each change
  of `items`, measured in a production build without layout. That is small, so the code stays simple. If a
  longer list or a slow device makes it a problem, copy the accessors in a `computed`, as `useTree` does.
  Name each accessor in the copy: with `{ ...props }`, a change of any prop would build every Option again.

## Loading more at the end

A host with `loadMore` loads the next page when the user reaches the end of the list.
`composables/list/useListEnd.ts` decides; `ListboxView` and the Active Option only report.

- **Three ways reach the end.** A scroll within `END_DISTANCE` of the end, which `ListboxView`
  checks on each scroll and after each render. The Active Option on the last enabled Option,
  by the keyboard or the pointer. A list too short to scroll is at its end after its first
  render. Disabled Options after the last enabled one cannot take the Active Option, so they
  do not delay the next page.
- **The host owns the pending state**, as `Tree` owns the loading state of a Node
  ([ADR-0020](../../../../docs/adr/0020-tree-owns-the-loading-state.md)). `loadMore` returns
  a promise, and a request cannot stay shown after its promise settles. A `load-more` event
  with a consumer flag was the other option. It can leave a spinner that never stops.
- **One request for each end.** An end is the count of the matched Options and the Key of the last
  one. A page that adds no Options gives the same end, so the requests stop with no `hasMore` prop. The
  Key tells a list from another one of the same length, such as after a change of category. A new Query
  forgets the last request, so a search that comes back to an earlier text asks again.
- **The end is checked again when the host can load.** That is when a request settles, and
  when the `loading` prop of the host becomes false. A short page can leave the end in view, and no
  scroll comes to report it.
- **Only the user asks again for a failed page.** A failed request keeps its end, so a check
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

With `reorderable`, the ListboxView draws the last Group with `ListboxReorderRows`, which renders the Rows
through `DragList`. The ListboxView keeps the Virtual List and gives it the window, the props of a Row and
the Active Option. A slot that let the host render `DragList` itself would come and go with a `v-if`, and
each render of the host would then render every Row. Why the handle is built in is in
[ADR-0025](../../../../docs/adr/0025-transfer-list-reorders-through-a-built-in-handle.md).

`useListboxReorder` has what `Listbox` and `TransferList` share: the menu, `Alt` with an arrow, what
happens after a move, and the rule for when. A Reorder needs every Option on screen in the order of the
Items, because the user must see where a row lands. A search can hide Options, and a `filterFn` that
ranks can also change their order. The host writes the order, and says through `suspended` what only it
knows: `Listbox` can be `disabled`, and `TransferList` has a List Filter that runs before the list gets
the Items. The reasons for the handle are in the
[DESIGN.md of `TransferList`](../transfer-list/DESIGN.md#reordering).

- **`DragList` orders a copy.** It moves the dragged Option inside its own array during the
  drag. The copy is `dragOptions`, and `group` keeps the old order. On `dragend`, `DragList`
  sends `move` for a drop in the list, and `ListboxReorderRows` emits `reorder` with the Key and the new
  index of that Option in the last Group, the one that reorders. After each drag the copy goes back
  to `group`, and a host that takes the move writes new Items in the same tick.
- **The copy does not change during a drag.** `DragList` holds indexes in it, so new Items wait for
  the end of the drag. `ListboxReorderRows` finds the dragged Option by its Key from the start of the
  drag. It reads the new index from the Option above it on the screen, or from the one below it when
  the one above is not in the new Items.
- **The parent can take the new order later, such as after a save.** `useListboxReorder` keeps the
  move until the moved row has passed the first row in its way, and announces the position then. An
  index does not show a move: the parent can choose another position, and new Items above the row
  change its index too. A parent that refuses the order causes no announcement.
- **The menu reads the position of its row live.** The Items can change while the menu is open. An
  old position would make "Move down" do nothing, or "Move up" jump two rows. The menu closes when
  the list no longer has the row.
- **An open menu gets the new handle when `ListboxReorderRows` arrives.** The user can open the menu before
  that, and the new Rows are other elements. Beside a handle that left the document, the menu would jump to
  the corner of the window.
- **A press on the handle is not cancelled.** `ListboxOption` cancels `mousedown` to keep the
  focus on the host's control, and a cancelled `mousedown` starts no drag. In a Row of
  `DragList`, a press inside `[data-reorder-handle]` keeps its default and still calls
  `onOptionPress`, also in a Row that cannot be selected. The handle cannot take the focus, so
  the browser gives it to the nearest focusable ancestor.
- **The copy is shallow.** Each Option stays the object of `group`, so the host finds it with
  `indexOf` as before.
- **The plain `div` elements of `DragList` have no role.** The Options stay owned by the
  listbox, and `aria-activedescendant` still names them.
- **Only the last Group reorders, and no Group has a label.** A drag in `DragList` is a move in one flat
  array. A move across Group labels would need a rule for the Group of the moved Option. A Group before
  the last one holds a Row that stays at the top: `useOptionList` puts the select-all Row in a Group of
  its own. `offset` is the number of those Rows, so an index in `DragList` and an index in the
  Visible Options differ by it.
- **In a Virtual List, `DragList` keeps the Active Option.** `useVirtualRows` gets no `keep` for a Row
  of `DragList`, so those Rows are one run, and `visible` gives that run to `DragList`. The Active Option
  goes to the `keep` prop of `DragList` instead. A second run would mount `DragList`
  again when it comes or goes, also in the middle of a drag. The kept Row is out of the flow
  and not visible, and the spacers count it at its real position. During a drag, `DragList`
  keeps the dragged Row and not the Active Option.
- **`useDragAutoScroll` scrolls the list.** A native drag does not scroll a container.
- **The draggable Rows load on the first use**, with `DragList`, so `Select` and `Autocomplete` never load
  them. Until they arrive, the list has its ordinary Rows: the menu and `Alt` with an arrow work, and only
  the drag waits. `defineAsyncComponent` was tried. It renders nothing until the component arrives, so the
  list had no Rows, could not scroll to its Selected Option, and named an Active Option that was not in the
  document. `loadReorderRows` holds the component for all lists, so only the first one waits.

## `ListboxView`: the host contract

This section is for a new host over [`useOptionList`](../../../composables/list/useOptionList.ts). An
application uses `Listbox`, `Select`, `Autocomplete` or `TransferList` instead.

```vue
<script setup lang="ts">
import { provideListbox } from '~/components/base/listbox/context'
import ListboxView from '~/components/base/listbox/ListboxView.vue'

interface Fruit {
  id: string
  name: string
}

const items: Fruit[] = [
  { id: 'apple', name: 'Apple' },
  { id: 'pear', name: 'Pear' },
  { id: 'plum', name: 'Plum' },
]
const id = useId()
const listboxId = `${id}-listbox`
const query = ref('')
const selected = ref<string[]>([])

const list = useOptionList<Fruit>({
  items,
  accessors: { itemLabel: 'name', itemValue: 'id' },
  id,
  query,
  selectedValues: selected,
  componentName: 'FruitFilter',
})
const { groups, visibleOptions, activeOption, activeDescendantId, nav } = list

// A click on an Option calls the second argument.
provideListbox(list, (option) => {
  selected.value = [option.value]
})

function onKeydown(event: KeyboardEvent) {
  if (nav.handleKeydown(event)) return
  if (event.key !== 'Enter' || !activeOption.value) return
  event.preventDefault()
  selected.value = [activeOption.value.value]
}
</script>

<template>
  <input
    v-model="query"
    role="combobox"
    aria-label="Fruit"
    aria-expanded="true"
    aria-autocomplete="list"
    :aria-controls="listboxId"
    :aria-activedescendant="activeDescendantId"
    @keydown="onKeydown"
  >
  <ListboxView
    :id="listboxId"
    :state="visibleOptions.length ? 'options' : 'empty'"
    :groups="groups"
    :query="query"
    empty-text="No fruit"
    aria-label="Fruit"
  />
</template>
```

> **A host must call `provideListbox` first.** `ListboxView` and its Rows inject `ListboxContext`, and
> they throw when no ancestor provides it. `provideListbox` is in `context.ts` of this folder and
> is not auto-imported.

`ListboxView` takes what it draws as props and reads the live state from the context. The host
keeps the rest.

| The host does | How |
| --- | --- |
| Builds the list | `useOptionList`. Pass its `groups` to the `groups` prop. |
| Provides the live state | `provideListbox(list, onOptionSelect, virtual?)`. `list` is the return value of `useOptionList`. |
| Decides what a click does | `onOptionSelect(option)`. Replace, toggle or commit, and close the popup if there is one. `ListboxView` does not call it for a disabled Option. |
| Handles the keys | `nav.handleKeydown(event)` on the element that has focus. `ListboxView` has no key handler. A held `Enter` repeats the event, so a host that toggles or closes must ignore `event.repeat`. |
| Keeps the focus on the control, in a Popover | Cancel `mousedown` around `ListboxView`, except on a text field. `ListboxView` cancels it only on an Option, and a press on the scrollbar moves the focus to the Popover. |
| Names the Active Option | `aria-activedescendant` on the element that has focus, from `activeDescendantId`. |
| Names the list | `aria-label` or `aria-labelledby` on `ListboxView`. |
| Announces the matches | `<ListStatus :source>`, mounted with the control. |
| Chooses the state | The `state` prop. See the next section. |

`ListboxView` gives `useOptionList` the function that scrolls an Option into view. Keyboard
movement through `nav` or `navigate` then scrolls the list. Pointer hover moves the Active
Option and does not scroll.

One `provideListbox` call serves one `ListboxView`. The list keeps one scroll function, so a second
`ListboxView` below the same provider replaces the function of the first.

### State

`state` is one of three values. `ListboxView` does not compute it, because hosts mean different
things by a first load.

| `state` | What renders |
| --- | --- |
| `'loading'` | The listbox with `aria-busy`, and in it the `#loading` slot or a spinner. |
| `'options'` | `groups`. |
| `'empty'` | The listbox with the `#empty` slot, or `emptyText`. |

Give `loading` priority over `empty`: a first load has no result to report yet.

### Props, events and slots

| Prop | Type | Default | What it does |
| --- | --- | --- | --- |
| `id` | `string` | — *(required)* | The id of the listbox element. The control names it in `aria-controls`. |
| `state` | `'loading' \| 'options' \| 'empty'` | — *(required)* | What renders. See [State](#state). |
| `groups` | `ListGroup<any>[]` | — *(required)* | The Groups to draw while `state` is `options`. A Group with an empty `label` renders its Options with no heading. |
| `multiselectable` | `boolean` | `false` | Sets `aria-multiselectable`. It does not change what a click does. |
| `emptyText` | `string` | — | The text of the empty state. It has no default, so the empty state is blank without it or the `#empty` slot. |
| `query` | `string` | — | Passed to the `#empty` slot. |
| `indicator` | `ListboxIndicator` (`'tick' \| 'checkbox' \| 'none'`) | `'tick'` | How a Row shows that it is selected: a check mark, or a checkbox that is only a picture of `aria-selected`. A screen reader hears the same in both. `none` is for Rows that are actions, not choices: a Row has no `aria-selected` and no tick slot. |
| `checkArea` | `boolean` | `false` | Only the check area of a Row checks it, and the host gives the rest of the Row another action. `onOptionSelect` gets `part: 'check'` for a click on the check area. Use it with `indicator="checkbox"`. |
| `reorderable` | `boolean` | `false` | A drag from the element with `data-reorder-handle` in a Row moves the Row. The host puts that element in the `#option` slot. Only the last Group reorders, and no Group can have a label. Needs Pinia. |

Attributes and native listeners go to the `role="listbox"` element, and so does the name of the list. An
`aria-labelledby` with the id of the control is a last resort: a browser reads the content of the control,
which is its value. `ListboxView` exposes that element as `el`.

A click on an Option calls `onOptionSelect` from the context, not an event.

| Event | Payload | When |
| --- | --- | --- |
| `reorder` | `key: Key`, `to: number` | On a drop in the list after a drag with `reorderable`. `key` is the dragged Option, and `to` is its new index in the last Group. The Rows go back to the order of `groups`, so the host writes the move. A drop outside the list, or `Escape`, does not emit. |

| Slot | Props | Content |
| --- | --- | --- |
| `loading` | — | Replaces the spinner while `state` is `loading`. |
| `group` | `group: ListGroup` | The content of a Group label. Default: `group.label`. |
| `option` | `option: ListOption`, `selected: boolean`, `active: boolean` | The content of an Option, beside the tick. Default: the Label in one line, cut with an ellipsis. |
| `empty` | `query: string` | Replaces `emptyText`. `query` is an empty string when the prop is not set. |

The third argument of `provideListbox` is a getter for the host's `virtual` value. A press on a Row
calls `onOptionPress(index)` when the host gives it.

### Pointer

| Input | Result |
| --- | --- |
| Pointer moves over an Option | The Option becomes the Active Option. The list does not scroll. A disabled Option does not become active. A `mousemove` with no movement does nothing: WebKit sends one when the list scrolls under a pointer that rests. |
| Press on an Option | Focus stays where it is; `mousedown` is cancelled. Calls `onOptionPress(index)` when the host gives it. A disabled Option does not call it. |
| Press on the `data-reorder-handle` element of a Row, with `reorderable` | `mousedown` is not cancelled, so a drag can start. Calls `onOptionPress(index)`, also for a disabled Option. |
| Click on an Option | Calls `onOptionSelect(option, event, part)`. `part` is `check` for a click on the check area with `checkArea`, otherwise `row`. A disabled Option does nothing. |
| Drag from the `data-reorder-handle` element of a Row, with `reorderable` | The Rows change places under the pointer. The list scrolls near its top and bottom edges. |
| Pointer over the area that checks a Row | An unchecked checkbox shows its `--background` colour, the primary colour by default, on its border. The area is the Row, or with `checkArea` only the check area. The Active Option of the keyboard shows no border. |

### Limits

- **The `option` slot is not typed by the Item.** `groups` is `ListGroup<any>[]`, so
  `option.item` is `any`. A host that forwards the slot gives it the type.
- **`multiselectable` is only an attribute.** The host's `onOptionSelect` and
  `selectedValues` decide whether a click replaces or toggles.
- **A press on an Option does not move focus.** That keeps focus on the host's control. It
  also means that a focusable element in the `option` slot does not take focus from a mouse
  press. The exception is a press on the `data-reorder-handle` element with `reorderable`: the
  browser gives the focus to the nearest focusable ancestor, so a drag can start. Use
  `reorderable` only in a host whose listbox has the focus, as `Listbox` and `TransferList` do.

## Accepted limits

- **A bound model renders every Row for each write.** The parent renders, and `Listbox` with it. A toggle in a
  `multiple` Listbox of 50 Options updated 50 Rows, and an arrow key updates 2. Nothing shows that 50 is too
  many, so measure on a page first.
- **An inline accessor builds every Option again** for each render of the parent, because it is a new
  function. A key does not.
- **Two clicks in one task keep only the second** in a bound `multiple` list. `defineModel` gives the old Value
  until the parent renders. A user cannot do this, and a script can.

## Out of scope

- **`TimePicker`'s columns.** They are a pointer aid with no Active Option, one for each
  Segment of one field. See `base/time-picker/DESIGN.md`.
- **`Menu`.** A menu is not a listbox
  ([ADR-0009](../../../../docs/adr/0009-menus-are-menus-not-listboxes.md)).
- **`loadMore` and `externalFilter` on `Listbox`.** The view and `useListEnd` can do the first, and the
  `search` event gives a consumer what the second needs. No consumer needs them yet.
- **An event that names the moved Option.** `v-model:items` has the whole new order. An event would help
  a server that saves one move at a time, and nothing needs that yet.
- **A hidden input for a native form submit.** `Select` has none either.
