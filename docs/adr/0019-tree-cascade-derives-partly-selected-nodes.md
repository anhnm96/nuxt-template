---
status: accepted
---

# A Tree Cascade derives Partly Selected Nodes from the selection

A multiple Tree can cascade: a selection change on a Parent Node also applies to the Nodes
below it, and a Parent Node shows the state of the Nodes below it. A Parent Node with some of
those Nodes selected is a Partly Selected Node, and its checkbox is indeterminate.

```vue
<Tree v-model="selected" multiple checkboxes cascade :items="items" aria-label="Files" />
```

[ADR-0018](./0018-tree-checkbox-is-a-view-of-the-selection.md) applies under a Cascade too:
there is one state and one `v-model`, and the checkbox is a view of it.

## Considered options

- **A Checked state, as PrimeVue has.** PrimeVue v4 adds `selectionMode="checkbox"`, and its
  model is `{ [key]: { checked, partialChecked } }`. The consumer then holds the partly
  selected state and must keep it consistent. ADR-0018 already rejected a second state.
- **A derived Partly Selected state.** Chosen. The model stays `Value[]`, as `Select` has it.
  The Tree derives the state of each Parent Node from the leaves below it, and never stores it.

## Decisions

- **The leaves are the truth.** A Parent Node is selected when every enabled leaf below it is
  selected, and partly selected when some leaf below it is selected. An empty Parent Node, and
  a Parent Node with no enabled leaf below it, count as leaves: their own Value carries their
  state. A disabled leaf keeps its state: a Cascade does not change it, and it does not stop
  its parent from being selected. A disabled Parent Node does not stop a Cascade, from a click
  on its ancestor or from a Range.
- **`selectParents` chooses what the model holds.** With `true`, the model holds every
  selected Node. With `false`, it holds the leaves only, and a Parent Node still shows a state.
- **The Tree reads a Parent Node in the model as its whole subtree.** `[parentValue]` selects
  every enabled leaf below that Parent Node. The Tree writes the model only on a gesture, never
  on mount and never on a change of `items`. A Value that matches no Node stays in the model.
- **`aria-checked`, not `aria-selected`.** `aria-selected` has no `mixed` value, so a Partly
  Selected Node would be announced as "not selected". Under a Cascade, rows use
  `aria-checked` with `true`, `false` or `mixed`, and never `aria-selected`. APG allows either
  attribute on a multi-select tree, but not both on one treeitem.
- **Every gesture cascades:** a click, Enter and Space, the checkbox, `toggleSelected` and a
  Range. The prerequisites are the ones of `checkboxes`: `multiple`, `selectionBehavior:
  'toggle'` and `v-model`. A Cascade does not require `checkboxes`.

## Consequences

The announcement of a row changes from "selected" to "checked" when `cascade` is on. ADR-0018
warned about this cost, and this ADR accepts it, because only `aria-checked` can state a
Partly Selected Node.

The model can differ from what the rows show until the next gesture, when the consumer gives a
Parent Node without its leaves. The rows show the derived state, and the next write
normalises the model.

## Cost of reversal

Medium. Removing `cascade` removes a prop, and consumers that read the model keep working. A
consumer that styles `[aria-checked]` or reads `partlySelected` must change.
