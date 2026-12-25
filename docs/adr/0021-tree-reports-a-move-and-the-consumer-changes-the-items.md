---
status: accepted
---

# The Tree reports a Move, and the consumer changes the Items

A Tree with `draggable` lets the user move Nodes with the pointer and the keyboard. On a drop,
the Tree emits `move` with the Moved Nodes, the Drop Target, the new parent and an index. The
consumer changes `items`. `moveTreeItems` does it for Items that hold their children in an
array.

```vue
<Tree :items="items" draggable aria-label="Files" @move="event => moveTreeItems(items, event)" />
```

## Considered options

- **The component changes the data, as PrimeVue has.** PrimeVue v4 builds a new value and emits
  `update:value`, and it also splices the array of the source in place. That works only when the
  component knows the shape of the data. This Tree reads Items through accessors, so
  `itemChildren` can be a function, and the Tree cannot write through it.
- **The consumer changes the data, as react-aria and react-arborist have.** Chosen. `items`
  stays the only source of the data, as it is for `loadChildren` (ADR-0020). The Tree owns only
  view state: the Moved Nodes and the Drop Target, while the Move runs.
- **Reuse `DragList` from `base/dnd`.** Rejected. Its landing spot has one axis and no "on" a
  Node, it changes its array in place, and an `immediate` reorder moves rows during the drag.
  The Tree has its own drag code, and reuses only `useDragAutoScroll` and
  `suspendScrollAnchoring`.

## Decisions

- **`index` counts the children after the Moved Nodes are removed.** The consumer removes the
  Items and inserts them at `index`, with no correction. react-arborist counts before the
  removal, and its consumers must correct the index when a Node moves down in its own parent.
- **A drop that changes no place emits nothing.** Every `move` is a real change.
- **"On" a Parent Node puts the Moved Nodes after its last child.** "Before" and "after" a child
  already give an exact place.
- **A Move never writes the model.** Values do not change, so the Selected Nodes stay selected.
- **`moveNodes` starts a Move from the page.** It uses the same rules and emits the same `move`, so a
  consumer writes one handler. A drag needs an alternative with a single pointer (WCAG 2.5.7). The
  Tree does not render one, because a menu in each row is a decision of the page. `TransferList`
  renders its own (ADR-0025), because it has a handle for it.
- **One Tree only.** A drag from another Tree, a `DragList` or the desktop is not a Move.

## Cost of reversal

High. Consumers write their `move` handlers against `parent` and `index`. A change to the
index rule moves their Nodes one place off with no error. A Tree that changes its data itself
needs a writer for each accessor, and a consumer that keeps its own data must stop doing so.
