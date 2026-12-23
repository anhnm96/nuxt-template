---
status: accepted
---

# The Transfer List and the Listbox Reorder through a built-in handle, not a slot

`reorderable` lets the user Reorder the Chosen List of a `TransferList`, or a `Listbox`. Each row gets
a handle at its end. A drag on the handle moves the row through `DragList`, and a click on it opens
the Reorder menu. `Alt` and an arrow move the Active Option. A Reorder of a `TransferList` writes
`v-model`, which keeps the order of the Chosen List (ADR-0024). A Reorder of a `Listbox` writes
`v-model:items`, because its `v-model` is the selection.

```vue
<TransferList v-model="visibleColumnIds" :items="columns" item-value="id" item-label="label" reorderable />

<Listbox v-model="shownIds" v-model:items="columns" item-value="id" item-label="label" multiple reorderable />
```

## Considered options

- **A slot where the consumer renders `DragList`.** Rejected. The `#item` slot renders inside a
  `role="option"`, between the checkbox and the row button, and `DragList` must own the element
  of the list and of each row. The slot would have to replace the whole `ListboxView`. Each consumer
  would then build the Active Option, the checks, the Shift range and the Virtual List again.
- **A built-in prop.** Chosen. The component writes each change of the order, so it can promise a way
  to Reorder without a drag.

## Decisions

- **In a `TransferList`, only the Chosen List Reorders.** The Available List keeps `items` order
  (ADR-0024).
- **Both components share the code.** `useListboxReorder`, the handle and the menu are in
  `base/listbox/`, so a user learns one way.
- **A `Listbox` with Groups does not Reorder.** A move to another Group would change the Item.
- **A drag starts only on the handle.** A click on the rest of the row checks it or Transfers
  it, as before.
- **The handle opens the Reorder menu.** WCAG 2.5.7 asks for a way to do each drag with one
  pointer and no drag. The menu gives it to every row, also in `click` mode, where a click on
  the row Transfers it.
- **A drag moves one row.** `DragList` drags one item. A move of the Checked Items as a group
  would need a change to `DragList`.
- **A Locked Item can Reorder, and so can a disabled Option of a `Listbox`.** A Lock keeps an Item in
  its list, and `itemDisabled` keeps its selection. Neither fixes its position.
- **No Reorder while the list does not show every row in its order.** The search or a List Filter can
  hide an Item, and a `filterFn` can rank the Options. The user could not see where a row lands.
- **The drag lives beside `ListboxView`, in `ListboxReorderRows`.** The view renders the Virtual List,
  and draws the rows that can Reorder with this component. It loads the component, and with it
  `DragList`, for the first list that needs it.

## Cost of reversal

Low. The models do not change. A slot could replace the prop, and only the consumers that set
`reorderable` would change.
