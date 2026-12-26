# Accordion

Sections that open and close together. One section is open at a time, unless `multiple` is set. For one
section on its own, use [Collapsible](../collapsible/README.md).

```vue
<template>
  <Accordion v-model:expanded="expanded">
    <AccordionItem value="shipping">
      <CollapsibleHeader>Shipping</CollapsibleHeader>
      <CollapsibleContent>Orders arrive in five to seven days.</CollapsibleContent>
    </AccordionItem>
  </Accordion>
</template>
```

## Parts

| Component | What it does |
| --- | --- |
| `Accordion` | Owns which items are open. |
| `AccordionItem` | One section. It must be inside an `Accordion`. |

The header and the content of an item are
[`CollapsibleHeader` and `CollapsibleContent`](../collapsible/README.md#api). That file also covers
controls beside the header, the keyboard and focus.

## Open items

`v-model:expanded` is an array of the `value` of each open item. With no `update:expanded` listener,
`expanded` sets the first state and `Accordion` then keeps the state itself.

With `multiple` off, set `collapsible` to `false` to keep one item open. The header of the open item
then has `aria-disabled="true"`. It does not open an item at first: put a value in `expanded`.

## API

### `Accordion`

| Prop | Type | Default | What it does |
| --- | --- | --- | --- |
| `expanded` | `Key[]` | `[]` | The open items. Use `v-model:expanded`. |
| `multiple` | `boolean` | `false` | Lets several items be open. |
| `collapsible` | `boolean` | `true` | Lets the open item close when `multiple` is off. |
| `disabled` | `boolean` | `false` | Disables every item. |
| `level` | `HeadingLevel` | `3` | The heading level of each header. `level` on a header replaces it. |

| Event | Payload | When |
| --- | --- | --- |
| `update:expanded` | `Key[]` | The user opens or closes an item. |

| Slot | Props | Content |
| --- | --- | --- |
| `default` | — | The items. |

### `AccordionItem`

| Prop | Type | Default | What it does |
| --- | --- | --- | --- |
| `value` | `Key` | a generated id | Identifies the item in `expanded`. |
| `disabled` | `boolean` | `false` | Disables this item. |

| Slot | Props | Content |
| --- | --- | --- |
| `default` | `open` | The header and the content. |

## Accessibility

Each header button is in a heading. Set `level` to fit the headings around the accordion.

The content of an open item is a region landmark with the header as its name. With `multiple` it is not,
because many open regions make the list of landmarks too long.

## Styling

A border separates the items. It is in
[accordion.css](../../../assets/css/components/accordion.css). `data-slot` hooks: `accordion` and
`accordion-item`. An item has `data-state="open"` or `"closed"`, and `data-disabled` when disabled.
