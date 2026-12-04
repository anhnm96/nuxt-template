/*
  The width arithmetic of a column resizer, with no DOM and no Vue. Fit and fluid mode give the
  columns to `adjustLayout` from `~/utils/splitterLayout` as a Layout: percent of the table width.
  So limits, the cascade and collapse behave as in the Splitter. Expand mode works in pixels.
*/
import type { PanelConstraints, ResizeTrigger, ResolvedConstraints } from '~/utils/splitterLayout'
import { adjustLayout, clampSize, equal, resolveConstraints, total, validateLayout } from '~/utils/splitterLayout'

/** The limits of one column, in pixels. */
export interface ColumnConstraints {
  /** The width when no model width fits. */
  defaultWidth: number
  /** @defaultValue 0 */
  minWidth?: number
  /** @defaultValue no limit */
  maxWidth?: number
  collapsible?: boolean
  /** Must not be more than `minWidth`. @defaultValue 0 */
  collapsedWidth?: number
}

/**
 * `'fit'`: the table keeps its width, and the columns after the handle give or take the space.
 * `'fluid'`: as `'fit'`, but the table fills its container, and the widths are in percent.
 * `'expand'`: only the column before the handle changes, and the table grows or shrinks with it.
 */
export type ColumnResizeMode = 'fit' | 'fluid' | 'expand'

/** The constraints of each column in percent of `tableWidth` pixels. */
function resolve(columns: ColumnConstraints[], tableWidth: number): ResolvedConstraints[] {
  const panels: PanelConstraints[] = columns.map(column => ({
    minSize: column.minWidth,
    // Without a maximum, a column can take the whole table.
    maxSize: column.maxWidth ?? tableWidth,
    collapsible: column.collapsible,
    collapsedSize: column.collapsedWidth,
    sizeUnit: 'px',
  }))
  return resolveConstraints(panels, tableWidth)!
}

export function defaultWidths(columns: ColumnConstraints[]) {
  return columns.map(column => column.defaultWidth)
}

/** Scales widths in any unit to percent that adds up to 100. All zeros share 100 evenly. */
export function toPercent(widths: number[]) {
  const sum = total(widths)
  return sum > 0 ? widths.map(width => (width / sum) * 100) : widths.map(() => 100 / widths.length)
}

export function toPixels(percent: number[], tableWidth: number) {
  return percent.map(size => (size * tableWidth) / 100)
}

/**
 * Fits a percent Layout of `tableWidth` pixels to the limits. A Layout that does not add up to
 * 100 is scaled first. Use it for widths from outside, such as a model value.
 */
export function fitLayout(layout: number[], columns: ColumnConstraints[], tableWidth: number) {
  return validateLayout(layout, resolve(columns, tableWidth))
}

export interface MoveHandleOptions {
  /** A percent Layout of `tableWidth`. */
  layout: number[]
  columns: ColumnConstraints[]
  tableWidth: number
  /** The column before the handle. It must not be the last column. */
  index: number
  /** In pixels, along the inline direction. A positive delta widens column `index`. */
  delta: number
  trigger: ResizeTrigger
}

/**
 * Moves the handle at the end of column `index` in fit and fluid mode. The columns after the
 * handle give or take the space, nearest first, as `adjustLayout` describes.
 */
export function moveHandle({ layout, columns, tableWidth, index, delta, trigger }: MoveHandleOptions) {
  return adjustLayout({ layout, constraints: resolve(columns, tableWidth), handle: index, delta: (delta / tableWidth) * 100, trigger })
}

/** The limits of a column with every default filled in, in the shape that `clampSize` reads. */
export function columnLimits(column: ColumnConstraints) {
  return {
    minSize: column.minWidth ?? 0,
    maxSize: column.maxWidth ?? Infinity,
    collapsible: !!column.collapsible,
    collapsedSize: column.collapsedWidth ?? 0,
  }
}

/**
 * The nearest width that the column allows. Below the minimum, a collapsible column snaps to
 * `collapsedWidth` or to `minWidth` at the halfway point, with the Splitter's `clampSize`.
 */
export function clampWidth(column: ColumnConstraints, width: number) {
  return clampSize(columnLimits(column), width)
}

/**
 * Changes column `index` by `delta` pixels in expand mode. A keyboard step collapses a column
 * at its minimum, and opens a collapsed column at its minimum, as `adjustLayout` does for a
 * Panel.
 */
export function resizeExpand(widths: number[], columns: ColumnConstraints[], index: number, delta: number, trigger: ResizeTrigger) {
  const column = columns[index]!
  const width = widths[index]!
  let next = clampWidth(column, width + delta)
  if (trigger === 'keyboard' && column.collapsible) {
    const { minSize, collapsedSize } = columnLimits(column)
    if (delta < 0 && equal(width, minSize)) next = collapsedSize
    else if (delta > 0 && equal(width, collapsedSize)) next = Math.max(minSize, next)
  }
  return widths.map((other, position) => (position === index ? next : other))
}

/** The inline offset of the end edge of column `index`, from the start of the first column. */
export function edgeOf(widths: number[], index: number) {
  return total(widths.slice(0, index + 1))
}

/** The limits that the handle of column `index` reports, in pixels. */
export function columnRange(columns: ColumnConstraints[], widths: number[], index: number, mode: ColumnResizeMode) {
  const column = columns[index]!
  const { minSize, collapsible, collapsedSize } = columnLimits(column)
  const min = collapsible ? collapsedSize : minSize
  const max = column.maxWidth ?? (mode === 'expand' ? undefined : total(widths))
  return { min, max }
}
