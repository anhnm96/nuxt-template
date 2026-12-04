# Column Resize — design

Why this component is built the way it is. For how to *use* it — options, keyboard, styling —
see [README.md](./README.md).

`columnWidths.ts` holds the width arithmetic, with no DOM and no Vue. `useColumnResize.ts`
holds the state, the drag and the keyboard. `ColumnResizeHandle.vue` renders one handle and the
guide line.

## It is not a mode of the Splitter

The Splitter sizes its Panels with flex, in percent, and registers them in document order. A
table sizes its columns with `<col>` widths, and its header cells are not flex items. A mode of
the Splitter would need a second way to render, a second registry and a Teleport of the
handle into the header cell. The column resizer shares the arithmetic instead, and the consumer
places each handle in its header cell with an explicit `index`.

## Two ways to set the table width

In fit and expand mode, `tableStyle` sets the table width to the sum of the widths. So the
arithmetic needs no measurement: fit mode converts the widths to a percent Layout of their own
sum, and `adjustLayout` from `~/utils/splitterLayout` moves the handle. Limits, the cascade to
further columns and the collapse then behave exactly as in the Splitter, and a server render is
already right.

A pixel model cannot drive a table that fills a fluid container. With `width: 100%` and
`table-layout: fixed`, the browser spreads extra space over pixel columns, so the rendered
widths differ from the model and a drag would start from wrong numbers. Measuring the table
does not fix this: a table with columns wider than its container grows to fit them, so the
measured width never shrinks.

Fluid mode is the answer for that case. Its `<col>` widths are in percent and add up to 100, so
the browser divides exactly the width it gives the table. The composable measures the table
only to convert pixels: the limits, the pointer distance, the keyboard step and the ARIA
values. The model is also in percent. A pixel model would change each time the container
changes size, and saved widths would not fit a different window.

So `columnWidths.ts` works on a Layout and a table width in pixels, for both modes. Fluid mode
passes its model and the measured width. Fit mode converts its pixel model to a Layout of its
own sum, and converts the result back. That round trip adds floating-point noise of about
1e-10 pixels to the widths. It is not rounded away, because rounding breaks the sum.

## The guide line is inside the handle

A lazy drag shows a guide line across the whole table. A `<table>` cannot hold a `<div>`
child in parsed HTML, so the line is a child of the handle. The handle measures the table
against itself when the drag starts, and the line is offset from the handle by the change of
the column's end edge. Both move with the page, so scrolling during a drag needs no update.
This is why a header cell must not clip.

The line shows the edge where the release puts the column, as `moveHandle` computes it.
It does not follow the raw pointer, so it stops at a limit and jumps when a column collapses.
