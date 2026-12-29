# Popover — design

Why the machinery is split this way. For how to *use* it, see [README.md](./README.md). For the
decision itself and the alternatives rejected, see
[ADR-0013](../../../../docs/adr/0013-popover-mechanism-is-separate-from-dropdown.md).

Three levels, each with one job:

| | Owns |
| --- | --- |
| `usePopover` | placement, the mount lifecycle, `Escape`, `Tab` out, click-outside, focus restore |
| `<Popover>` | the reference element, `--trigger-width`, the surface, the `Escape` wiring, the held key |
| `Dropdown` | the trigger merge: click, `aria-*`, `ArrowDown` |

`<Popover>` is used by `Dropdown`, `Select`, `Autocomplete`, `DatePicker` and `TimePicker`;
`ContextMenu` sits on `usePopover` directly because it anchors to a point and has no reference
element. That reach is the main design constraint, and it is wider than `Dropdown`'s was, so
the rule that governs this file is: **nothing enters `usePopover` that only one host wants.**

## Why `<Popover>` exists

Five Hosts were assembling the same five pieces by hand: the reference ref, `usePopover`,
`useElementSize` for `--trigger-width`, `PopoverSurface`, and a wrapper carrying
`@keydown="popover.handleEscape"`. That is about thirteen lines each, and one of them is a
correctness trap — a Host that forgets the keydown loses `Escape` from the trigger silently.

It merges nothing onto the reference, which is what keeps it from becoming `Dropdown` again.
It has no behaviour to switch off, so it cannot grow the opt-out props ADR-0013 deleted; every
prop it takes is a straight forward to `usePopover`.

`Dropdown` is built on it rather than beside it. Otherwise those five pieces would exist twice
and the duplication would simply have moved one layer up.

## The reference is read from the DOM

`<Popover>` takes `rootRef.firstElementChild`, not a `ref` on `Slot`.

A `ref` on `Slot` resolves to three different things. With plain markup it is the element;
with a component it is the component instance; and when `Slot` returns a fragment — which it
does as soon as the slot also holds a comment — it is a text anchor. Floating UI then receives
something with no `getBoundingClientRect` and throws *asynchronously*, so nothing fails loudly
and only the positioning is wrong. A single explanatory comment above `DatePicker`'s
`MaskedInput` was enough to trigger it.

The root is `display: contents` and the teleport leaves only comment anchors behind, so its
first element child is always the trigger. `onMounted` plus `onUpdated` keeps it current
through a consumer's `v-if`.

## The seam

`usePopover` never knows a Trigger exists.

It takes a *reference* — an element, a component, or a `VirtualElement` standing for a point.
That is the whole of its knowledge about the thing it belongs to, and it is what lets
`ContextMenu` pass a cursor point and `Dropdown` pass an element with no mode flag between
them.

Everything that needs a Trigger stays in `Dropdown`:

| In `usePopover` | In `Dropdown` |
| --- | --- |
| Floating placement, `autoUpdate`, the teleport | The click handler and the trigger's ARIA |
| The `isMounted` / `afterLeave` lifecycle | The `Slot` merge onto the consumer's element |
| `Escape`, `Tab` out, click-outside, focus capture and restore | `ArrowDown` roving focus |
| `--trigger-origin`, from the resolved placement | `--trigger-width`, which needs a measured Trigger |

Click-outside is in the mechanism, but only as a resolved boolean that defaults to `true`. The
mechanism never derives it from how the Popover opens. That would be the Trigger pattern's
policy, and an option that only some hosts could apply would be the first crack in the rule
above.

## Why the markup is a component and not a return value

A composable cannot own a teleport, a `<Transition>` or an element. Those are markup, and the
first draft of this split left them to each host.

That draft was wrong, and the evidence was already in the repository: `ContextMenu` had hand-
copied exactly this markup from `Dropdown`, and its copy had drifted — no `setTimeout(0)` and no
reopen guard on focus restore. The subtlest part of a Popover is the part a composable cannot
hold, so `PopoverSurface` holds it.

## Keeping the teleport alive through the leave transition

`isMounted` is a separate flag from `isOpen`. The `Teleport` is gated on `isMounted`, the
surface's `v-if` on `isOpen`.

Without the split, closing unmounts the teleport immediately and the leave transition never
plays. So `isMounted` goes true with `isOpen` and only returns to false in `onAfterLeave`, once
the transition has actually finished — and only if the Popover has not been reopened meanwhile.

## Why the teleport at all

A Popover rendered in place is clipped by any ancestor with `overflow: hidden` and stacked by
any ancestor with a `z-index`. Both are common in this app — inside tables, toolbars and
dialogs. So it teleports to `<div class="popovers" />` in `app.vue`, where it has the whole
viewport and one predictable stacking context.

The cost is paid in three places:

- **Events don't bubble to the reference's ancestors.** This is why `handleEscape` is exposed
  rather than wired once: `PopoverSurface` calls it for keystrokes inside the Popover, and the
  host must call it for keystrokes on the reference side. A keystroke inside the Popover never
  reaches the host's wrapper, because the DOM tree is what bubbling follows, not the component
  tree.
- **There is no keyboard route in.** `Tab` from the reference goes to whatever follows it in the
  document. `Dropdown`'s `ArrowDown` is one way in; content that takes focus itself, as `Menu`
  does, is the other.
- **Tests need the host.** A unit mount with no `.popovers` element renders nothing, and
  assertions that query for options quietly find zero.

## The strategy is `fixed`

`useFloating` gets `strategy: 'fixed'`, not the default `absolute`.

The Popover is in the DOM before Floating UI places it, because `computePosition` is
asynchronous. Until it resolves, the Popover is at `left: 0; top: 0` of its containing block.
With `absolute`, that point is the top of the page. Many hosts focus something inside the
Popover when it opens: `Menu` focuses an item, `Select` focuses its search field, and
`DatePicker` focuses a Calendar cell. A plain `focus()` then scrolled the page to the top. A
host far down the page lost its place on the first open of each page load, and sometimes on
later opens. With `fixed`, that point is the top of the viewport, which is always in view, so
the focus does not scroll the page.

The teleport is what makes `fixed` safe. The `.popovers` host has no positioned or transformed
ancestor, so `fixed` and `absolute` put the Popover at the same place once it is placed. Do not
give an ancestor of `.popovers` a `transform`, `filter` or `contain`: that ancestor becomes the
containing block of every Popover, and the fix stops working. The same applies to
`backdrop-filter` and `will-change: transform`.

A Popover with `fixed` does not move with the page. It follows a scroll only because
`autoUpdate` places it again on each scroll event. `autoUpdate` already listens for scroll on
every scrolling ancestor, the window included, so this adds no listener.

The Popover is not hidden until it is placed, for example with `visibility: hidden` until
`isPositioned` is true. A hidden element cannot take focus, so the focus that a host moves on
open would fail.

## `disabled` gates opening, never dismissal

```ts
function toggle(value?: boolean) {
  const next = value ?? !isOpen.value
  if (toValue(options.disabled) && next) return
  isOpen.value = next
}
```

Gating both directions would strand an open Popover whenever a host disables mid-interaction.
`Select` does exactly that: it passes `disabled || isBlocked`, and becomes blocked when a refetch
empties its items while the popup is open. With symmetric gating, click-outside would silently
stop working and the user would be left with a Popover they cannot close.

`handleEscape` bypasses `toggle` and writes `isOpen` directly, for the same reason: an escape
hatch that can itself be disabled is not an escape hatch.

The one `Escape` it ignores is an `Escape` during an IME composition (`isComposing`). That key
cancels the composition in a text field inside the Popover, such as the search field of
`Select`. Closing the Popover too would lose the text that the user is still typing.

## Focus restore, and the reopen race

On close, focus returns to whatever held it when the Popover opened — but only if focus is
inside a Popover surface when the Popover closes, and only after a `setTimeout(0)`.

A reference can hold several controls: the two fields of `DateRangePicker`, the two buttons of a flight
search. The user can open the Popover from one and go on from the other. So while the Popover is open, the
last tab stop of the `anchor` that gets the focus takes the place of the first one.

A control that is no tab stop does not count. The clear button of a `Select` has `tabindex="-1"`, and a click
focuses it and then removes it. When it counted, `Escape` and `Tab` tried to focus the removed button, and the
focus went to `<body>`.

The check runs at close, not in the timer. By the time the timer fires, focus that sat inside
the surface has fallen to `<body>` with the unmount, and so has focus that a click on empty
page space put there. The two look the same in the timer. Only the first is the Popover's to
move: restoring the second pulled focus back into a field that the user had just clicked away
from, which is how `DatePicker` behaved.

"A Popover surface" means any element in the `.popovers` host, not only this Popover's own. A
popup inside this Popover's content, such as a `Select`, is teleported beside it, so focus in
it would otherwise read as outside, and closing both would leave focus on `<body>`. The timer
still restores only from `<body>` or from this surface, so focus in another Popover that is
still open stays there.

Focus on the Trigger does not count. It is already where a restore would put it, and focus
that leaves the Trigger after close went where the user sent it: `Tab` out of a field that is
the last control on the page lands on `<body>`, and restoring it would make the field a trap.

The deferral exists because focus lands somewhere undefined during unmount. The guard exists
because of a race: reopening before the timer fires would otherwise steal focus back from the
new Popover, which has deliberately placed it. `Select` focuses its search field on open, so
this is reachable by double-clicking the trigger.

```ts
setTimeout(() => {
  // reopened before the timer fired — the new Popover owns focus now
  if (isOpen.value) return
  restoreLastFocused()
}, 0)
```

## `Tab` leaves from the element that had the focus

The surface is at the end of the document. From there, the browser moves on from the wrong place:
`Shift`+`Tab` in a `Menu` went to the last control of the page. `Tab` in a `Listbox` went to `<body>`, and
the Popover stayed open.

`handleTab` acts when no tab stop of the surface is ahead of the focus. It closes the Popover, focuses the
element that a close would restore, and does not cancel the key. The browser then moves on from that
element, as it would with no Popover there. It also sends the key to that element. Without that, a trigger
at the edge of a dialog would let the focus go behind the dialog: the focus trap does not see a key of the
surface.

- **The surface handles it, and not each content.** `Menu` and `Select` did it alone at first, and a
  `Listbox` or a form in a `Dropdown` did not. A Menu has one tab stop, so any `Tab` leaves it. In a form,
  `Tab` first moves inside the content.
- **It works through nested Popovers.** The key that it sends reaches the surface around the element. When
  nothing is ahead there too, that surface also closes.
- **A focus trap in the content wins.** It cancels the key, as the one in `DatePicker` does.
- **An IME composition keeps the key.** On macOS, `Tab` walks the candidates.
- **A right-click where nothing takes the focus has no element to leave from.** `Tab` then still moves on
  from the end of the page.
- **The element can act on the key.** A rich-text editor indents a list for `Tab`. No Popover opens over a
  focused editor today. If one does, do not send the key when
  `lastFocusedElement.isContentEditable` is `true`.

## A held key is one press

For each repeat of a held `Enter`, the browser clicks a button again, or submits the form of a field again. The
`Enter` that activates something in the content closes the Popover and gives the focus back to the reference. The
user still holds the key. A `Menu` then opened again, in a loop, and a pick in a `DatePicker` submitted the form.
A button clicks one time when the user releases `Space`, but only after it got a `keydown`. A repeat is enough, so
a `Menu` opened again there too.

`<Popover>` cancels each repeat on its reference. A Host that had to do this itself, and forgot it, would get no
error. `<Popover>` wires `Escape` for the same reason.

- **Only where a repeat acts again.** A field needs each `Space` for its text, and a `<textarea>` each `Enter`.
- **Only the reference.** The content knows its own keys: the header of a Calendar pages again for each repeat,
  and a day does not. The surface is teleported, so its keys do not reach the root of `<Popover>`.
- **Not in `handleEscape` or `usePopover`.** `PopoverSurface` also calls `handleEscape`, for the keys of the
  content. A Host that uses `usePopover` directly does not get this, as it does not get `Escape` on its reference.
- **A control that acts in its own `keydown` still needs a guard.** `Select` and `Autocomplete` open and choose
  there, before the key reaches the root.

## Click-outside and the `anchor`

A click inside the `anchor` counts as inside. A click on a text-field reference places the
caret, and a dismiss there would interrupt the user, so every Field Popover had to whitelist its
own reference by selector. A Trigger that toggles closes itself on its own click, so it loses
nothing when the anchor counts as inside.

A reference may be a `VirtualElement`, which has no `contains`, so the element to test against
is passed separately, and hosts anchored to a point pass nothing.

## Why `open` is a caller's ref

`usePopover` takes the open state rather than creating it. Every host already models openness
its own way — `Dropdown` has a `defineModel`, `Select` derives a blocked state alongside it,
`ContextMenu` sets it from a gesture and needs to know whether that gesture drove it. Returning
a fresh ref would make each of them mirror it, and a mirrored boolean is a second truth.

## Why Tooltip is not here

`Tooltip.client.vue` keeps its own implementation. It shares `useFloating` and the leave-
transition pair with a Popover, and diverges everywhere else: it renders in place when
`attachTo` is empty, tracks the cursor live, carries an `arrow` middleware, applies a hover-
intent delay, and registers in a global store.

Pulling it in would add four options serving one caller, and `usePopover` would stop being
"what a Popover needs" and become the union of everything floating — which is the shape
`Dropdown` was in before this split. See ADR-0013.

About fifteen lines stay duplicated. A thinner `useFloatingLayer` could hold them, and is
deliberately not built: two callers with one behaviour in common is below the threshold where
extracting pays, and it can be extracted later from working code.

## `--trigger-width` is measured, so it starts at 0

`useElementSize` seeds its width at 0 and reaches the real one only when ResizeObserver first
delivers. So `--trigger-width` is `0px` for the first frame of every Popover, and every popup
floors its own width at 180px precisely so that frame is not visible.

**It stays `0px` forever wherever the rendering pipeline is stalled.** ResizeObserver delivers
on the same pipeline as `requestAnimationFrame`, so an embedded preview pane that never runs a
frame never reports a size — and a trigger narrower than 180px is indistinguishable from a
broken measurement even in a real browser, because the floor covers both.

That combination has already been mistaken for a bug and written up as one. Before concluding
the measurement is broken, check `requestAnimationFrame` actually fires in whatever is being
used to look at it. `tests/playwright/e2e/popover-trigger-width.spec.ts` is the check that
belongs in CI; it uses a Select, whose control is the widest trigger in the library.

## `--available-height`

`flip()` and `shift()` move a Popover and do not make it smaller. On a phone on its side, or with a zoom
of 200%, a list was longer than the space on both sides, and its last rows were below the screen.
`size()` measures the space, and the content decides what to do with it. The class
`popover-fit` in `dropdown.css` is the usual way to use the variable. The popups of `Select`,
`Autocomplete` and `DatePicker` have it, and `select.css` has a rule for a `Listbox` in a Popover. No
other Host changes.

- **`size()` runs after `flip()`**, so it measures the side that `flip()` chose.
- **It writes to the element and not to `styles`.** `styles` is reactive, and the surface would render
  again for each scroll of the page.
- **It is not there at the mount.** `useFloating` places the Popover after a few microtasks, so content
  that uses the variable changes its height then. `ListboxView` shows its Option again when that happens. For content that
  moves focus inside, `useFocusInView` does the same for the focused element.

## A nested Popover counts as inside

The teleport puts a Popover in the content of another one beside it in `.popovers`, so `contains` says
that a click in the inner one is outside the outer one. The components are still nested, and
`provide` follows the components. So each `PopoverSurface` adds its Popover to the `nested` set of the
one around it. `usePopover` owns the check: its `contains` asks the nested Popovers too. The surface
does the `provide`, because a host can call `usePopover` at the root of a view, and a `provide` there
would make every Popover in the view a nested one.

It is not "any element in `.popovers` is inside", which the focus restore uses. Two Popovers that are
not nested would then not close each other.

The Reorder menu of a `Listbox` in a `Dropdown` needed it. `whiteList` could do it for one selector, but
each page with a `Listbox` in a Popover would have to know the selector of a menu it did not make.

## Known limitations

- **`whileElementsMounted: autoUpdate`** attaches scroll and resize listeners for as long as the
  Popover is mounted. Fine at current usage; worth revisiting if a page ever shows many open
  Popovers at once. The `fixed` strategy depends on these listeners to follow a page scroll.
- **No focus trap, no submenus, no arrow.** All three are out of scope rather than unfinished.
  A host that needs a trap applies one to its own content, as `DatePicker` does.
