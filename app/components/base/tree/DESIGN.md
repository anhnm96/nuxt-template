# Tree — design

Why this component is built the way it is. For how to *use* it (props, slots, keyboard) see
[README.md](./README.md). Terms in Title Case are in [CONTEXT.md](../../../../CONTEXT.md),
section Tree.

## The Tree roves real DOM focus

The Tree has no text input. The reason that made `Select` use `aria-activedescendant`
([ADR-0001](../../../../docs/adr/0001-select-uses-aria-activedescendant.md)) is a search
field that must keep focus, and it does not apply here. The Tree follows `Calendar`
([ADR-0005](../../../../docs/adr/0005-calendar-uses-roving-tabindex.md)) and `Menu`: one row
has `tabindex="0"`, and the arrow keys move real focus.

The movement and the Typeahead come from `useListNavigation`, over the Visible Nodes. Each
`NavigableEntry` is passed as enabled, because APG keeps a disabled treeitem focusable. Right,
Left, `*`, Enter and Space are Tree keys, and `Tree.vue` handles them before
`useListNavigation` sees the event. `Tree.vue` also keeps `PageUp` and `PageDown` from
`useListNavigation`: APG defines no page keys for a tree, so the browser uses them to scroll.

`focusedNode` holds the Node object and not its Key, so its ancestors stay known after its
Parent Node collapses or its Item leaves `items`. One computed, `focused`, resolves it to the
current Visible Node or its nearest ancestor that is a Visible Node, and every reader uses that. When the two
differ while the Tree has focus, a watcher moves focus to `focused`. Without this, focus goes to
`<body>` when the row leaves the document.

On `focusout` to outside the Tree, `focusedNode` is cleared. Focus that returns to the Tree
then enters at the Selected Node, as APG specifies, and not at the last Node the user left.

## The row is the treeitem, not the `li`

APG puts `role="treeitem"` on the `li` and the child `group` inside it. The accessible name of
such a treeitem is computed from its content, which includes the Labels of every descendant.
Here the `li` is `role="none"`, the row is the treeitem, and the `group` is a sibling of the
row.

The cost is that the browser cannot compute the level and the position from the nesting, so
each row sets `aria-level`, `aria-posinset` and `aria-setsize`. The same attributes are what a
virtual mode would need, because a flat list of rows has no nesting at all.

## It does not share the Select listbox

`base/listbox` is the popup view of `Select` and `Autocomplete`. Its Group exists only for
presentation, and navigation never sees it. In a Tree, a Parent Node is a Node: it is focused,
selected and expanded. The two models disagree at the root, so a shared view would carry both.

What the Tree does share with `Select` is the contract of its model: the `item*` accessor
names, `OptionAccessor`, the rule that both match on Key, and `multiple` as `M & boolean`
([ADR-0003](../../../../docs/adr/0003-select-handles-both-modes-in-one-component.md)). The
model is `useTree.ts`, and it does not know about focus or the DOM.

## A Tree without `v-model` cannot select

`defineModel` keeps a local value when nothing is bound, so a Tree that always selected would
show a selection that the consumer cannot read. The Tree reads its vnode props one time, at
setup, and selects only when `modelValue` or `onUpdate:modelValue` is bound. A template does
not add a `v-model` at runtime, so one read is enough.

## Enter and Space toggle a Node that cannot be selected

Enter and Space select. On a Parent Node that cannot be selected, they toggle it instead. That
covers a disabled Parent Node, every Parent Node under `selectParents: false`, and every
Parent Node of a Tree without `v-model`.

APG gives Enter the "default action" of a node, and names opening or closing as one possible
default action of a parent node. Without the toggle, Enter does nothing on these Nodes, and a
Tree without `v-model` has no key that acts on a Parent Node except Right and Left.

## A row is a component

The Tree renders every Visible Node. If the rows render inline in `Tree.vue`, every row reads
the Focused Node, the tab stop and the selection, so one arrow key re-renders every row and
calls every slot again.

`TreeRow.vue` is one Node and its children. It reads the state from `TreeContext` as Keys and
predicates, and makes a boolean computed of its own from each: `isFocused`, `isTabStop`,
`isSelected`, `isExpanded`. A focus move runs that comparison in every row, but only the two
rows whose boolean changed re-render. A selection re-renders one row. `Tree.spec.ts` counts the
slot calls to keep this true.

The slots stay the slots of `Tree.vue`, typed by `defineSlots`. The context carries them to the
rows untyped, and `SlotOutlet` in `TreeRow.vue` calls them. `SlotOutlet` takes the slot props
as a prop, so that Vue re-renders it when they change.

This holds only while the Node objects stay the same. A new `items` array builds every Node
again, and every row then re-renders. The README tells consumers to keep `items` stable.

## Selection gestures

`useTreeSelection.ts` holds the Selection Behavior, the Anchor Node and the Range. Like
`useTree.ts`, it does not read focus. Each gesture gives it the Node that had focus before the
gesture, so the rules can be tested without the DOM.

**The Anchor Node is a Node object.** It resolves through `nearestVisible`, as `focusedNode`
does. A hidden Anchor Node becomes its nearest Visible ancestor, and it comes back when its
Parent Node expands again. When a gesture reads it after a new build, it moves to the Node
with the same Key. Only a removed Node keeps its old object. A watcher on the build would
release the old build sooner, but it would build the Key map on every `items` change, also in
a Tree that never selects.

**A click reads focus at `pointerdown`.** The browser moves focus to the row before `click`, so
at `click` the Focused Node is always the clicked row. The Tree stores the Key of the Focused Node at
`pointerdown`, and a Shift+click without an Anchor Node uses it.

**Under toggle, a Range follows its target, not APG.** APG says Shift+Space "selects" a
contiguous run. Here every Node of the Range takes the new state of the target, as in Gmail,
so a Shift+click can also clear a run. Shift+Arrow is a walk: the new Focused Node takes the
state of the Anchor Node. A Range that takes the new state of the target on each step would
flip the whole run on every key. A walk back towards the Anchor Node changes nothing, so the
run does not shrink. Under replace, each Shift+Arrow computes the Range again, and it does
shrink.

**A walk from a Node that cannot be selected selects.** The fallback Anchor Node can be a
disabled Node, or a Parent Node under `selectParents: false`. The user did not choose its
state, so a walk that copied it would clear Nodes for no visible reason.

**A walk from a Partly Selected Anchor Node clears.** The walk copies whether the Anchor Node
is selected, and a Partly Selected Node is not. After a gesture on the Anchor Node, it is
partly selected only when a disabled leaf below it stays selected. The last change of the user
on it was then a clear, so the walk clears too.

**A Range with no Node that can be selected changes nothing.** Under replace, it would
otherwise clear the selection. A plain arrow onto such a Node keeps the selection, and Shift
does the same.

**Shift with a letter is Typeahead.** It types an uppercase letter, so it never extends a
Range. Shift and Ctrl with Right and Left are not Tree keys.

**A Range key with Shift acts at the end of the list.** `useListNavigation` does not move
focus past the last Visible Node, but Shift+End there still makes the Range from the Anchor
Node. Without Shift, a key that does not move focus does nothing. Under replace, a plain
ArrowDown on the last Node would otherwise clear a selection made with Ctrl.

**A click from the keyboard takes its origin from focus.** Enter on a button in a row makes a
`click` with `detail` 0 and no `pointerdown`. The stored pointer origin can be from an older
gesture, so `Tree.vue` reads it only for a click with `detail` above 0. Each click also clears
it, because slot content that stops `pointerdown` leaves the Tree without a new one.

**The checkbox is a picture.** It is a native `input` for the shared checkbox style, with
`pointer-events: none` and `tabindex="-1"`. A click passes through it to the row, and the row
keeps focus. `Tree.vue` finds a click on the checkbox by `data-slot="tree-checkbox"`, which
also covers an `item-checkbox` slot.

## Cascade

The decision and its options are in
[ADR-0019](../../../../docs/adr/0019-tree-cascade-derives-partly-selected-nodes.md). This
section is about how `useTree` does it.

**One pass from the leaves up.** `useTree` computes the state of every Node in one walk, into
a `Map` from Key to `selected`, `partly` or `unselected`. A row reads its own entry into a
boolean computed, so a click on a leaf re-renders only that leaf and the ancestors whose
state changed. A row that walked its own subtree would cost the depth times the Node count
for each change.

**The leaves are the truth, and the Parent Nodes are derived.** A Value of a Parent Node in
the model counts as every enabled leaf below it, so that `[parentValue]` selects a subtree.
Without this, a model that a consumer wrote would show that Parent Node as not selected.

**A Parent Node with no enabled leaf below it is a Cascade Leaf.** Nothing below it can make it
selected, so its own Value carries its state, as for an empty Parent Node. Without this rule, a
selected disabled Parent Node with only disabled leaves would show as not selected, and the
next gesture would remove it from the model. `useTree` finds these Nodes one time for each
build of `items`, not on each selection change.

**A disabled Parent Node in a Range passes the change down.** `canChangeState` accepts it
under a Cascade, so a Range reaches the enabled leaves below it, as a click on its ancestor
does. Its own Value does not change. A click on it still does nothing, because `activate` and
`toggleSelected` check `canSelect` first.

**One function makes the next model.** `nextValues` in `useTree` serves both modes, so
`setNodes` in `useTreeSelection` has one write path and does not know about a Cascade. Without
a Cascade, it adds or removes the Values of the targets. Under a Cascade, it applies the
gesture to the enabled leaves below each target, derives the Parent Nodes again, and writes
every selected Node in tree order. A Value that matches no Node stays at the end, because a
filtered `items` must not clear the selection. The Tree writes only on a gesture.

**A Partly Selected Node changes to either state.** `selectionState` has three values in both
modes. `setNodes` keeps a target whose state differs from the new state, and `partly` differs
from both. A click sets it to selected, because `isSelected` is false for it.

## Expansion is grid rows, and the list is cut only during the transition

The children animate from `grid-template-rows: 0fr` to `1fr`. The list has `overflow: hidden`
only in the `enter-active` and `leave-active` classes. The list of an Expanded Parent Node
does not cut the focus outline of its rows. Vue removes the children after the leave
transition, so a collapsed Parent Node has no rows in the document, and Typeahead and Tab
cannot reach them.

The list has `min-width: 0`. A grid item is never narrower than its content by default, so
without it a long Label in a nested row makes the row wider than the Tree, and the label does
not truncate.

## Children on demand

The decision and its options are in
[ADR-0020](../../../../docs/adr/0020-tree-owns-the-loading-state.md). This section is about how
the Tree does it.

**An Unloaded Parent Node is a Parent Node with an empty `children`.** `useTree` sets
`unloaded` on it. Every rule for an empty Parent Node then applies without a new case: it has
`aria-expanded`, ArrowRight on it does nothing when it is Expanded, and a Cascade counts it as
a leaf.

**A watch on the Expanded Keys starts a load, not the gestures.** `useTreeLoading` watches the
Expanded Unloaded Parent Nodes and loads each Key that was not in the list before. So
`v-model:expanded`, `*` and the initial value load too, and no gesture needs its own call.
Only a Key that enters the list loads: a load that wrote no children leaves the Key in the
list, and a rebuild of `items` does not load it again until the Node collapses and expands.

A Key also enters the list when an Expanded Node becomes an Unloaded Parent Node, or first
appears in `items`, after a change of `items`. It then loads with no gesture. This is a
choice: the Node is Expanded, so it must show its children.

**The watch starts after mount.** In a server render, `loadChildren` would run on the server,
and the client would call it again. The first client render would also show `aria-busy`,
which the server HTML does not have. After mount, the server and the first client render
agree, and only the client loads.

**The "write `[]`" warning waits one render.** A consumer that replaces `items` in a parent
reaches the Tree at the next render, so a check right after the promise would warn by mistake.

**The loading Keys are a reactive Set.** Vue tracks `has` for each Key, and a row reads its own
Key into a boolean computed, so a load runs and re-renders only its own row.

**A collapsed Node that still loads keeps the spinner and `aria-busy`.** A collapse does not
cancel the load, so the Node still loads. The spinner tells the user why the children appear
when the Node expands again, and `aria-busy` tells a screen reader the same.

**An expanded Parent Node with no children renders no `group`.** An empty `role="group"` tells
a screen reader that a list is there. This holds for an empty Parent Node too.

**A load that settles after the Tree unmounts changes nothing.** `useTreeLoading` keeps a
flag that `onScopeDispose` clears.

## Moves

The decision and its options are in
[ADR-0021](../../../../docs/adr/0021-tree-reports-a-move-and-the-consumer-changes-the-items.md).
This section is about how the Tree does it. The rules that need no DOM are in `treeMove.ts`, and
`useTreeMove.ts` runs the pointer and the keyboard.

**One Drop Target model for the pointer and the keyboard.** Both produce a `{ node, position }`,
and the same rules refuse it. The keyboard steps through a list of every Drop Target over the
Visible Nodes. The list has each place between two rows one time: "before" only for a first
child, because "before" any other Node is "after" its previous sibling. Below an Expanded Parent
Node row, the place is "before" its first child.

**Below a last child, the level is a choice.** One place on the screen is "after" the child and
"after" each ancestor that is also a last child. The pointer picks the deepest of them whose row
starts at or before the pointer, with no hysteresis: the indented line shows the level the
pointer picked. react-aria switches level after 10 px of horizontal movement, which is harder to
predict. The keyboard steps through the levels from the innermost outwards.

**The Move is held as Keys.** The Moved Nodes and the Drop Target survive a new build of
`items`, such as a load that ends during a hover. A Move whose Moved Node leaves `items` has no
meaning, so it cancels.

**A Drop Target on a Moved Node, or below one, is refused in every position.** With Selected
Nodes A and C, "after A" has no place once A leaves its place. A single Node dropped next to
itself changes nothing anyway, and `placementOf` returns `null` for it.

**"On" an Unloaded Parent Node is refused.** A consumer that writes the Moved Nodes into its
Item makes a children array with only those Nodes, and the other children never load. The hover
expansion loads it, and "on" is a Drop Target when the children arrive.

**The root takes the drag events.** A row element maps to its Key through a `WeakMap` that
`registerRow` fills. Between rows, in the padding of a group, the row is the one whose box holds
the pointer. Below the last row, the root cancels `dragover`, because the browser sends `drop`
only to a target that cancels it; `base/dnd` DESIGN.md has the same rule.

**The indicator is on the `li`.** "After" an Expanded Parent Node is below its children, at its
own level, and the `li` holds the row and the children. The row keeps the attribute, and the
CSS reads it with `:has()`. The Moved Nodes stay in the layout and dim, so that no row moves
under the pointer.

**The keyboard Move keeps focus on the Focused Node.** A focus move to the Drop Target would
make the Drop Target the Focused Node, and the Tree would leave the Move on the next arrow key.
The live region tells a screen reader where the Nodes go. `Ctrl+X` does nothing in a browser
when no text is selected or edited, and it is the cut of a file manager.

**A keyboard Move starts at the place of the Nodes.** There is no Drop Target until an arrow
key chooses one, so `Ctrl+X` and then Enter changes nothing, as react-aria and a file manager
do. The arrow keys skip a Drop Target that leaves every Moved Node at its place, so that each
step changes where the Nodes go. The pointer shows such a target, because the pointer can rest
there, and a drop on it emits nothing.

**ArrowLeft does not collapse a Parent Node above a Moved Node.** The Focused Node is a Moved
Node, or below one when a Selected Node above it moves it too. A collapse above it removes its
row, and focus then leaves the Move. The rule holds for a Moved Node that is already hidden too,
so that it stays one rule.

**A keyboard step keeps its place.** A collapse from the Expander or from `v-model:expanded`,
or a new build of `items`, can take the Drop Target out of the list that the arrow keys step
through. The Tree then clears the Drop Target, so that Enter does not drop at a place the list
no longer has, and keeps its Key as the step anchor. The next step starts at the anchor, or at
its nearest ancestor that is a Visible Node. At the start of a Move, the anchor is the Focused
Node. When the anchor leaves `items`, a Moved Node takes its place.

**A hover expansion asks `canDrop` first.** A Parent Node that refuses the Moved Nodes "on" it
does not open. An Unloaded Parent Node has no "on" until it loads, so only `canDrop` decides
for it. Its hover band is the same middle as "on" of a loaded Parent Node (`ON_EDGE`), although
its row splits in half into before and after. The Tree asks `canDrop` one time for each hover. A
new build of `items` ends the hover, so that the next `dragover` asks again.

**A Drop Target whose Node leaves `items` is cleared.** The pointer or an arrow key chooses the
next one. A later build that brings the Key back does not bring the Drop Target back.

**A pointer Move needs the browser's native drag.** It reuses `useDragAutoScroll` on the scroll
parent of the Tree and `suspendScrollAnchoring`, because a hover expansion changes the height
of the list during the drag.

## Known limitations

- **Screen readers are not tested.** The roles and attributes follow APG. How NVDA, JAWS and
  VoiceOver announce a treeitem whose group is a sibling is not verified.
- **No virtual mode.** Every Visible Node is in the document. `useVirtualRows` in
  `base/listbox` can render a flat list of fixed-height rows, and the row attributes are
  already explicit. The template would have to render the Visible Nodes flat, with the
  indentation and the guide lines drawn from `level`.
- **Focus is lost when `items` becomes empty.** The Tree has no row left to focus, and its
  root is not focusable, so focus goes to `<body>`.
- **Space does not reach Typeahead.** `useListNavigation` keeps Space for activation, so a
  Label with a space cannot be matched past the space. `Select` and `Menu` have the same rule.
- **A load cannot be cancelled.** `loadChildren` receives no `AbortSignal`, so a collapse or an
  unmount does not stop the request. The Tree ignores the result after an unmount.
- **Touch is not tested.** A pointer Move uses the native drag of the browser, which some mobile
  browsers start after a long press. The keyboard Move does not depend on the pointer.
- **No drag-image slot and no handle.** One Moved Node uses the image of its row from the browser,
  and more use a built-in chip. Every row that can move is a drag source.
- **The real drag is covered by Playwright only.** `tests/playwright/e2e/tree-move.spec.ts`
  covers the hover expansion and a drop. jsdom has no layout and no native drag, so `Tree.spec.ts`
  gives each row a box and sends synthetic drag events.

## Out of scope

- **A Move between components.** A drag from another Tree, a `DragList` or the desktop is not
  a Move. The Drop Target model can take one later.
- **Site navigation.** Use nested lists of links. They are each a tab stop, and a Tree is not.
