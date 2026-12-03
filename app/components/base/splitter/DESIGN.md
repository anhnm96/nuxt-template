# Splitter — design

Why this component is built the way it is. For how to *use* it — props, slots, keyboard — see
[README.md](./README.md).

The size arithmetic is in `app/utils/splitterLayout.ts`, with no DOM and no Vue. It is a port of
reka-ui's Splitter, which is itself a port of react-resizable-panels. `useSplitter.ts` holds the
state, the drag and the keyboard. `SplitterGroup.vue` owns that state and the registry of
Panels and handles. `SplitterPanel.vue` and `SplitterHandle.vue` render from it.

## The Layout is in percent, and flex carries it

Each Panel renders as `flex: <size> 1 0px`, where the size is its percentage. The browser
divides the space that is left after the handles, so a change of container size needs no code,
and a server render with a known Layout is already right.

Pixels are a unit of the input only. `resolveConstraints` converts pixel limits to percent with
the measured size, and `layoutForGroupSize` keeps a pixel Panel at its pixels when that size
changes. The cost is a measurement: a group with a pixel Panel has no Layout until it is
mounted, so it renders an approximation first (see `fallbackFlex` in `SplitterGroup.vue`).

The measured size is the root box less the handles. Padding on the root is not subtracted, and
the README says so. Summing the Panel boxes instead would be exact, but they have no size before
the first Layout.

## A drag works on a Draft Layout

`v-model:layout` changes when a drag ends, not on every move. During the drag, the Panels show
a Draft Layout, which is computed each move from the Layout at the start of the drag and the
total pointer distance. Three things follow:

- Rounding does not build up, because no move starts from the last move's result.
- Escape discards the Draft, and the model never saw it.
- `autoSaveId` writes once per change, not once per frame.

A consumer that needs live sizes reads them from the Panel slot's `size`, which follows the
Draft.

### `lazy` shows the Draft on the handle only

With `lazy`, the Panels show the committed Layout during the drag, and the Draft moves only the
dragged handle. `useSplitter`'s `dragOffset` is the distance, in pixels, from the handle's
committed place to its place in the Draft: the sum of the Draft before the handle less the
same sum of the committed Layout, times the group size. The legacy Panel components moved the
handle by the raw pointer distance, so it went past a limit and then jumped on release. The
Draft already holds the limits and the eased collapse, so the handle stops where the release
puts it, and needs no second calculation.

The release, Escape and the landing are the same code as without `lazy`. Only `shown` changes:
it is the committed Layout instead of the Draft. The Panels read it, and so do the handles' ARIA
values and `collapsed`, so all of them describe the committed Layout during a lazy drag.

## A collapsed Panel opens at the halfway point

`adjustLayout` snaps a collapsible Panel at the halfway point between `collapsedSize` and
`minSize`, in both directions. reka-ui does not do this when a collapsed Panel grows: the Panel
snaps to its minimum, the other side gives only the pointer distance, the total is no longer
100, and the result is thrown away. There, a collapsed Panel opens only after a drag of its full
minimum. `adjust` retries once with the size the Panel needs, so the other side gives exactly
that. If the other side cannot, the Panel stays collapsed. Do not remove the retry to "match
reka-ui": the tests in `splitterLayout.test.ts` under "collapse by pointer" fail without it.

A keyboard step does not use the halfway point, because a step smaller than half the minimum
would never pass it. One step collapses a Panel at its minimum, and opens a collapsed Panel at
its minimum. This is reka-ui's rule.

## The collapse eases, and the release commits the snap

The snap above is the result of a drag. What the Panels show during the drag comes from
`draftDrag`, after ui-sdk's "Collapse Past a Threshold" example: between `collapsedSize` and
`minSize`, the Panel follows the pointer, pulled toward the nearer of the two in proportion to
how close it is. The pull is 0 at the halfway point, so there is no jump when the pointer
crosses it, and 1 at the point.

The release commits `release`, which is `adjustLayout`'s snapped Layout. The ease is only a
picture, so the rules above decide every result, and a test of `adjustLayout` covers every
committed Layout. `draftDrag` shows the plain drag when the snapped Layout cannot reach the
point, so the picture never promises a landing that the release cannot give.

## Panels and handles register in document order

Each `SplitterPanel` and `SplitterHandle` registers with the group through `useSplitterEntry`
in `context.ts`, and unregisters when it unmounts. During the group's first render, an entry
registers in setup. Setup runs in document order for a static template, so the registry is in
order on the server and on the first render. An entry that mounts after the group, behind a
`v-if`, registers on mount instead. Its element then exists, so `compareDocumentPosition` puts
it in its place. A handle's index is the number of Panels before it in the registry, less one.
See [ADR-0022](../../../../docs/adr/0022-splitter-panels-register-in-document-order.md).

A keyed `v-for` moves entries without a mount, so the group sorts the registry again in
`onUpdated`. The Layout is by position, so `useSplitter` also keeps the key of each size, and
its `fit` moves each size to the new place of its key. Without that, a moved Panel would take
the size of the Panel that was there before.

The cost is one render of a late entry with no index: a late Panel shows its fallback `flex`,
and a late handle is inert. Both register in the same flush, before the browser paints. A moved
entry renders one time at its old index for the same reason.

### First Layout

The first Layout writes no model. The Panels register one at a time while the group renders,
and Vue can run the group's watchers between two registrations. A rule of "the first Layout is
the first one computed" therefore takes a Layout of one or two Panels as the first. So every
Layout before the group mounts is a first Layout, and the group fits the Layout once more in
`onMounted`, when every child has registered. The group's `onMounted` runs after its children's.

The Layout of that fit renders on the next tick. In a browser this is before the first paint.

## Drag plumbing

The drag uses `usePointerDrag` with `threshold`, `cancelOnEscape` and `batch: 'frame'`. The
handle calls `preventDefault` on the press, to stop text selection. That also stops the focus
that a press gives, so the handle focuses itself, with `focusVisible: false`. The pressed handle
owns the focus and the cursor, and `useSplitter`'s `startDrag` only takes the press, because
one press can drag handles of two groups.

The focus moves at the press. Everything else waits for `onStart`, when the pointer passes the
threshold: `draggedHandle`, `data-dragging`, the `dragging` event and the cursor. A click on a
handle therefore changes nothing on the page. During a drag:

- The Panels have `pointer-events: none`, so an iframe in a Panel cannot take the pointer.
- The resize cursor is set on `document.documentElement`, so it stays while the pointer is over
  other content. reka-ui injects a global stylesheet instead, which needs a CSP nonce.

## Crossing handles

A press where a row and a column of handles cross moves both, as in reka-ui. The handles are in
different groups: a group in a Panel of another group. reka-ui listens for every press on
`document.body`, finds every handle near the pointer, and compares stacking order so that a
press on a modal above a handle does not start a drag. That is about 500 lines.

Here, the press starts on a handle, as any drag does. The browser has then already found the
element under the pointer, so no stacking order is needed. `crossingHandles.ts` keeps every
mounted handle on the page. The pressed handle asks it for the handles of the other orientation
whose box, with `--splitter-hit-margin` on each side, contains the point. Each one starts a drag
in its own group with the same event. The groups know nothing of each other.

- Each drag captures the pointer on the pressed handle, because that is the event's
  `currentTarget`. Both drags listen on `window`, so both receive every move, and Escape and the
  release end both.
- Only the pressed handle takes the focus.
- The cursor is `move` during the drag, and on the pressed handle while the pointer is over a
  crossing (`data-crossing`).
- Only handles that cross at a right angle join. Two handles of the same orientation never move
  together.

## Known limitations

- **The size before a collapse is in percent.** See the README's Gotchas for the effect. A fix
  stores the size in the Panel's unit and converts it on `expand`.
- **A container resize during a drag is not followed.** The drag keeps the group size from its
  start until the release.
- **No constraint cursor.** reka-ui changes the cursor to `e-resize` and the like when the
  pointer passes a limit. Add it if it is missed.

## Out of scope

- **A press near a handle but not on it.** reka-ui starts a drag from any press within the
  hit margin of a handle, through other elements. Here, the press must land on the handle or
  on its `::before` hit area. An element above the hit area, such as one with a higher
  `z-index`, takes the press.
- **Resizable table columns.** Column widths come from `<col>` elements, not from flex, so the
  Splitter components cannot size them. A column resizer can reuse `usePointerDrag` and
  `adjustLayout` in `app/utils/splitterLayout.ts`.
