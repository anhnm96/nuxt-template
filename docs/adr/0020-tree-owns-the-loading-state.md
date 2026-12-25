---
status: accepted
---

# The Tree owns the loading state of an Unloaded Parent Node

A Tree can load the children of a Parent Node when it expands. The consumer marks the Item with
`itemHasChildren` and gives `loadChildren`, a function that returns a promise. The Tree calls
it, shows that the Node loads until the promise settles, and the consumer writes the children
into the Item in `items`.

```vue
<Tree :items="items" item-has-children="hasChildren" :load-children="loadChildren" aria-label="Files" />
```

## Considered options

- **The consumer owns the loading flag, as PrimeVue has.** PrimeVue v4 emits `node-expand`, and
  the handler sets `node.loading = true`, fetches, writes the children and sets the flag back.
  The flag is in the consumer's data, and a handler that fails or forgets to clear it leaves a
  spinner that never stops.
- **The Tree owns the loading flag.** Chosen. The loading state is view state, as focus is. The
  Tree keeps the Keys of the loads that have not settled, so a load cannot stay shown after its
  promise settles.

In both options, `items` stays the only source of the data. The Tree never stores children.

## Decisions

- **The Expanded state starts a load, from any source.** A click, a key, `toggleExpanded` and
  `v-model:expanded` all start it. One Key has at most one load at a time. A collapse does not
  cancel a load.
- **An action on many Nodes does not start a load.** The `*` key and `expandAll` skip the Unloaded
  Parent Nodes, because one action must not send a request for each Node of a level.
- **The Node expands at once.** The row has `aria-busy="true"` and the Expander shows a spinner
  until the promise settles, so the user and a screen reader know that something happens.
- **A rejection collapses the Node.** It stays an Unloaded Parent Node, so the next expansion
  loads again. The Tree marks the Node as failed until then (`loadFailed`, `[data-load-failed]`),
  with a warning icon in the row and a text in its live region.
- **The Tree announces that a load failed, and the consumer reports why.** Only the Tree knows the
  row, and only `loadChildren` knows the error. The consumer reports the error from there.
- **The Tree announces a slow load too.** Its live region names the loads that still run after
  500 ms, so that a fast load is not announced.
- **The Tree aborts a load that has nothing to write into.** `loadChildren` receives an
  `AbortSignal`, which aborts when the Tree unmounts or the Node leaves `items`. A collapse does
  not abort it, because the children then show at the next expansion. An aborted load is not a
  failure.
- **`itemHasChildren` marks the Node,** not the difference between `null` and `undefined`
  children. JSON APIs often leave out an empty field, and `undefined` keeps its meaning: a Leaf
  Node.

## Cost of reversal

Medium. A move to a consumer flag adds an `itemLoading` accessor, and every consumer must set
and clear it. A consumer that writes its children from `loadChildren` keeps working.
