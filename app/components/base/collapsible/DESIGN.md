# Collapsible — design

Why this component is built the way it is. For how to *use* it, see [README.md](./README.md).

[Accordion](../accordion/README.md) uses the header and the content too, so a change here changes both.

## A context, not a wrapper

The header and the content read one context, `provideDisclosure` in `context.ts`. `Collapsible` and
`AccordionItem` both provide it. `AccordionItem` does not render a `Collapsible`: an accordion item can
be locked, has a heading and can be a region. A wrapper would need a public prop for each.

The context also decides those three, so the parts have no props for them. Only an accordion knows
whether many regions can be open at once. For the same reason there is no `AccordionHeader` or
`AccordionContent`: each would only forward slots and attributes to a part that already fits.

One component that is both an item and a standalone section was the first design. It chose its mode
from the presence of an `Accordion` above it, so a section inside an item joined that accordion.

## Attributes of the content go to the inner element

A closed section is `hidden="until-found"`, which keeps its box: only what is inside disappears. Padding
or a border on that box stays on screen, so `<CollapsibleContent class="p-4">` once left a 32px gap.
The outer element therefore takes nothing from the consumer.

The inner element is a flow root. A margin that leaves it would not be in the measured height, and the
page would jump by that margin at both ends of the animation.

The heading, not the button, has the `id` that labels a region. The button is its only content, so the
name is the same, and the consumer can set an `id` on the button.

## The height variable exists only while the height moves

CSS cannot run a transition to or from `auto` in all browsers, so `useCollapse` measures. It sets the
variable for the animation and removes it after. A closed section needs no height, because
`hidden` hides it, and an open one follows its content.

The content clips its overflow only while the height moves, under `data-animating`. A clip at rest
cuts the hover halo of a checkbox and a popup at the edge.

The watcher runs before the render. It reads the height on screen there, so a reversed animation goes
on from that height. It also moves focus there, before the content becomes `inert`.

## `hidden` is rendered, with `.attr`

The server HTML of a closed section is hidden and findable before hydration. The DOM property
`hidden` can turn `until-found` into `true`, so the template binds the attribute.

The browser removes `hidden` after `beforematch`, even when the parent refuses to open the section.
`reveal` writes it back in a later task. A microtask can run before the browser removes it.

A reveal skips the animation, also for a section that closes because of it. `revealing` is therefore a
fact about the page, in one variable of `useCollapse.ts`, and not state of a section. A browser without scroll anchoring would otherwise move the match off the screen.

`v-show` and `<Transition>` do not work here: they use `display: none`, which find in page cannot
search.

## Trade-offs to reconsider

Each choice below had a reasonable alternative. "Reconsider when" names the fact that would change the
answer. When it becomes true, decide again and update the section.

### The height is measured in JavaScript, not by `interpolate-size`

With `interpolate-size: allow-keywords`, CSS can run a transition to and from `auto`. That would remove
the measurement, the forced reflow and the height variable. `useCollapse` would still time `hidden`, move
focus and handle `beforematch`.

No stable Safari or Firefox supports it (caniuse, November 2026, 74% of use). Sections there would open
and close without an animation.

**Reconsider when** Safari and Firefox support it, or when no animation in those browsers is acceptable.

### The height is measured, not a grid row from `0fr` to `1fr`

[Tree](../tree/DESIGN.md#expansion-is-grid-rows-and-the-list-is-cut-only-during-the-transition) animates
its lists with a grid row and measures nothing. A grid row also follows content that grows during the
animation. The measured height does not: it shows the new height only at the end.

Here it would remove about 10 lines and add one element. The padding of the body stops the row at
the height of that padding, so the body needs a wrapper without padding. The code that times `hidden`, the
clip and `inert` stays the same. This was not tried in the component.

**Reconsider when** a section loads its content as it opens and the late jump is visible, or when Tree and
this component are to share one animation.

**Reconsider when** the platform adds a disabled state that find in page respects. A section that needs
none of the three can use `<details>` directly.

### An accordion with `multiple` has no regions

The accordion pattern of the APG makes `role="region"` optional, and warns against it when more than about
six panels can be open at once. The component does not count its items, so `multiple` turns regions off for
an accordion of three items too. The headings still give a screen reader user a way to each item.

**Reconsider when** a screen reader test shows that users need the regions in a short accordion. A prop on
`Accordion` is then better than a count: with a count, the landmarks would change as items are added.
