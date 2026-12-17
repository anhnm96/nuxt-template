---
status: accepted
---

# The Transfer List's model is the Chosen Keys, in display order

A Transfer List takes one `items` array, and `v-model` holds the Keys of the Chosen Items, in
the order the Chosen List shows them. The Available List is not stored: it is every Item whose
Key is not in the model, in `items` order. A Transfer appends the arriving Keys to the end of
the model, in `items` order among themselves; a Transfer back removes them.

```vue
<TransferList v-model="visibleColumnIds" :items="columns" item-value="id" item-label="label" />
```

## Considered options

- **Two arrays the consumer owns, `left` and `right`, as PrimeVue's PickList has.** Rejected.
  An Item can then sit in both lists or in neither, and every consumer must keep the two in
  step. The common consumer, a column picker, wants one list of ids anyway.
- **The Chosen Keys in `items` order.** Rejected. A column picker needs the order the user
  built, and reordering the Chosen List later would need a second piece of state.
- **The Chosen Keys in model order.** Chosen. `items` stays the only source of membership and
  identity, as it is for Select.

## Decisions

- **Unresolved Values stay in the model.** A Key with no Item (a saved column that no longer
  exists, Items still loading) is not drawn and not counted, and no Transfer removes it.
- **A Key that the model holds twice is one Chosen Item.** The Chosen List shows it once, at
  its first place. A Reorder writes the model with the Key once, because the list has only one
  place for it to keep.
- **Locked Items never move.** They stay in whichever list the model puts them.

## Cost of reversal

High. Consumers bind `v-model` to stored settings in this shape. A change to two arrays, or to
`items` order, changes what every consumer saves.
