---
status: accepted
---

# The Transfer List Reorders through a built-in handle, not a slot

`reorderable` lets the user Reorder the Chosen List. Each row gets a handle at its end. A drag
on the handle moves the row through `DragList`, and a click on it opens the Reorder menu. `Alt`
and an arrow move the Active Option. Every Reorder writes `v-model`, which keeps the order of
the Chosen List (ADR-0024).

```vue
<TransferList v-model="visibleColumnIds" :items="columns" item-value="id" item-label="label" reorderable />
```

## Considered options

- **A slot where the consumer renders `DragList`.** Rejected. The `#item` slot renders inside a
  `role="option"`, between the checkbox and the row button, and `DragList` must own the element
  of the list and of each row. The slot would have to replace the whole Listbox. Each consumer
  would then build the Active Option, the checks, the Shift range and the Virtual List again.
- **A built-in prop.** Chosen. The order is the component's own model, so the component owns
  each change to it, and it can promise a way to Reorder without a drag.

## Decisions

- **Only the Chosen List Reorders.** The Available List keeps `items` order (ADR-0024).
- **A drag starts only on the handle.** A click on the rest of the row checks it or Transfers
  it, as before.
- **The handle opens the Reorder menu.** WCAG 2.5.7 asks for a way to do each drag with one
  pointer and no drag. The menu gives it to every row, also in `click` mode, where a click on
  the row Transfers it.
- **A drag moves one row.** `DragList` drags one item. A move of the Checked Items as a group
  would need a change to `DragList`.
- **A Locked Item can Reorder.** A Lock keeps an Item in its list. It does not fix its position.
- **No Reorder while the search or a List Filter hides an Item.** A row could pass hidden rows,
  and the user could not see where it lands.
- **The drag lives in `Listbox`.** The Listbox renders the rows and the Virtual List, so it
  renders them through `DragList` when the host asks for it. Every host of the Listbox then
  imports `DragList`.

## Cost of reversal

Low. The model does not change. A slot could replace the prop, and only the consumers that set
`reorderable` would change.
