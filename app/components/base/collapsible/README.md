# Collapsible

A header button that shows and hides one section. Use it for a section that opens and closes on its
own. For sections that open and close together, use [Accordion](../accordion/README.md).

This file is how to **use** it. For why it is built this way — the shared context, the height
animation, find in page — see [DESIGN.md](./DESIGN.md).

```vue
<template>
  <Collapsible v-model:open="open">
    <CollapsibleHeader>Filters</CollapsibleHeader>
    <CollapsibleContent>…</CollapsibleContent>
  </Collapsible>
</template>
```

## Parts

| Component | What it does |
| --- | --- |
| `Collapsible` | Owns the open state. |
| `CollapsibleHeader` | The button that opens and closes the section, with room for other controls beside it. |
| `CollapsibleContent` | The section that opens and closes. It stays mounted while closed. |

`CollapsibleHeader` and `CollapsibleContent` also work inside an `AccordionItem`.

## Open state

Bind `v-model:open` to own the state. With no `update:open` listener, `open` sets the first state and
`Collapsible` then keeps the state itself:

```html
<Collapsible open>
  <CollapsibleHeader>Europe</CollapsibleHeader>
  <CollapsibleContent>…</CollapsibleContent>
</Collapsible>
```

## Headings

Set `level` on the header to put its button in a heading of that level. Screen reader users then find
the section in the list of headings. With no `level` there is no heading, except inside an
`Accordion`, which gives every header a level.

```html
<CollapsibleHeader :level="3">Europe</CollapsibleHeader>
```

## Padding and layout

The header button has vertical padding, which also gives the space above the content. The content has
bottom padding only. A utility class replaces either one:

```html
<CollapsibleHeader class="py-3">Europe</CollapsibleHeader>
<CollapsibleContent class="flex gap-4 px-4 pb-0">…</CollapsibleContent>
```

Attributes of `CollapsibleContent`, such as `class`, go to an inner element.

## Controls beside the header

A button cannot hold another control. Put a checkbox or a menu button in the `leading` or `trailing`
slot. Both are outside the button and the heading, so give each control its own accessible name.

```html
<CollapsibleHeader>
  <template #leading>
    <input type="checkbox" aria-label="Select all of Europe">
  </template>
  Europe
</CollapsibleHeader>
```

## API

### `Collapsible`

| Prop | Type | Default | What it does |
| --- | --- | --- | --- |
| `open` | `boolean` | `false` | Whether the section is open. Use `v-model:open`. |
| `disabled` | `boolean` | `false` | Stops the header from opening or closing the section. The header stays focusable. |

| Event | Payload | When |
| --- | --- | --- |
| `update:open` | `boolean` | The user asks to open or close the section. |

| Slot | Props | Content |
| --- | --- | --- |
| `default` | `open` | The header and the content. |

### `CollapsibleHeader`

Attributes such as `class`, `id` and `aria-label` go to the button.

| Prop | Type | Default | What it does |
| --- | --- | --- | --- |
| `level` | `HeadingLevel` | the `level` of the `Accordion`, if any | Puts the button in a heading of this level, from 1 to 6. |
| `rowProps` | `PtSlot<HTMLAttributes>` | — | Attributes of the row that holds the button and the other controls. |

| Slot | Props | Content |
| --- | --- | --- |
| `default` | `open` | The title, inside the button. |
| `icon` | `open` | Replaces the chevron. |
| `custom` | `open` | Replaces all the content of the button, the title and the chevron too. |
| `leading` | `open` | Controls before the heading. |
| `trailing` | `open` | Controls after the heading. |

### `CollapsibleContent`

It has no props. Attributes go to the inner element, `collapsible-body`.

| Slot | Props | Content |
| --- | --- | --- |
| `default` | — | The section. |

## Keyboard

| Key | Action |
| --- | --- |
| `Enter`, `Space` | Opens or closes the section. |
| `Tab`, `Shift+Tab` | Moves through the headers and the controls of open sections. |

Arrow keys do nothing. The
[WAI-ARIA accordion pattern](https://www.w3.org/WAI/ARIA/apg/patterns/accordion/) lists none.

## Accessibility

- The button has `aria-expanded` and `aria-controls`. A disabled button has `aria-disabled="true"` and
  stays focusable.
- When the section closes around the focused element, focus moves to the header button.
- A closed section is `hidden="until-found"`. Find in page and a link to an element inside it open the
  section, in browsers that support the value. A disabled section stays fully hidden.
- The content is a region landmark, with the header as its name, only in an `Accordion` that keeps one
  item open. A page with many open sections would otherwise have too many landmarks.

## Styling

| Custom property | Default | What it does |
| --- | --- | --- |
| `--collapsible-content-height` | `auto` | The height of the content. The component sets it only while the height moves. |

The transition is in [collapsible.css](../../../assets/css/components/collapsible.css). It stops under
`prefers-reduced-motion: reduce`.

`data-slot` hooks: `collapsible`, `collapsible-header` (the row), `collapsible-trigger` (the button),
`collapsible-content` (the element that hides) and `collapsible-body` (the element inside it). The
root, the row, the button and the content have `data-state="open"` or `"closed"`. The root, the row and
the button have `data-disabled` when disabled.

## Gotchas

- The content stays mounted while closed. There is no prop that mounts it on the first open.
- Content that grows during the opening animation shows its new height only when the animation ends.
- `class` on `CollapsibleHeader` styles the button, not the row. Use `row-props` for the row.
