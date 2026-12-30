---
status: accepted
---

# Select uses aria-activedescendant, not roving tabindex

`base/select` decouples visual focus from DOM focus: while the popup is open, DOM focus
stays on a single element (the trigger, or the search input when `searchable`), each option
carries a derived id, and the focused element points at the Active Option via
`aria-activedescendant`. Highlighting is a CSS class, never `:focus`.

We chose this because Select must support an in-popup search field, and a text input only
receives typed characters while it holds DOM focus — yet arrow keys must still move the
highlight through the list. Roving tabindex cannot satisfy both at once, so it would have
forced a second keyboard model that activates whenever a search field is present, and every
keyboard behaviour would have to be implemented twice.

## Consequences

- Options must be `role="option"` elements, **not** `<Button>`. Nested interactive elements
  inside a listbox option are invalid and will be "fixed" by anyone who doesn't know this
  was deliberate.
- Each option needs a unique DOM id, derived as `` `${id}-opt-${index}` `` from the Select's
  `id` (defaulting to `useId()`, which is SSR-safe) and the option's position. The id does not
  use the Key: a consumer-supplied Key can collide after it is made safe for an id.
  `composables/list/useOptionList.ts` holds the reasoning.
- Scrolling the Active Option into view is our job. The browser will not do it, because
  nothing is focused.
- `Dropdown`'s own keyboard handling (its `ArrowDown` branch) is a competing roving-tabindex
  model and must not run over a Select. This is why Select hosts its popup on a bare `Popover`
  rather than on `Dropdown` — see
  [ADR-0013](0013-popover-mechanism-is-separate-from-dropdown.md).
- A Virtual List is possible, and `virtual` is that option: the highlight is state, so an
  Option that leaves the document on a scroll cannot take focus with it. See
  [`base/listbox/DESIGN.md`](../../app/components/base/listbox/DESIGN.md).
