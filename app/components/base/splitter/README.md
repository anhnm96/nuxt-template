# Splitter

A row or a column of Panels that the user resizes by dragging the handles between them, or by
keyboard. Use it for a resizable sidebar, or a code editor beside its output. A Panel can
collapse, and a Panel can have its size in pixels.

Terms in Title Case are defined in [CONTEXT.md](../../../../CONTEXT.md). For why the component
is built this way — percent Layouts, the Draft Layout, registration in document order, the softer
collapse and the crossing handles — see [DESIGN.md](./DESIGN.md).

```vue
<script setup lang="ts">
import SplitterGroup from '~/components/base/splitter/SplitterGroup.vue'
import SplitterHandle from '~/components/base/splitter/SplitterHandle.vue'
import SplitterPanel from '~/components/base/splitter/SplitterPanel.vue'
</script>

<template>
  <div class="h-96">
    <SplitterGroup>
      <SplitterPanel :default-size="25" :min-size="15" collapsible>
        Navigation
      </SplitterPanel>
      <SplitterHandle aria-label="Navigation" />
      <SplitterPanel :min-size="30">
        Content
      </SplitterPanel>
    </SplitterGroup>
  </div>
</template>
```

> **Give the group a size.** It fills its parent: `width: 100%` and `height: 100%`. A vertical
> group in a parent with no height has no space to share.

## Parts

- `SplitterGroup` holds the Layout, the keyboard and the drag. It is the flex container.
- `SplitterPanel` is one Panel. It holds its limits as props and its content in its slot.
- `SplitterHandle` sits between two Panels and resizes them. It is the focusable separator.

## Panels and handles

Write the Panels in order, with a `SplitterHandle` between each two. A handle resizes the Panel
before it and the Panel after it. A handle that is not between two Panels does nothing.

The order is the order in the document, not the order of mount. A Panel or a handle behind a
`v-if` takes its place when it mounts, and the Layout starts again for the new set of Panels.
When a keyed `v-for` moves Panels, each size moves with its Panel. Give a Panel an `id` when
Panels can come and go, so that its size before a collapse follows it.

A `SplitterPanel` or a `SplitterHandle` must be inside a `SplitterGroup`. It can be deeper than
a direct child, but each element in between must then keep the flex layout of the group.

Nest a second `SplitterGroup` in a Panel for a grid of Panels. Give the inner one the other
`orientation`. Each group controls only its own Panels and handles.

Where a handle of one group meets a handle of the other orientation, a press moves both. The
press must be on one handle and within `--splitter-hit-margin` of the other. While the pointer
is there, the pressed handle has `data-crossing` and a `move` cursor. Each group commits its
own Layout on release. Only the pressed handle takes the focus.

## Layout

The Layout is the size of every Panel, in percent of the space the Panels share, and adds up to
100. `v-model:layout` reads and writes it, in the order of the Panels in the document.

```vue
<template>
  <SplitterGroup v-model:layout="layout">
    <SplitterPanel />
    <SplitterHandle />
    <SplitterPanel />
  </SplitterGroup>
</template>
```

- **The model changes when a change ends:** on release after a drag, and on each key. It does
  not change during a drag, and Escape during a drag leaves it as it was. For the sizes during
  a drag, read `size` in the Panel slot. With `lazy`, that `size` does not change during a drag
  either.
- **The first Layout writes no model.** It comes from the model if the model has one size per
  Panel, and from `defaultSize` otherwise.
- **A Layout from outside is fitted to the Panels.** A model that does not add up to 100 is
  scaled. A size outside a Panel's limits is moved to the nearest size the Panel allows, and
  the difference goes to the other Panels. A model with the wrong number of sizes is ignored.
- **A change to a Panel's limits fits the Layout again.** The current sizes stay as far as the
  new limits allow.
- **A Panel that mounts or unmounts starts the Layout again** from the model, or from
  `defaultSize`, and writes the model.

### Lazy drag

With `lazy`, a drag moves only the handle. The Panels keep their sizes until the release, and
then take the new Layout at once. Use it when the Panels are expensive to lay out again on every
frame: a large table, a map, a code editor.

- The handle stops where a Panel reaches a limit, so it shows where the release puts it. Below
  a collapsible Panel's minimum, it eases toward the collapsed size or the minimum, as the
  Panels do without `lazy`, and `data-landing` is set the same way.
- Escape puts the handle back.
- The Panel slot's `size`, the `aria-value*` attributes and `data-collapsed` keep the committed
  Layout during the drag.
- The handle moves with a `transform`. Do not set `transform` on a handle of a `lazy` group.
- Only the dragged handle moves. A drag that pushes the next Panels also moves the handles
  after them, but only on release.

### Pixel sizes

A Panel with `size-unit="px"` keeps its size in pixels when the group changes size. The Panels
in percent share what is left, in their old ratio. When every Panel uses pixels, the last Panel
takes what is left. A pixel limit always wins over the pixel size.

A pixel Panel needs the group's size, so the group measures itself after mount. Until then,
which includes the server render, a pixel Panel shows at its `defaultSize` in pixels, and the
percent Panels share the rest.

### Server render

The server render shows each Panel at its `defaultSize`. A Panel with no `defaultSize` shares
what is left of 100 with the other Panels that have none. The handles have no `aria-value*`
attributes until the group mounts.

### Saving the Layout

`autoSaveId` saves the Layout in `localStorage` under `splitter:<autoSaveId>` after each change.
On the next mount, the group restores it, and the size of each Panel before it collapsed. A
pixel Panel gets back its size in pixels, also in a window of another size.

- The group restores the Layout after mount, never during setup. The server has no
  `localStorage`, so the first render always shows the default Layout.
- A `v-model:layout` with one size per Panel has priority over the saved Layout.
- A saved Layout that has another number of Panels, or that cannot be read, is ignored.
- The size before a collapse is saved by the Panel's `id`. Without an `id`, a Panel gets an id
  from Vue's `useId`, which changes when the component tree changes.

## Collapse

A Panel with `collapsible` collapses to `collapsedSize`.

- **Drag.** Below its minimum, the Panel follows the pointer and eases toward the nearer of
  `collapsedSize` and `minSize`. While it is between them, the group, the dragged handle and
  the Panel have `data-landing="collapsed"` or `data-landing="expanded"`, and the Panel and
  handle slots receive the same value as `landing`. The release puts the Panel at that size. A
  collapsed Panel opens the same way, at its minimum.
- **Keyboard.** One arrow key collapses a Panel that is at its minimum, and opens a collapsed
  Panel at its minimum. Enter collapses and restores. Home collapses the Panel before the
  handle. See [Keyboard](#keyboard).
- **Code.** `collapse()` and `expand()` in the Panel slot or on a Panel ref, or
  `collapse(index)` and `expand(index)` on the group. `expand` restores the size before the
  collapse, or the minimum if the group does not know it.

`collapse` and `expand` events report each change, whatever caused it. The group emits them with
the Panel's index, and the Panel emits them with no payload.

## API

### SplitterGroup

#### Props

| Prop | Type | Default | What it does |
| --- | --- | --- | --- |
| `orientation` | `'horizontal' \| 'vertical'` | `'horizontal'` | `'horizontal'` puts the Panels in a row, `'vertical'` in a column. |
| `disabled` | `boolean` | `false` | Locks the Layout. Handles do not move and are not in the Tab order. `collapse`, `expand` and `resize` from code still work. |
| `keyboardStep` | `number` | `10` | How far an arrow key moves a handle, in percent. |
| `handleLabel` | `string` | `'Resize'` | The accessible name of a handle with no `aria-label`. |
| `collapsedText` | `string` | `'Collapsed'` | The `aria-valuetext` of a handle whose Panel is collapsed. Pass `$t()` output to translate. |
| `autoSaveId` | `string` | — | Saves and restores the Layout. See [Saving the Layout](#saving-the-layout). |
| `lazy` | `boolean` | `false` | A drag moves only the handle, and the Panels resize on release. See [Lazy drag](#lazy-drag). |
| `as` | `string` | `'div'` | The root element. |
| `layout` | `number[]` | — | `v-model:layout`. See [Layout](#layout). |

#### Events

| Event | Payload | When |
| --- | --- | --- |
| `update:layout` | `number[]` | A change ends. See [Layout](#layout). |
| `collapse` | `index: number` | A Panel collapses. |
| `expand` | `index: number` | A collapsed Panel opens. |

#### Slots

| Slot | Props | Content |
| --- | --- | --- |
| `default` | `layout` (`readonly number[] \| null`, the committed Layout) | The Panels and the handles. For the sizes during a drag, read `size` in the Panel slot. |

#### Exposed

| Member | What it does |
| --- | --- |
| `collapse(index)` | Collapses a collapsible Panel. |
| `expand(index)` | Opens a collapsed Panel. |
| `resize(index, size)` | Gives a Panel a size in its `sizeUnit`. The handle after the Panel moves, or the handle before it for the last Panel. |
| `layout` | The committed Layout, read-only. |

### SplitterPanel

#### Props

Sizes are in percent of the group by default. Set `sizeUnit` to `'px'` to give them in pixels.

| Prop | Type | Default | What it does |
| --- | --- | --- | --- |
| `defaultSize` | `number` | — | The first size. Panels with no `defaultSize` share the rest evenly. |
| `minSize` | `number` | `0` | |
| `maxSize` | `number` | `100` percent | |
| `collapsible` | `boolean` | `false` | The Panel can collapse. See [Collapse](#collapse). |
| `collapsedSize` | `number` | `0` | The size of a collapsed Panel. Must not be more than `minSize`. |
| `sizeUnit` | `'%' \| 'px'` | `'%'` | The unit of every size above. |
| `id` | `string` | an id from `useId` | The element id, and the key of the Panel's size. Set it when Panels can come and go, or with `autoSaveId`. Read once, in setup. |
| `as` | `string` | `'div'` | The Panel element. |

#### Events

| Event | Payload | When |
| --- | --- | --- |
| `collapse` | — | This Panel collapses. |
| `expand` | — | This Panel opens after a collapse. |

#### Slots

| Slot | Props | Content |
| --- | --- | --- |
| `default` | `size` (percent), `collapsed`, `collapse()`, `expand()`, `resize(size)`, `landing` | The Panel's content. `resize` takes the Panel's `sizeUnit`. |

```vue
<template>
  <SplitterGroup>
    <SplitterPanel v-slot="{ size, collapsed, collapse, expand, landing }" :min-size="15" collapsible>
      <nav>
        <button @click="collapsed ? expand() : collapse()">
          {{ collapsed ? 'Show' : 'Hide' }}
        </button>
        <span v-if="landing === 'collapsed'">Release to hide</span>
        <span>{{ Math.round(size) }}%</span>
      </nav>
    </SplitterPanel>
    <SplitterHandle aria-label="Navigation" />
    <SplitterPanel />
  </SplitterGroup>
</template>
```

#### Exposed

| Member | What it does |
| --- | --- |
| `collapse()` | Collapses this Panel, if it is collapsible. |
| `expand()` | Opens this Panel, if it is collapsed. |
| `resize(size)` | Gives this Panel a size in its `sizeUnit`. |

### SplitterHandle

#### Props

| Prop | Type | Default | What it does |
| --- | --- | --- | --- |
| `disabled` | `boolean` | `false` | Locks this handle only. It does not move and is not in the Tab order. |
| `ariaLabel` | `string` | the group's `handleLabel` | The accessible name. Name the region the handle resizes. |

#### Events

| Event | Payload | When |
| --- | --- | --- |
| `dragging` | `dragging: boolean` | A drag of this handle starts (`true`) or ends (`false`). The drag starts when the pointer moves 3px, so a click emits nothing. |

#### Slots

| Slot | Props | Content |
| --- | --- | --- |
| `default` | `dragging`, `landing` | The content of the handle, such as a grip icon. |

## Keyboard

On a focused handle. "Before" is the Panel before the handle: the left one, the right one in a
right-to-left page, or the upper one.

| Key | Action |
| --- | --- |
| ← / → (horizontal) | Makes the Panel before smaller or larger by `keyboardStep`. In a right-to-left page, the keys change sides. |
| ↑ / ↓ (vertical) | Makes the Panel before smaller or larger by `keyboardStep`. |
| `Home` | Moves the Panel before to its minimum, or collapses it if it is collapsible. |
| `End` | Moves the Panel before to its maximum. |
| `Enter` | Collapses or restores the Panel before. If it is not collapsible, the Panel after. Either way, this handle moves. |
| `F6` / `Shift+F6` | Moves the focus to the next or previous handle in this group. The last handle leads to the first. |

The arrows of the other axis do nothing, so they still scroll the page. A Panel that reaches its
limit pushes the next Panels, nearest first.

## Accessibility

- Each handle is a `separator` that the user can focus, as in the WAI-ARIA Window Splitter
  pattern. Its `aria-orientation` is the opposite of the group's `orientation`: a row of Panels
  has vertical separators.
- The handle's values describe the Panel before it, in whole percent: `aria-valuenow`,
  `aria-valuemin` (the collapsed size for a collapsible Panel) and `aria-valuemax`.
  `aria-valuetext` is `collapsedText` while the Panel is collapsed. `aria-controls` names that
  Panel.
- **Name each handle.** Set `aria-label` on the handle, or `handleLabel` on the group. Name the
  region the user resizes ("Sidebar"), not the action.
- A press on a handle focuses it, without a focus ring, so the keyboard can continue from where
  the pointer stopped.

## Styling

| Custom property | Default | What it sets |
| --- | --- | --- |
| `--splitter-handle-size` | `1px` | The width of a handle in a row, the height in a column. |
| `--splitter-handle-color` | `var(--color-elevated)` | The handle at rest. |
| `--splitter-handle-active-color` | `var(--color-primary)` | The handle on hover, during a drag, and its focus outline. |
| `--splitter-hit-margin` | `4px`, `12px` on a coarse pointer | How far past each side of the handle a press still hits it, and how near a crossing handle must be to move with it. |

The group sets these properties. Set them on the group or on an element above it.

Forced colors, such as a Windows contrast theme, use the system colors, and the color properties then have no
effect.

| Hook | On | Attributes |
| --- | --- | --- |
| `data-slot="splitter"` | The group | `data-orientation`, `data-disabled`, `data-lazy`, `data-dragging`, `data-landing` |
| `data-slot="splitter-panel"` | Each Panel | `data-collapsed`, `data-landing` |
| `data-slot="splitter-handle"` | Each handle | `data-dragging`, `data-landing`, `data-crossing`, `aria-disabled` |

A worked example of each feature is in `pages/playground/splitter.vue`.

## Gotchas

- **Padding on the group breaks pixel sizes.** The group measures its own box and takes the
  handles away. Padding on the group counts as Panel space, so a `200px` Panel comes out
  smaller. Put padding on the parent or inside the Panels.
- **A Panel's content can overflow.** A Panel hides what does not fit. Give the content its own
  scroll container if it can be taller or wider than the Panel.
- **The size before a collapse is in percent.** `expand` on a pixel Panel after a large window
  resize restores the old percentage, not the old pixels.
- **The sizes render one tick after mount.** The group fits the Layout when every Panel has
  registered, in its `onMounted`. A browser paints after that, but a test that reads the sizes
  straight after `mount` must wait for `nextTick`.
