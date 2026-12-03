---
status: accepted
---

# Splitter Panels are child components that register in document order

A Splitter is three components: `SplitterGroup`, `SplitterPanel` and `SplitterHandle`. The
consumer writes the Panels and the handles in order inside the group. Each Panel holds its own
limits as props. Each Panel and each handle registers with the group, and the group keeps the
registry in document order.

```vue
<SplitterGroup>
  <SplitterPanel :default-size="25" collapsible>Navigation</SplitterPanel>
  <SplitterHandle aria-label="Navigation" />
  <SplitterPanel>Content</SplitterPanel>
</SplitterGroup>
```

A handle controls the Panel before it and the Panel after it. Its index is the number of
registered Panels before it in the document, less one. The Layout is a `number[]` in the order
of the Panels in the document.

## Considered options

- **An `items` prop with a slot per Panel, as Nuxt UI's `USplitter` has.** The order is the
  array's, the group renders every handle, and nothing registers. It was the first API. It was
  replaced because a Panel's limits were data far from its content, and a call site with three
  Panels read as three slot names and an array. A handle could not take its own props, so a
  handle could not be left out, locked alone, or named at the call site.
- **Child components that register in mount order, or by an `order` prop.** The Panel
  components that the Splitter replaces registered in mount order, and never unregistered. A
  Panel behind a `v-if` mounted late, registered last, and went out of step with its handles.
  reka-ui sorts by an `order` prop, which the consumer must keep right by hand.
- **Child components that register in document order.** Chosen. Setup runs in document order
  for a static template, so the registry is right on the server and on the first render. A
  Panel or a handle that mounts after the group registers on mount, and
  `compareDocumentPosition` puts it in its place. A keyed `v-for` can move entries without a
  mount, so the group sorts the registry again after each render, and each size moves with its
  Panel. An entry unregisters when it unmounts.

## Consequences

- A Panel is a component with its own props, events and slot. A nested Splitter is a
  `SplitterGroup` inside a `SplitterPanel`. Each group registers only its own children.
- The consumer places the handles. A handle that is not between two Panels is inert.
- A component that resizes other things, such as table columns, can use the same registry
  shape and the arithmetic in `app/utils/splitterLayout.ts`.
- Vue can run the group's watchers between two registrations. The group therefore takes every
  Layout before it mounts as a first Layout, and fits the Layout once more on mount. See
  "First Layout" in the component's `DESIGN.md`.

## Cost of reversal

Medium. Every call site changes shape. The size arithmetic in `app/utils/splitterLayout.ts`
takes arrays and needs no change, and `useSplitter` takes the Panels as a getter.
