---
status: accepted
---

# Autocomplete is a separate component, and carries a Value and a Query

`Autocomplete` is its own component under `base/autocomplete`, with its own composable. It is
not a mode of `Select`. It exposes two models — `v-model` for the Value and `v-model:query`
for the Query — and neither narrows the other's type.

[ADR-0003](0003-select-handles-both-modes-in-one-component.md) keeps both selection modes in
one `Select`, so this goes the other way for a component that looks adjacent. The reason is
one that ADR-0003 names itself.

## Why ADR-0003 does not extend to this

ADR-0003 holds two *selection modes* that share one invariant. CONTEXT.md states it under
**Item**: the `items` array is the single source of truth for option membership and identity.
Single and multiple differ in how many Options the model holds, never in where a Value may
come from. That shared invariant is what makes five conditionals cheaper than two wrappers.

A Freeform Autocomplete breaks the invariant. Its value may be text that corresponds to no
Item, has no Key, and that `keyOfValue` can never resolve. There is no selection mode here to
merge — the two components disagree about what a Value *is*.

Four behaviours of `useSelect` are contradicted rather than extended, which is the practical
form the same disagreement takes:

| `useSelect` | Autocomplete needs |
| --- | --- |
| `query` is internal and resets on close | `query` is the input's visible text, modelled, and survives close |
| `Delete`/`Backspace` on the closed Trigger clear the selection | those keys edit text; the shortcut is unavailable |
| opens positioned on `selected-or-first` | typing must leave no Active Option |
| a list that loses its Active Option activates the first Option | an empty Active Option must be allowed to persist |

Turning each off would mean four props whose only job is to disable a decision Select's own
`DESIGN.md` argues for. That is how a deep module becomes a settings bag.

## Two models, not one

The alternatives considered for what `v-model` carries in Freeform:

- **A `string`** — the input *is* the value. One truth, but a pick loses the Key, and
  `itemValue` becomes meaningless in half the component's configurations.
- **`Value | string`** — undiscriminable. `item-value="code"` makes both members strings, so a
  consumer cannot tell a pick from a typed word.
- **A tagged union** — correct, and every call site pays a `.kind` check for a distinction most
  do not care about.
- **Two models** — chosen. `v-model` is always `Value | null`; `v-model:query` is always the
  text. Freeform reads as `modelValue ?? query`.

Two models can disagree: pick Japan, then delete a character, and the model says `jp` while the box
says `Japa`. So one rule says when the Value changes.

**The Value changes only when the user chooses an Option or empties the text.** Until then an edit is a
Dirty Query, and leaving the field puts the Label back with no event for `v-model`. In Freeform any
edit clears the Value, because the text is the value there and `modelValue ?? query` would otherwise
return the old one.

Everything else in the component is derived from it rather than decided separately:

- **Filtering.** Filter only while the Query is Dirty. Any other text is an echo of the selection, not
  a search, so the list shows every Option — which is what makes a filled field browsable. The
  component keeps a flag for the edit. The rule `query === someLabel` cannot replace it: a user who
  types a full Label by hand is still searching.
- **Abandon.** It puts the Label back. The Value never left, so there is nothing to restore in the
  model.
- **`Enter`.** A form does not submit a Dirty Query, except in Freeform. It would send a Value that the
  text does not describe.
- **No conditional model type.** `freeform` does not narrow `v-model`, so the `M & boolean`
  trap ADR-0003 documents does not arise here, and no second `select-types.vue` is needed to
  guard against it.

The cost is that the model and the text differ during an edit. That lasts only while the focus is in
the field, because every exit runs Abandon.

## What misled us

The first version kept a stricter invariant: `modelValue` is non-null *if and only if* `query` is
exactly the Label of the Selected Option. Any keystroke that broke the equality set the Value to null,
and Abandon wrote the old Value back. "A model that never lies" looked worth two events for each
abandoned edit, and this ADR named them as the cost.

The count was right and the cost was wrong. A consumer acts on the first event. A city that depends on
a country is cleared by the `null`, and the `jp` that follows does not bring it back. One `Backspace`
and one `Tab` changed nothing in the country and lost the city.

The alternative that we rejected then was a different one: a Value that lags the text until blur. It
would report a *choice* late. This rule does not: a choice and a clear emit at once, and only an
abandoned edit is silent. The mistake was to judge a model by whether it matches the text at each
moment, and not by what a consumer does with each event.

## Consequences

- **`CONTEXT.md` has an Autocomplete section**: Query, Dirty Query, Last Commit, Abandon,
  Freeform.
- **Click-outside dismissal does not depend on how the popup opens.** An input Trigger must
  not toggle on click, and a click outside must still dismiss. `dismissOnClickOutside` is a
  plain boolean on `Popover` that defaults to `true`
  ([ADR-0017](0017-dropdown-opens-on-click-only.md)).
- **`Home` and `End` move the caret**, not the Active Option. An editable combobox cannot take
  them; `PageUp`/`PageDown` are the only keys that jump the list. This is a deliberate
  divergence from Select's keymap, not an oversight.

  _Amended 2026-12-02:_ on an Apple platform, ⌘+`ArrowUp`/`ArrowDown` also jump the list, and
  Ctrl+`P`/`N` move it one row, as in macOS lists that a text field controls. The caret keeps a
  way to each end: ⌘+`ArrowLeft`/`ArrowRight` move it there in a one-line field. ⌘+Shift+arrow
  still selects text, because the list does not take it.
- **`autoHighlight` defaults to `!freeform`**, and highlights only on a prefix match of the
  Label. Auto-highlighting in Freeform is how `Enter` commits a suggestion the user was
  ignoring; defaulting it off there removes the trap without removing the feature.
- **The option-list model is shared, the policy is not.** `composables/useOptionList.ts` owns
  accessor normalization, filtering, `groups`, `visibleOptions` and the Active Option with its
  `useListNavigation` wiring. `useSelect` and `useAutocomplete` both build on it and keep what
  makes them different: who owns the Query, when the popup may open, and the keymap. The seam
  falls on the glossary — Item through Visible Options and Active Option is shared; how a widget
  drives them is not. This is the cut [ADR-0009](0009-menus-are-menus-not-listboxes.md) already
  made one layer down, where `useListNavigation` owns the arithmetic and each host keeps its
  cursor.
- **`skipFilter` is the only policy hook `useOptionList` takes.** Both hosts pass
  `externalFilter` through it. An Autocomplete also gives the list an empty text while its Query is
  the echo of the selected Label, which keeps a filled field browsable. The shared module holds no
  opinion about either reason — it would become a settings bag the moment it did.

  There is no `minQueryLength` prop and no hook to suppress the Options below a threshold.
  The consumer who debounces a search already owns the minimum Query, so the component would
  hold a second copy of a number it cannot decide. See the Autocomplete's `DESIGN.md` —
  "Debouncing and the minimum Query belong to the consumer".
- **`search` is an event, beside `v-model:query`.** It fires only when the user changes the text, so a
  consumer with a server search does not have to tell a search from the echo of a Label.
- **The listbox view and the open protocol are shared too, on the same side of the seam.**
  `base/listbox/` draws the Groups, the Options and the empty and first-load states for both
  hosts. `composables/useListboxOpen.ts` holds where the Active Option starts when the popup
  opens and how it stays valid while the list changes. Neither holds policy. `ListboxView` takes
  what it draws as props, so an Autocomplete can pass a frozen view while it closes.
  `useListboxOpen` takes each host's answers as options: whether the popup may open, where an
  open that no key drove lands, and what replaces an Active Option that the list no longer
  holds. `useOptionList` still does not take `isOpen`.
- **The props and slots that they have in common are declared once**, in `base/listbox/props.ts`, and
  each component `extends` them. A shared description is not a shared mode: `multiple` is not in the
  part that an Autocomplete takes.
- **`playground/select-types.vue` and `playground/autocomplete-types.vue` guard the generics at
  real call sites.** The accessor types are declared once, in `composables/useOptionList.ts`,
  so both pages check the same inference through two different components. Their
  `@vue-expect-error` directives fail the build if the inference loosens.

## The lesson worth keeping

ADR-0003's merge is right because the two modes share an invariant. Reach for the same merge
when they do not, and the shared component spends its props disabling itself. Check what the
candidates disagree about before counting how much code they have in common.
