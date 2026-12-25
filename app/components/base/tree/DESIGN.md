# Tree — design

Why this component is built the way it is. For how to *use* it (props, slots, keyboard) see
[README.md](./README.md). Terms in Title Case are in [CONTEXT.md](../../../../CONTEXT.md),
section Tree.

## Before you change the Tree

Several defects of this component gave no error while all specs passed. Find your change here first.

| You change | What breaks with no error | Read |
| --- | --- | --- |
| A field of `TreeNode` | A row keeps the old value if `build` in `useTree.ts` does not compare the field | [A Node stays the same object](#a-node-stays-the-same-object) |
| How `useTree` reads an Item, an accessor or a parent | A row of a Tree with a `shallowRef` keeps an old value. A repeated Key can stop the page. The build can take much longer | [A Node stays the same object](#a-node-stays-the-same-object) |
| When the Tree moves focus | Focus leaves a control in a row, or a field in the `empty` slot. An effect that calls `focus` takes focus back from the user | The JSDoc in `useTreeFocus.ts` |
| A state that rows read | Each arrow key renders every row if a row reads the state without a boolean computed of its own | [A row is a component](#a-row-is-a-component) |
| A write to `modelValue` or `expanded` | The first of two writes in one tick is lost | [Two writes in one tick](#two-writes-in-one-tick) |
| What a key does | A button or a field in a row does not work. A spec that sends only `click` does not show it | [Who owns a key](#who-owns-a-key) |
| The markup or the indentation of a row | Only one of the two modes is correct, because a nested Tree and a virtual Tree have different markup. A pointer Move finds another level if the indentation does not come from `LEVEL_INDENT` | [Virtual mode](#virtual-mode) |
| An expansion that the Tree must scroll to | The expand animation moves the row out of view | [Methods for the page](#methods-for-the-page) |

Then check the change:

- **A change of focus or of the build:** compare it with the old version on random input, because the cases that
  broke had no spec. [tests/README.md](../../../../tests/README.md#compare-a-refactor-with-the-old-version) has the
  steps, with a Tree as the example.
- **A key, a drag, a scroll or an animation:** run it in a browser. The page is `/playground/tree`, and the e2e
  specs are `tree-move` and `tree-virtual`.
- **A change of a shared composable:** also run the specs of the other components that use it:
  - `useOptionList.ts`: `Select`, `Listbox`, `Autocomplete` and `TransferList`
  - `useOptionSelection`: `Select` and `Listbox`
  - `useVirtualListScroll`: the same components as `useOptionList.ts`
  - `useListNavigation`: `Menu` and `TabList`
- **A change of `useTree` or `TreeRow`:** run `tests/bench.mjs` with a virtual Tree of 100,000 Nodes. Measure one
  time with a `ref` and one time with a `shallowRef`.

## The Tree roves real DOM focus

The Tree has no text input. The reason that made `Select` use `aria-activedescendant`
([ADR-0001](../../../../docs/adr/0001-select-uses-aria-activedescendant.md)) is a search
field that must keep focus, and it does not apply here. The Tree follows `Calendar`
([ADR-0005](../../../../docs/adr/0005-calendar-uses-roving-tabindex.md)) and `Menu`: one row
has `tabindex="0"`, and the arrow keys move real focus.

The movement and the Typeahead come from `useListNavigation`, over the Visible Nodes. Each
`NavigableEntry` is passed as enabled, because APG keeps a disabled treeitem focusable. Right,
Left, `*`, Enter and Space are Tree keys, and `useTreeKeyboard` handles them before
`useListNavigation` sees the event. It also keeps `PageUp` and `PageDown` from
`useListNavigation`: APG defines no page keys for a tree, so the browser uses them to scroll.

`useTreeFocus.ts` holds the focus, and `useTreeKeyboard.ts` holds the keys. `Tree.vue` holds the
clicks, and connects the parts.

`focusedPath` holds the Keys of the Focused Node and of its ancestors, so the ancestors stay known
after its Item leaves `items`. One computed, `focused`, resolves it to the
current Visible Node or its nearest ancestor that is a Visible Node, and every reader uses that. A Node
that still exists counts with the ancestors that it has now, because it can have another parent. When the two
differ while the Tree has focus, a watcher moves focus to `focused`. Without this, focus goes to
`<body>` when the row leaves the document. The watcher also runs on each change of `items`, because an
ancestor can move while the Focused Node stays the same object.

On `focusout` to outside the Tree, `focusedPath` is cleared. Focus that returns to the Tree
then enters at the Selected Node, as APG specifies, and not at the last Node the user left. APG says
that focus enters at the first Node when none is selected. The Tree enters at the last Focused Node
instead: in a long Tree without `v-model`, a user would otherwise lose the place on each visit to a
toolbar. `lastFocusedPath` keeps the Keys for that.

### Who owns a key

The root listens to `keydown`, so it also sees the keys of a control in a row. A Tree that takes
them all breaks the control: Enter on a "Pin" button would select the Node, because the canceled
`keydown` never becomes a click, and a rename field would start a Typeahead. So a key from a row or
from the root belongs to the Tree, and a key from any other element goes through `isKeyOfControl`.

- **A button keeps Enter, Space and the characters.** It has no use for the arrow keys, Home and
  End, so they still move over the Nodes. Typeahead does not start from a button, because Space is
  part of Typeahead and must press the button.
- **A field keeps every key,** because the arrow keys move its caret or its value.
- **A canceled key is already used.** A control with its own arrow keys, such as a `Select`,
  cancels them, so the Tree needs no list of widgets.

The row listens to `focusin` and not to `focus`, so that a control in a row makes that row the
Focused Node. An arrow key then starts from the row that the user sees. A control that takes focus
ends a keyboard Move, because Escape and Enter no longer belong to the Move there.

In a right-to-left Tree, the indentation goes to the left, so `useTreeKeyboard` swaps ArrowRight and
ArrowLeft before any rule reads them (`logicalKey`). The keyboard Move receives the swapped key
too. `useTreeMove` already reads the direction for the pointer.

### `activate` is one event for a click and for Enter

An event for the click alone made an action, such as a navigation, work only with the pointer
(WCAG 2.1.1). So the Tree has one event for the two gestures that mean "do the main thing with this
Node". Space, the checkbox, and any gesture with Ctrl or Shift mean "change the selection", so they do
not fire it. A handler can then act without a check of the modifiers. The cost is that a consumer
cannot cancel these gestures.

A disabled Node does not fire it. Its row has `aria-disabled`, and a row that says "disabled" and still
opens a page contradicts itself. A disabled Parent Node still expands, because the user can read what
is below it.

`onRowClick` ignores a click that a control in the row canceled, as `onKeydown` ignores a canceled
key. A `NuxtLink` cancels its click and navigates, and `activate` would navigate a second time.

## The row is the treeitem, not the `li`

APG puts `role="treeitem"` on the `li` and the child `group` inside it. The accessible name of
such a treeitem is computed from its content, which includes the Labels of every descendant.
Here the `li` is `role="none"`, the row is the treeitem, and the `group` is a sibling of the
row.

The cost is that the browser cannot compute the level and the position from the nesting, so
each row sets `aria-level`, `aria-posinset` and `aria-setsize`. Virtual mode needs the same
attributes, because its flat rows have no nesting at all.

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

## Two writes in one tick

`defineModel` returns the old value until the parent renders. A gesture reads the model, changes a
copy and writes it, so a second write in the same tick started from the old value and lost the
first. A consumer button that calls two slot actions met this, and so did two loads that failed
together: one Node stayed Expanded with no children.

`useSameTickModel` returns the last write until the parent answers. The parent still decides: when
it refuses a write, the model wins again before the watchers of the Tree run, so a refused
expansion starts no load. A store of its own would give the Tree a second source of the state.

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

### A Node stays the same object

`node` is a prop of `TreeRow`, so a new Node object renders its row again and calls its slots. The Tree
builds from all of `items` on each change. When every change made every Node again, one new child in a
Tree of 2,040 rows called the label slot 2,041 times. So the build compares each Item with the Node that
had its Key at the same place, and keeps that Node when nothing in it changed. One new child among 50
now calls the slot 52 times: the child, its 50 siblings, whose `setSize` changes, and the parent.

**Siblings share a reference to their parent.** A Node that held its parent object would change with every
ancestor, and each ancestor changes with every Node below it: one change would again change the whole Tree.
So a Node holds a `ParentRef` that all its siblings share, and `parent` is a getter that reads it. When a
change makes a Parent Node again, the build writes the new Node into the reference of its children. The
getter reads the build first, so it is reactive: a slot that shows `node.parent.label` renders a new label.
Such a slot renders again after every change of `items`.

Two simpler forms do not work:

- **A lookup of the parent by its Key.** When a Key repeats on an ancestor, the lookup finds the Node itself,
  and each walk to the root never ends. A duplicate Key is a mistake of the consumer, but it must not stop
  the page.
- **A field on each child that the build writes.** The children exist before their parent, and a write to
  each of 101,000 Nodes made the first build about 30 ms longer.

A Node from before a change, such as one in a `move` payload, keeps the reference to the parent that it
had. The Focused Node and the Anchor Node are not stored as Nodes, but as a list of Keys (`KeyPath`). An
old Node would keep other old Nodes in memory, and `currentPath` gives a list the ancestors of today.

**Only a Node of a reactive Item stays the same.** A slot reads the Item itself. When it reads a field
of a reactive Item, Vue renders the slot again after a change of the field. In a `shallowRef`, the
consumer can change `item.size` in place and replace the root array, as the README says. The Node has no
`size` to compare, so its row would show the old value with no error. So such a Tree makes every Node
again on each change. A large one is virtual, and renders only a few rows.

**What it costs.** With 101,000 Nodes in a production build, the first build of reactive Items takes about
130 ms, and a later change about 90 ms. That is 10% and 15% less than a build that makes every Node again.
For other Items, the build takes 5 to 11 ms, and there is no difference. Five rules keep it fast:

- The build reads the accessors from a copy. `Tree.vue` gives its `props`, and a read through that proxy for
  each Item made the build of non-reactive Items about five times as long.
- `BuiltNode` is a class. An object literal with a getter takes about 30 times as long to make.
- The build compares the fields before it makes a Node, so a Node that stays the same costs no new object.
- Only a Node at the same place among its siblings can stay the same, so the build compares with that one
  Node. It needs the map of all the Keys only for a Parent Node that is new or has another place.
- `isReactive` is slow on a proxy. A reactive list gives each Item as a proxy, so the build compares the
  Item with the raw list instead. After a build with no reactive Item, it does not read the last Nodes.

## Selection gestures

`useTreeSelection.ts` holds the Selection Behavior, the Anchor Node and the Range. Like
`useTree.ts`, it does not read focus. Each gesture gives it the Node that had focus before the
gesture, so the rules can be tested without the DOM.

**The Anchor Node is a list of Keys,** as `focusedPath` is. A hidden Anchor Node becomes its nearest
Visible ancestor, and it comes back when its Parent Node expands again. When a gesture reads it after a
change of `items`, it takes the ancestors that the Node has now. A removed Node keeps the last ones. A
watcher on the build would see each change of the ancestors, but it would build the Key map on
every `items` change, also in a Tree that never selects.

**A change of the model from outside removes the Anchor Node.** The user cannot see it. After a
page clears the selection, a Range from the old Anchor Node would look random. Each gesture keeps a
copy of the Values, and the next Shift gesture compares it with the model. No watcher does this: it
would compare the whole selection on each change, also in a Tree that never makes a Range. When the
Values differ, the Keys decide, because a parent can answer with copies of the Items. A change of
`items` alone does not count.

**A click reads focus at `pointerdown`.** The browser moves focus to the row before `click`, so
at `click` the Focused Node is always the clicked row. The Tree stores the Key of the Focused Node at
`pointerdown`, and a Shift+click without an Anchor Node uses it.

**Under toggle, a Range follows its target, not APG.** APG says Shift+Space "selects" a
contiguous run. Here every Node of the Range takes the new state of the target, as in Gmail,
so a Shift+click can also clear a run. Shift+Arrow is a walk: the new Focused Node takes the
state that the last gesture gave the Anchor Node. A Range that takes the new state of the target on
each step would flip the whole run on every key. A walk back towards the Anchor Node undoes
nothing, so the run does not shrink. Under replace, each Shift+Arrow computes the Range again, and
it does shrink.

**A walk from a Node that no gesture chose selects.** Without an Anchor Node, the Focused Node is
the fallback. The user did not choose its state, so a walk that copied it would clear Nodes for no
visible reason. `Listbox` selects on Shift+Arrow too, and in both, a walk back to the start selects
the start. The same rule holds for an Anchor Node that cannot be selected, and for an ancestor that
stands for a hidden Anchor Node.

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
does. Its own Value does not change. A click on it still does nothing, because `press` and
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
`v-model:expanded` and its initial value load too, and no gesture needs its own call.
Only a Key that enters the list loads: a load that wrote no children leaves the Key in the
list, and a rebuild of `items` does not load it again until the Node collapses and expands.

**`*` and `expandAll` skip the Unloaded Parent Nodes.** Each of them would otherwise start a load for
every such Node: one key press on a level of 200 Nodes would send 200 requests. The user can still
load each Node on its own.

A Key also enters the list when an Expanded Node becomes an Unloaded Parent Node, or first
appears in `items`, after a change of `items`. It then loads with no gesture. This is a
choice: the Node is Expanded, so it must show its children.

**The watch starts after mount.** In a server render, `loadChildren` would run on the server,
and the client would call it again. The first client render would also show `aria-busy`,
which the server HTML does not have. After mount, the server and the first client render
agree, and only the client loads.

**The "write `[]`" warning waits one render.** A consumer that replaces `items` in a parent
reaches the Tree at the next render, so a check right after the promise would warn by mistake.

**The running loads are a shallow reactive Map from Key to `AbortController`.** Vue tracks `has`
for each Key, and a row reads its own Key into a boolean computed, so a load runs and re-renders
only its own row. The Map is shallow, so that a settled load can compare its raw controller with
the entry.

**A collapsed Node that still loads keeps the spinner and `aria-busy`.** A collapse does not
cancel the load, so the Node still loads. The spinner tells the user why the children appear
when the Node expands again, and `aria-busy` tells a screen reader the same.

**An expanded Parent Node with no children renders no `group`.** An empty `role="group"` tells
a screen reader that a list is there. This holds for an empty Parent Node too.

**A load that settles after the Tree unmounts changes nothing.** `onScopeDispose` aborts every
load, and a load whose signal aborted does not collapse its Node or mark it as failed. The same
holds for a load whose Node leaves `items`. A rebuild that keeps the Key keeps the load.

**A settled load clears only its own entry.** After an abort, a new load of the same Key can
start before the old promise settles. Each load keeps its `AbortController`, and the `finally`
of the old load leaves the new entry alone.

**The failed state lasts until the next load.** The Node collapses after a failure, so without a
mark the user sees a Parent Node that expands and collapses again. A warning icon replaces the icon
of the Expander. The next load clears it, and so does a rebuild in which the Node is no longer an
Unloaded Parent Node.

**The live region announces the loads.** Only the Tree knows the row, so the consumer cannot say
which one failed. The region is always in the document: a screen reader may not read a region that
arrives together with its text. A new text replaces the one before it, so the Tree makes few texts:

- **A slow load.** 500 ms after a load starts, one text names every new load that still runs. The
  wait does not begin again when another load starts or ends, so short loads cannot silence a slow
  one. A load is announced one time. The text leaves the region after the last load.
- **A failed load.** Loads that fail within 100 ms make one text, because without a network every
  load of a level fails. A new load waits another 500 ms after this text.

**ArrowRight waits for the children of a loading Node.** The Node is Expanded with no children
yet, so a second ArrowRight finds no first child. `useTreeKeyboard` keeps the step in `pendingStep`,
and moves focus to the first child when it arrives. The step waits while the Node is still
unloaded after the promise settles, because a consumer that replaces `items` in a parent reaches
the Tree one render later. A focus move, a collapse, or a load with no children cancels it, so
that the step never takes focus from a place that the user chose.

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

**The Tree stops the Escape that cancels a Move.** A Popover or a dialog around the Tree listens in
the bubble phase, and would close on the same key.

**The texts are whole sentences in the locale files.** A sentence that the code builds from parts
fixes the word order, and Japanese puts the position after the Node.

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

**`moveNodes` is a Move that starts and ends in one call.** It fills the same state as a drag and calls
the same `commit`, so no rule exists twice. It moves all the Nodes or none, because the caller named
them; a drag of a selection leaves out the Nodes that cannot move, because the user did not name
each of them. It announces the result, because its user sees no drop at the pointer. Then the
Tree reveals the first Moved Node: a target of `moveNodes` can be inside a collapsed Parent Node.

**`moveNodes` does not touch a Move of the user.** It returns `false` while one runs, because the user
would lose the Move for a reason that the page does not show.

**A second `moveNodes` waits for the new `items`.** A page that replaces the array gives it to the Tree at
the next render. A Move before that would count its index from the old places, and the Nodes would land
in a wrong order with no error. So `moveNodes` returns `false` when the build is still the one that the
last `move` event came from, and warns in development.

**After a Move, the Tree expands only the new place.** The consumer can save the Move first, or refuse it.
The first Moved Node is then at its old place, and an expansion there would show a Parent Node that the
user had collapsed. The Tree compares the build from before the event with the present one.

**The root names the key of a Move, and not each row.** Nothing else on the page says that `Ctrl+X`
starts one. A description on each row would be read after each arrow key. `Listbox` names its reorder
keys on the list for the same reason.

**A pointer Move needs the browser's native drag.** It reuses `useDragAutoScroll` on the scroll
parent of the Tree and `suspendScrollAnchoring`, because a hover expansion changes the height
of the list during the drag.

## Methods for the page

A page that reveals a Node needs the ancestors of the Node, the answer of the parent and, in virtual
mode, a scroll position for a row that is not rendered. Only the Tree has all three, so it exposes
`reveal`. `focus`, `expandAll`, `collapseAll` and `moveNodes` are exposed for the same reason: each
needs something that the page cannot read. The selection has no method, because `v-model` already
writes it.

**A template ref and not a controller object.** The consumer could create a controller and pass it as a
prop. A template ref is the way that Vue has for this, and a controller would need its own life cycle.
Vue gives a generic component no useful instance type, so `Tree.vue` exports `TreeExposed`.

**`reveal` waits for the parent, and has no animation.** The parent holds `expanded` and can refuse the
change, so `reveal` reads the Visible Nodes again after the render. The expand animation starts at a
height of 0. The Tree would scroll to a row that is still inside that height, and the animation would
then move the row out of view. This starts with the call and not with the expansion of the ancestors, so
that it also covers a Node that the same handler expands, such as the target of a drop "on" it. A row
reads `isRevealing` in the render that expands it. It is not reactive, because a reactive flag would
render every Parent Node two times.

**`collapseAll` also removes the Keys without a Node.** A Node that is not loaded yet would otherwise
arrive Expanded after the user collapsed everything.

## Search

`searchQuery` narrows the Visible Nodes. Terms in Title Case are defined in CONTEXT.md: Search
Query, Matching Node, Expanded.

### The Tree searches, and the consumer renders the field

The consumer could narrow `items` and pass a smaller Tree. That breaks three things that need
the whole Tree: a Cascade computes the state of a Parent Node from the children it sees, a Move
computes the index of a drop from the siblings it sees, and the ancestors of a match must be
written into `expanded` and are then mixed with the user's own expansion. So the Tree searches
its own Nodes, and `filterFn` has the shape of the one in `Select`.

The Tree renders no search field. A text field inside `role="tree"` is not a treeitem, and the
Tree would need rules for focus between the field and the rows, and for Typeahead. The consumer
puts the field before the Tree and keeps the Tree one widget.

### Strict, with a way into a matching Parent Node

A search shows the Matching Nodes and their ancestors, as react-arborist does. PrimeVue's
default, `lenient`, also shows every Node below a matching Parent Node, so a short query in a
large Tree shows thousands of rows.

Strict hides the children of a Matching Node that has no Matching Node below it, and its
Expander would then show nothing. So such a Node starts collapsed, and when it expands it shows
all its children. A Matching Node with a Matching Node below it stays strict. This applies to
the Nodes as they are now: when such a Node loads children and one of them matches, it shows only
that child.

### A separate expansion

The ancestors of the Matching Nodes start Expanded. The user can collapse and expand Nodes, and
`useTree` keeps these changes apart (`searchToggles`) and discards them at each change of the
Search Query, also a return to an earlier one. A new Search Query starts again from the
ancestors, and a blank one shows `expanded` again. `useTreeLoading` reads the expansion from
`useTree`, so a Node that the user expands during a search loads its children too. The end of a
search compares the expansion with the one from before the search, and not with the search
expansion. A Node whose load wrote no children then does not load again, and a Node that entered
`expanded` during the search loads.

A search writes `expanded` in one case: a load fails. A load that started before the search
keeps its Node in `expanded`. Without the write, the end of the search would expand the Node
again, and it would load again without a user action (ADR-0020).

### What a search does not hide

A Cascade, the model and `firstSelected` use every Node, so a Selected Node that a search hides
stays selected, and a Cascade still reaches it. A Cascade over only the Matching Nodes would make
the state of a Parent Node disagree with its data. Keyboard navigation, Typeahead and a Range
already use the Visible Nodes, so they need no change.

### No Move

A Drop Position is chosen between rows on the screen. With Nodes hidden, "after Node X" can put
the Moved Nodes before a sibling that the user does not see. So `canDrag` is false during a
search, as react-arborist refuses a drop during one. A search that starts during a keyboard Move
cancels it, because Enter would drop at such a position.

### No Matching Nodes, and the count

With no Visible Nodes, no row has `tabindex="0"`, and Tab would go past the Tree. The root then
takes `tabindex="0"` and renders the `empty` slot, and focus that a search leaves without a row
goes to the root. An empty `items` gets the same root and slot, because it has the same problem.
The Tree announces no count, because the search field belongs to the consumer. It exposes `matchCount`,
because the consumer would otherwise run `filterFn` over every Node a second time.

## Virtual mode

`virtual` makes the Tree a Virtual List: only the Rendered Rows are in the document. The target is
a Tree of about 100,000 Nodes whose Items are all in memory. `useVirtualTreeRows.ts` chooses the
Rendered Rows. Terms in Title Case are defined in CONTEXT.md.

### It is opt-in, and its rows are flat

A nested `ul role="group"` cannot render a slice of the Visible Nodes: the rows of one slice
belong to many groups, each inside the `li` of its parent. So a virtual Tree renders the Visible
Nodes as one flat list, and `TreeRow` does not render children. The indentation and the guide
lines come from `--tree-level` on the `li`, with the same offsets as a nested `tree-group`: both read
`--tree-indent`.

The cost is the expand animation, which needs the children inside one element. A Tree without
`virtual` keeps the nested markup and the animation, so a small Tree loses nothing.

### One fixed height

Every row has the height `rowHeight`, and the row of the Visible Node at index `i` is at
`i × rowHeight`. The scrollbar has its final length from the first render, a jump to a far Node
(`End`, Typeahead) is exact, and the row under the pointer is a division. Measured heights would
change the scrollbar while rows are measured, and the test DOM cannot cover them. See also
"Fixed heights" in `base/listbox/DESIGN.md`.

The rows are absolutely positioned, and the `::before` of the root has the height of all rows.
`ListboxView` uses spacers before and after its rows. A spacer cannot put a Kept Row far from the
others at its own position; an absolute row needs only its index.

### The Focused Node keeps its row

The Tree roves real DOM focus. A row that scrolls out of view and leaves the document would take
focus to `<body>`. So the row of the Focused Node is a Kept Row: it stays in the document at its
own position, wherever the view is.

The row with `tabindex="0"` is a Kept Row too. While focus is outside the Tree, the tab stop is
the first Selected Node, else the last Focused Node, else the first Visible Node, and its row can be
far from the view. Without that row, no row would have `tabindex="0"`, and Tab would go past the Tree.

`aria-activedescendant` is the other answer, and `Select` uses it (ADR-0001). It would give a
virtual Tree a second focus model: the focus on the root, a style for the active row, and a
branch at each place that focuses a row today. A Kept Row is one more index in the set of
Rendered Rows, and every focus rule stays as it is.

A key that focuses a Node whose row is not rendered first scrolls the smallest distance from the
layout. The row takes focus when it mounts (`pendingFocusKey`), so no timing is assumed. Until
then DOM focus stays on the row of the previous Focused Node, so the Tree keeps that row too
(`focusHolderKey`). Otherwise a long jump, such as `End`, would remove the row that has focus,
and `focusout` would end a keyboard Move.

### Moves

The row that started a pointer Move is a Kept Row until `dragend`, also after a drop, because a
browser can stop the drag events of a source that leaves the document.

`useTreeMove` reads the rows through a `TreeRowLayout` (`rowLayout.ts`). A nested Tree reads
the boxes from the document, and finds the row under the pointer with a binary search. A virtual
Tree computes the boxes from the layout, because the row under the pointer, and the rows of its
ancestors that `pointerTarget` reads, can be rows that are not rendered. Its row under the
pointer is a division.

The line of a Drop Target is on the `li` in a nested Tree, so that "after" an Expanded Parent
Node is below its children. Flat rows have no such `li`. A virtual Tree draws one
`.tree-drop-line` below the last descendant of the Node that is a Visible Node, at its level. The rows and the
line get only `--tree-index` and `--tree-level`; `tree.css` computes their places from
`--tree-row-height` and `--tree-indent`. The Tree sets both. `LEVEL_INDENT` gives `--tree-indent` and
the boxes that a pointer Move reads, so that the Move reads the level that the user sees. Each row at or
below a Moved Node dims on its own (`data-dimmed`), because no `li` holds the rows of a subtree.

### Shared with ListboxView

`composables/useVirtualListScroll.ts` reads the scroll position and the view height, and
scrolls to a Row. The Tree always uses its smallest scroll. It also gives the range of the
Rows near the view, in whole Rows, with the overscan: `VIRTUAL_LIST_OVERSCAN`, or
`:virtual="{ overscan }"`. A scroll of less than one Row does not change the range, so it does
not build the Rendered Rows again.
`ListboxView` adds its Groups on top, and the Tree adds Kept Rows.

### The model is not incremental

`useTree` reads every Item when `items` changes, and walks the Visible Nodes when a
Node expands. It keeps the Nodes that did not change (see "A Node stays the same object"), but it still
visits all of them. In the playground, with 101,000 Nodes in headless Chromium, the build and the
first render take about 400 ms, expanding every Parent Node takes about 25 ms, and a jump to any
scroll position renders in the next frame with about 22 rows in the document. The DOM was the
cost, so the model stays simple.

## Known limitations

- **Screen readers are not tested.** The roles and attributes follow APG. How NVDA, JAWS and
  VoiceOver announce a treeitem whose group is a sibling is not verified.
- **Virtual mode shows only the Rendered Rows to the browser.** The find in page of the browser
  and the browse mode of a screen reader do not see the other rows.
- **Virtual mode has no expand animation, and every row has one height.** See "Virtual mode".
- **Virtual mode ignores the padding of the Tree.** The rows are placed from its padding edge.
- **A virtual Tree has a maximum length.** Browsers limit the height of an element; Firefox
  limits it to about 17.9 million pixels, which is about 640,000 rows of 28px.
- **A search does not load children.** Only loaded Nodes can be Matching Nodes.
- **The first letter of a search is slow in a very large Tree.** With 101,000 Nodes, it takes about 100 ms in a
  production build without layout. A later letter takes about 35 ms. `foldText` empties its cache when it holds
  more than 50,000 texts. A Tree with more Labels folds many of them again in each search.
- **Forced colors have no rule.** The colors of the user replace the background and the text color of a Selected
  Node, so only its font weight shows the selection. No component of the app has such a rule.
- **A collapse does not abort a load.** Only an unmount, or a Node that leaves `items`, aborts
  it. See "Children on demand".
- **Touch is not tested.** A pointer Move uses the native drag of the browser, which some mobile
  browsers start after a long press. The keyboard Move does not depend on the pointer.
- **No drag-image slot and no handle.** One Moved Node uses the image of its row from the browser,
  and more use a built-in chip. Every row that can move is a drag source.
- **The real drag is covered by Playwright only.** `tests/playwright/e2e/tree-move.spec.ts`
  covers the hover expansion and a drop, and `tree-virtual.spec.ts` covers a drop and the Kept
  Row of the drag source in a virtual Tree. jsdom has no layout and no native drag, so
  `Tree.spec.ts` gives each row a box and sends synthetic drag events.

## Out of scope

- **A Move between components.** A drag from another Tree, a `DragList` or the desktop is not
  a Move. The Drop Target model can take one later.
- **Site navigation.** Use nested lists of links. They are each a tab stop, and a Tree is not.
