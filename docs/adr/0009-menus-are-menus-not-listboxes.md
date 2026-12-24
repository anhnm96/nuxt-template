---
status: accepted
---

# Menus are menus, not listboxes

Command popovers and one-of-N property popovers are built as `role="menu"` with roving
`tabindex` and real DOM focus. They are not built on `base/select`'s listbox. A standalone
`role="listbox"` component is for a consumer that genuinely owns a value. The first one is the
column picker of the inquiry list, which holds the columns it shows, and `Listbox` in
`base/listbox/` exists for it.

We examined the eight popover lists in `Tiptap.vue` and `InsertTableToolbar.vue`, plus the
`ContextMenu` in `pages/group.vue`. Three are pure commands. Five report a value the editor
owns — font family, font size, alignment, ordered-list style, unordered-list style — and
apply it on activation; the list never stores it. `role="listbox"` promises that the widget
owns the value, so `aria-selected` on those rows is a false claim to a screen reader. The
correct role is `menuitemradio` with `aria-checked`. None of these call sites owns a value, so
none of them is a listbox.

## Considered options

- **Reuse `SelectPopup`** — the shape PrimeVue ships. Rejected: it conflates two ARIA
  widgets. A call site shows the mismatch when it binds `:model-value` one-way and hangs the
  real behaviour off a `@click` inside the `#option` slot.
- **One component with a `role` mode prop** — rejected: the two focus models cannot coexist.
  `aria-activedescendant` parks DOM focus outside the list (ADR-0001); roving `tabindex` puts
  it on the item. A mode prop branches every keyboard handler. ADR-0003 accepted a
  mode prop on Select only because the modes differ by five conditionals.
- **Build both widgets at the same time** — rejected: a standalone listbox had no consumer then
  to keep it honest. `base/select/DESIGN.md` sets the rule that call sites fix the ceiling.
  `Listbox` was built when the column picker needed it. It has the `item*` props and the modes of
  `Select`, so a screen can change from one to the other, and it can Reorder (ADR-0025). Two features
  are ahead of their call sites, and only the playground uses them now. One is Reorder, because the
  cells of the inquiry table have a fixed order. The other is `filterFn`, which is the same prop as in
  `Select`. It leaves out what no call site needs yet, such as `loadMore`.

## Consequences

- The repo has three navigable widgets across two focus models, each with a record.
  [ADR-0001](0001-select-uses-aria-activedescendant.md) governs the listbox, in a popup and in
  the page;
  [ADR-0005](0005-calendar-uses-roving-tabindex.md) governs the calendar grid; this ADR
  governs the menu. Neither model is the house default, and ADR-0005 already set the test:
  virtual focus exists to protect a competing text input, and a menu has none.
- ADR-0005 anticipated this component in as many words: a menu "has no competing input to
  protect and keeps `Dropdown`'s default". `Menu` is therefore content a `Dropdown` holds,
  where `Select` and `DatePicker` host their popups on a bare `Popover` instead
  ([ADR-0013](0013-popover-mechanism-is-separate-from-dropdown.md)). It does not depend on
  that default either: `Dropdown` moves focus into the Popover only from its `ArrowDown`
  branch, so a Menu opened by a click would keep focus on the trigger and — the Popover being
  teleported — never see a keystroke. A Menu takes focus itself when it mounts inside a
  Host, which is the APG menu-button contract.
- `Dropdown`'s blanket `aria-haspopup="true"` announces a menu, which is correct here for
  free. A Host that is not a menu renders a bare `Popover`, which adds no ARIA.
- What `Menu` and `Select` share is the navigation *algorithm*, not a data model: next/prev,
  Home/End, Page, seek-past-disabled, and typeahead. `Menu` reads its items from the DOM;
  `Select` reads them from the `items` array. A shared composable owns the algorithm only.
- Disabled-skipping over a linear list is `seekEnabled` in `composables/useListNavigation.ts`,
  which the listbox, the menu and `app/components/base/tab/TabList.vue` share. `calendar/utils.ts`'s
  `nextEnabledIndex` is **not** a second copy and does not fold in: it steps a 2D grid and
  *refuses* a step that leaves the panel, where this one clamps into range and then seeks
  outwards. Two algorithms, not one written twice.
- `Menu` wraps at the ends and `Select` clamps. Both follow their own APG pattern. Calendar
  broke the same rule first, for its own reason (ADR-0005), so "clamp, don't wrap" is a
  listbox rule rather than a repo rule.
- `Menu` owns no positioning. `Dropdown` hosts it where a trigger exists; a Tooltip-shaped
  `ContextMenu` hosts it where only a point exists.
- Because roving `tabindex` gives real focus, the browser scrolls the Focused Item into view
  and no id scheme is needed. The two problems ADR-0001 accepted for the listbox do not
  arise here.
