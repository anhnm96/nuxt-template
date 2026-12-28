# Column Resize

Resizable columns for a `<table>`. The user drags a handle at the end edge of a header cell, or
uses the keyboard on it. The widths go on `<col>` elements, with `table-layout: fixed`: in
pixels, or in percent for a table that fills its container. Use the Splitter for panes and
sidebars: it sizes its Panels with flex, so it cannot size table columns.

This file is how to **use** it. For why it is built this way — the two ways to set the table
width, the reuse of the Splitter arithmetic and the guide line inside the handle — see
[DESIGN.md](./DESIGN.md).

```vue
<script setup lang="ts">
import ColumnResizeHandle from '~/components/base/column-resize/ColumnResizeHandle.vue'
import { useColumnResize } from '~/components/base/column-resize/useColumnResize'

const headers = ['Company', 'Contact', 'Country']
const columns = [
  { defaultWidth: 240, minWidth: 150 },
  { defaultWidth: 200, minWidth: 120 },
  { defaultWidth: 160, minWidth: 80 },
]
const widths = ref<number[]>()
const table = useTemplateRef<HTMLElement>('table')
const resize = useColumnResize({ columns, widths, table })
</script>

<template>
  <table ref="table" :style="resize.tableStyle.value">
    <colgroup>
      <col v-for="(_, index) in columns" :key="index" :style="resize.columnStyle(index)">
    </colgroup>
    <thead>
      <tr>
        <th v-for="(header, index) in headers" :key="header" class="relative">
          {{ header }}
          <ColumnResizeHandle :index="index" :label="header" />
        </th>
      </tr>
    </thead>
  </table>
</template>
```

> **Make each header cell `position: relative`, and do not clip it.** The handle sits on the
> end edge of the cell, half outside it, and the guide line of a lazy drag goes down the whole
> table. Put `overflow: hidden` or an ellipsis on an element inside the cell, not on the cell.

## Parts

- `useColumnResize` holds the widths, the drag and the keyboard. Call it in the component that
  renders the table. It provides its state to the handles in that component.
- `ColumnResizeHandle` is one handle. Put it in the header cell of the column that it resizes,
  and give it that column's `index`.

## Widths

Each column starts at its `defaultWidth`, or at the model value when the model has one width
per column. `mode` decides the table width and what a resize does:

- `'fit'` (the default): the table is as wide as the sum of its columns, in pixels, and keeps
  that width. The columns after the handle give or take the space, nearest first. When the
  next column reaches its limit, the column after it gives next. The last column has no
  handle, because nothing comes after it.
- `'fluid'`: as `'fit'`, but `tableStyle` sets `width: 100%`, so the table fills its
  container and follows it when it changes size. The widths are in percent of the table and
  add up to 100. The `defaultWidth` values give only the ratio between the columns. The
  composable measures the table to convert the pixel limits and the pointer distance.
- `'expand'`: only the column before the handle changes, and the table grows or shrinks with
  it. Every column has a handle. Wrap the table in an element with `overflow-x: auto`.

A collapsible column snaps shut below the halfway point between `collapsedWidth` and
`minWidth`, and opens at `minWidth` above it, as a Splitter Panel does.

`widths` is the model: pixels, or percent in fluid mode. The composable writes it when a
change ends: on release, on a key and when a change of limits moves a column. In fluid mode, a
new table width that pushes a column past a pixel limit also moves it. The composable does not
write the first widths. It also does not write them when the first measurement fits them. The
composable fits a model value that breaks a limit, and in fit and fluid mode the sum stays the
same where the limits allow. A change of mode between fluid and the other two converts the
model and writes it.

## Lazy

With `lazy`, the columns keep their widths during a drag. Once the pointer passes the drag
threshold, a guide line shows where the release puts the end edge of the column, inside the
limits. The release sets the widths. Use it for a large table, where a new layout on each frame
is slow.

## API

### `useColumnResize(options)`

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `columns` | `MaybeRefOrGetter<ColumnConstraints[]>` | required | One entry per column, in order. A change of length starts the widths again. |
| `widths` | `Ref<number[] \| undefined>` | required | The model: pixels, or percent in fluid mode. |
| `table` | `Readonly<Ref<HTMLElement \| null>>` | required | The `<table>`. It gives the direction, the height of the guide line and, in fluid mode, the width. |
| `mode` | `MaybeRefOrGetter<'fit' \| 'fluid' \| 'expand'>` | `'fit'` | See [Widths](#widths). |
| `lazy` | `MaybeRefOrGetter<boolean>` | `false` | See [Lazy](#lazy). |
| `keyboardStep` | `MaybeRefOrGetter<number>` | `10` | The arrow-key step, in pixels. |
| `disabled` | `MaybeRefOrGetter<boolean>` | `false` | Locks every handle. A change to `true` during a drag discards the drag. |

`ColumnConstraints`, from `columnWidths.ts`, has these fields, all in pixels:

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `defaultWidth` | `number` | required | The width when the model has no width for the column. In fluid mode, only its ratio to the other columns counts. |
| `minWidth` | `number` | `0` | |
| `maxWidth` | `number` | no limit | |
| `collapsible` | `boolean` | `false` | |
| `collapsedWidth` | `number` | `0` | Must not be more than `minWidth`. |

It returns:

| Member | Type | Description |
| --- | --- | --- |
| `tableStyle` | `ComputedRef` | Bind it to the `<table>`: `table-layout: fixed` and the width. |
| `columnStyle(index)` | `(index: number) => { width: string }` | Bind it to each `<col>`. |
| `widths` | `ComputedRef<number[]>` | What the columns show, in model units. It follows a drag that is not lazy. |
| `pixels` | `ComputedRef<number[]>` | `widths` in pixels. |
| `draggedIndex` | `Ref<number \| null>` | The column of the handle that a drag moves. |

### `ColumnResizeHandle`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `index` | `number` | required | The column that the handle resizes, from 0. |
| `label` | `string` | required | The accessible name of the handle. Name the column, for example "Company". |
| `disabled` | `boolean` | `false` | Locks this handle only. |

## Keyboard

| Key | Action |
| --- | --- |
| Arrow Right | Widens the column by `keyboardStep`. In right-to-left, it narrows the column. |
| Arrow Left | Narrows the column by `keyboardStep`. In right-to-left, it widens the column. |
| Home | Sets the column to its minimum, or collapses a collapsible column. |
| End | Sets the column to its maximum. In expand mode, a column with no `maxWidth` does not move. |
| Enter | Collapses the collapsible column next to the handle, or opens it when it is collapsed. See below. |
| Escape | During a drag, ends the drag and restores the widths. |

An arrow step collapses a collapsible column that is at its minimum, and opens a collapsed
column at its minimum.

Enter acts on the column before the handle when that column is collapsible. Otherwise, in fit
and fluid mode, it acts on the column after the handle. Enter opens a column at the width it
had before its last collapse by a drag, a key or Enter, and at least at its minimum. The
composable remembers that width by column index, in model units, so a fluid column gets back
its share of the table. A change of mode or of the number of columns forgets it.

## Accessibility

Each handle is a focusable `role="separator"` with `aria-orientation="vertical"`, as in the
APG Window Splitter pattern. `aria-valuenow` is the width of its column in whole pixels.
`aria-valuemin` is the minimum, or the collapsed width of a collapsible column.
`aria-valuemax` is the maximum. In fit and fluid mode, a column with no `maxWidth` reports the
table width. In expand mode, such a column has no `aria-valuemax`. The values are in pixels in
every mode. `label` is required and becomes `aria-label`, because a separator has no name of
its own.

A press on a handle focuses it, so the keyboard continues from where the pointer stopped. A
disabled handle has `aria-disabled="true"` and leaves the tab order.

## Styling

| Custom property | Default | Description |
| --- | --- | --- |
| `--column-resize-handle-size` | `6px` | The width of the hit area of a handle. |
| `--column-resize-active-color` | `var(--color-primary)` | The handle on hover, focus and drag, and the guide line. |

Forced colors, such as a Windows contrast theme, use the system colors, and the color properties then have no
effect.

| `data-slot` | Element | State attributes |
| --- | --- | --- |
| `column-resize-handle` | The handle | `data-dragging`, `aria-disabled` |
| `column-resize-guide` | The guide line of a lazy drag | |

## Gotchas

- In fit and expand mode, the table is as wide as the sum of its columns. Use fluid mode for a
  table that fills its container.
- Borders and `border-spacing` add to the table width. Use `border-collapse: collapse` for the
  closest match. In fluid mode, the measured width includes the borders, so a pixel limit can
  be off by the width of a border.
- In fluid mode, the server and the first render have no measured width. The columns show the
  model or the `defaultWidth` ratio, and the pixel limits apply after mount.
- In fluid mode, the arrow-key step is in pixels, so it is a different percent on a different
  table width.
- A handle must be inside the component that calls `useColumnResize`. A handle outside it
  throws.
- A collapsed column reports `aria-valuenow` as its collapsed width. The handle has no
  `aria-valuetext` that says "collapsed".
