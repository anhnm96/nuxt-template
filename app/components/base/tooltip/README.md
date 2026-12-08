# Tooltip

A floating description of the element it is written inside — its **Anchor**. Floating UI
handles placement, and the tooltip is teleported to `body` so no overflow ancestor clips it.
With `interactive` it becomes an **Interactive Tooltip**: a preview that can hold buttons and
that a touch Tap opens instead of activating the Anchor. The terms are defined in
[CONTEXT.md](../../../../CONTEXT.md).

This file is how to **use** it. For why it is built this way — one component for both modes,
how a Tap is told apart from a drag, why the Anchor's click is cancelled — see
[DESIGN.md](./DESIGN.md).

```vue
<template>
  <button class="btn btn-primary">
    Save
    <Tooltip placement="bottom">
      Saves a draft. Nothing is sent.
    </Tooltip>
  </button>
</template>
```

> **Client only.** The file is `Tooltip.client.vue`, so it renders nothing during SSR. The
> Anchor is found on mount, so it has to exist by then.

## Props

| Prop | Type | Default | What it does |
| --- | --- | --- | --- |
| `target` | `true \| string \| HTMLElement` | `true` | The Anchor. `true` is the parent element, a string is a CSS selector, or pass the element. |
| `reference` | `Element \| VirtualElement \| ((anchor: HTMLElement) => Element \| VirtualElement)` | the Anchor | The Reference: what the tooltip is positioned against. The Anchor still receives hover and focus. A virtual element must set `contextElement` so the tooltip follows when an ancestor scrolls. A function receives the Anchor once it is found; keep it stable, because a new function rebuilds the Reference. See DESIGN.md, "The Anchor takes the hover, the Reference takes the position". |
| `attachTo` | `string` | `'body'` | Teleport destination. An empty string renders in place. |
| `group` | `string` | — | Share a moving surface with other tooltips of the same group. Requires one `TooltipHost` in the app. See Grouped motion. |
| `placement` | `'top' \| 'bottom' \| 'left' \| 'right'` | `'top'` | Preferred side. Flips and shifts to stay on screen. |
| `animate` | `string` | `'tooltip'` | Vue transition name. |
| `delay` | `number` | `250` | Hover/focus show delay, in ms. Skipped while sweeping between Anchors (except for a touch press). A Tap, ArrowDown and `v-model` show immediately. See below. |
| `hideDelay` | `number` | `0` | Delay before hiding, in ms. Re-entering the Anchor in that window cancels the hide. A standalone tooltip waits for `hideDelay` on every close, including Escape, an Anchor click, `disabled` and `v-model`. A grouped tooltip closes at once on those. |
| `offset` | `number` | `8` | Gap between the Reference (by default the Anchor) and the tooltip, in px. The hover bridge spans this gap. |
| `disabled` | `boolean` | `false` | Never opens, and closes if open — e.g. while the Anchor is dragged. |
| `followCursor` | `boolean \| 'x' \| 'y'` | — | Position against the cursor. `true` floats freely (and cannot be hovered); `'x'`/`'y'` slide along one axis, pinned to the Reference's edge. Ignored when `interactive`. |
| `interactive` | `boolean` | `false` | Make it an Interactive Tooltip. See below. |
| `modelValue` | `boolean` | — | Open state. See below. |

Attributes you put on `<Tooltip>` — `class`, `style` and the rest — land on the tooltip
surface (`.tooltip`), not on a wrapper.

## Sweeping

A standalone tooltip reached on its own waits `delay`, then fades and scales in.

The default animation opens and closes over 150ms with `ease-out`. It starts at 0.98 scale
on entry and ends at 0.99 on exit. Reduced motion keeps the fade and removes scaling.

One reached while **sweeping** — within 300ms of the pointer leaving another Anchor — skips
both: no delay, no animation. The window is measured from the moment an Anchor is left, so
it closes by itself once you stop moving, and the next tooltip waits and animates again.

Neither half is configurable. A **Tap**, a **`v-model`** open and a **focus** always animate,
and a touch press never counts as sweeping.

For why the window is keyed off leaving an Anchor rather than off a tooltip being open, see
[DESIGN.md](./DESIGN.md), "Sweeping skips the delay and the animation".

## Grouped motion

Mount one `<TooltipHost />` in your application shell, inside `<ClientOnly>`. Group names
are app-wide. Tooltips with the same non-empty `group` take turns showing one surface;
different groups remain independent. Without a host, tooltips render independently.

```vue
<template>
  <button>
    Save
    <Tooltip group="editor-toolbar">
      Save draft
    </Tooltip>
  </button>
  <button>
    Publish
    <Tooltip group="editor-toolbar">
      Publish the latest changes for everyone.
    </Tooltip>
  </button>
</template>
```

The shared surface moves and resizes over 180ms with ease-out timing while content
crossfades. Incoming text uses its destination width immediately; outgoing text keeps its
previous width until its fade ends. Line breaks stay stable while the surface resizes and
clips the content. Text does not stretch. A new activation redirects an unfinished movement.
Reduced motion switches immediately. The destination supplies `placement`, `offset`,
classes and styles; custom colors switch immediately. Width and maximum-width constraints
wrap content and determine the destination size. `animate` controls entrance and exit,
not the handoff. Scrolling and viewport changes reposition immediately.

Leaving an Anchor allows 100ms to reach another member (or `hideDelay`, if longer).
Another member entered while the surface remains present shows immediately. Once the
surface finishes closing, no movement starts from its old position; the ordinary Sweep
delay shortcut can still apply. Focus retains `delay`, and `v-model` shows immediately.
Touch retains its press-and-hold behavior without morphing between Anchors.

Escape, an Anchor click, disabling, and removal bypass the handoff wait. During a handoff,
the previous Anchor loses its description relationship immediately, and its model emits
`false` when its outgoing content finishes fading. At most two content layers remain;
a third activation discards the oldest and finishes its model cleanup immediately.
Content remains reactive in its original Vue context. Removed content is not cached.

Grouping supports ordinary element-anchored tooltips with `attachTo="body"`. Combining
`group` with `interactive`, `followCursor`, or another `attachTo` uses standalone rendering
and logs a development warning. An empty group name also uses standalone rendering.

A worked example is in `pages/playground/tooltip.vue`.

## Open state

Uncontrolled by default. `v-model` works **alongside** the Anchor's listeners, not instead
of them: setting it `true` opens the tooltip immediately, and hovering off the Anchor still
closes it. A model that starts as `true` opens the tooltip on mount. `update:modelValue` emits `true` on open and emits `false` only once the leave
transition has finished.

There is no manual-only mode.

## Slots

| Slot | Props | Content |
| --- | --- | --- |
| `default` | `hide: () => void` | The tooltip's content. Call `hide` from an action inside an Interactive Tooltip. It also returns focus to the Anchor if focus was inside the tooltip. |

## Interactive Tooltip

Keep the Anchor and the tooltip as siblings when the tooltip contains buttons. Use a
unique selector for `target`.

```vue
<script setup lang="ts">
const emit = defineEmits<{ edit: [], remove: [] }>()
const eventId = useId()
const helpId = useId()
</script>

<template>
  <p :id="helpId" class="sr-only">
    Press Down Arrow for event actions.
  </p>
  <button
    :id="eventId"
    :aria-describedby="helpId"
    aria-keyshortcuts="ArrowDown"
    type="button"
    class="event"
    @click="emit('edit')"
  >
    Standup
  </button>
  <Tooltip v-slot="{ hide }" :target="`#${eventId}`" interactive>
    <p>09:30 – 09:45</p>
    <button type="button" class="btn btn-text" @click="hide(); emit('remove')">
      Delete
    </button>
  </Tooltip>
</template>
```

Use a hint on the Anchor so keyboard users know how to reach the actions.

| Input | Plain tooltip | `interactive` |
| --- | --- | --- |
| Mouse hover / focus | Shows after `delay`; can be hovered into | Same |
| Mouse click on the Anchor | Activates the Anchor, hides the tooltip | Same |
| Touch: quick tap | Nothing shows; the Anchor activates | **Shows at once; the Anchor does *not* activate** |
| Touch: press and hold | Shows while held, hides on release | Treated as a Tap once released |
| Touch: drag from the Anchor | Hides | Shows nothing (and hides a shown one); the Anchor's own drag handling is untouched |
| Second Tap on the Anchor | — | Hides; the Anchor still does not activate |
| Press outside | — | Hides, **and** the press still does whatever it would have done |
| ArrowDown on the focused Anchor | Unchanged | Shows immediately and focuses the Surface |
| Tab from the Surface | Unchanged | Moves into the actions in DOM order. After the last action it hides the tooltip and continues from the Anchor's place in the page tab order |
| Shift+Tab before the first action | Unchanged | Hides the tooltip and focuses the Anchor |
| Escape | Hides | Hides; returns focus to the Anchor if focus was inside the Surface |
| Pointer leaves after a mouse click focused the Surface | — | Hides, as with hover alone |
| Pointer leaves while ArrowDown-entered focus is in the Surface | — | Stays shown until focus leaves |

A Tap is a touch released less than `TAP_SLOP_PX` (4px, from `useTouchPress.ts`) from
where it started, however long it was held.

## Accessibility

- **Plain tooltip:** the Surface is `role="tooltip"`, and the Anchor gets
  `aria-describedby` pointing at it while it is shown. This replaces any
  `aria-describedby` you set on the Anchor. The Surface never takes focus.
- **Interactive Tooltip:** the Surface can take programmatic focus. It uses no tooltip
  role, and it never sets or removes `aria-describedby` on the Anchor, so a hint that you set
  stays. Add a hint and `aria-keyshortcuts="ArrowDown"` to the Anchor, as in the example.
- `Enter` and `Space` keep the Anchor's normal behaviour. Use `ArrowDown` to enter
  the Surface.
- The Anchor must be focusable. Otherwise `Tab` out of the tooltip loses its place in the
  page tab order.

## Styling

Global styles live in this component's `<style>` block:

| Class | What |
| --- | --- |
| `.tooltip-container` | The positioned element: `z-index: 9000`, `max-width: 95vw`, `max-height: 65vh`, `white-space: pre-line`, `overflow-wrap: break-word`. |
| `.tooltip-follow-cursor` | On the container instead of `hit-area` while `followCursor` is `true`: `pointer-events: none`, which is why that variant cannot be hovered. |
| `.tooltip` | The surface: padding. Carries your attributes. |
| `.tooltip-dark` | The surface theme: background, border, radius, shadow. Always applied. |
| `.arrow` | The SVG arrow; its fill and stroke follow `.tooltip-dark`. |

The container also carries `hit-area`, a shared utility from
`app/assets/css/components/hit-area.css`. The component sets one `--hit-area-*` variable
to `-offset`, bridging the gap so the pointer can travel from the Anchor into the tooltip
without crossing dead space.

## Gotchas

- **Escape is taken by the tooltip.** While one is open, its `keydown` handler calls
  `stopImmediatePropagation`, so an Escape handler registered later on `document` (a dialog,
  say) doesn't see that press.
- **Wheel scrolling does not close an Interactive Tooltip.** It repositions with the Anchor.
  Only a press closes it.
- **A `target` selector is resolved once**, on mount and whenever `target` changes. An
  element rendered later is not found, and the tooltip logs a `console.error`.
- **`followCursor` on touch** takes the position of the initial press only. Tracking follows
  `mousemove`.
