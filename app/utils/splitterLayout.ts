/*
  The size arithmetic of a Splitter, with no DOM and no Vue. A Layout is a list of Panel sizes in
  percent of the group, one per Panel, that adds up to 100. Ported from reka-ui's Splitter, which
  is a port of react-resizable-panels. See DESIGN.md in app/components/base/splitter/.
*/

export type SizeUnit = '%' | 'px'

/** The constraints of one Panel, as the consumer writes them. */
export interface PanelConstraints {
  defaultSize?: number
  minSize?: number
  maxSize?: number
  collapsible?: boolean
  /** The size of a collapsed Panel. Must not be more than `minSize`. */
  collapsedSize?: number
  /** The unit of every size above. */
  sizeUnit?: SizeUnit
}

/** The constraints of one Panel in percent, with every default filled in. */
export interface ResolvedConstraints {
  defaultSize: number | undefined
  minSize: number
  maxSize: number
  collapsible: boolean
  collapsedSize: number
}

/**
 * What caused a change. A keyboard step collapses and expands differently from a pointer:
 * see `adjustLayout`.
 */
export type ResizeTrigger = 'pointer' | 'keyboard' | 'api'

/** Decimal places that a size keeps. Sizes that agree to this many places are equal. */
const PRECISION = 10

const round = (size: number) => Number.parseFloat(size.toFixed(PRECISION))

function compare(actual: number, expected: number) {
  return Math.sign(round(actual) - round(expected))
}

/** Whether two sizes agree to `PRECISION` decimal places. */
export const equal = (actual: number, expected: number) => compare(actual, expected) === 0

export const total = (sizes: number[]) => sizes.reduce((sum, size) => sum + size, 0)

export function layoutsEqual(a: number[], b: number[]) {
  return a.length === b.length && a.every((size, index) => equal(size, b[index]!))
}

/**
 * Converts pixel sizes to percent of `groupSize`. Returns `null` when a Panel uses pixels and the
 * group has no size yet, because no percentage is correct then.
 */
export function resolveConstraints(constraints: PanelConstraints[], groupSize: number | null): ResolvedConstraints[] | null {
  const measured = groupSize != null && groupSize > 0
  if (!measured && constraints.some(panel => panel.sizeUnit === 'px')) return null

  return constraints.map((panel) => {
    const toPercent = (value: number | undefined) =>
      value == null || panel.sizeUnit !== 'px' ? value : (value / groupSize!) * 100
    return {
      defaultSize: toPercent(panel.defaultSize),
      minSize: toPercent(panel.minSize) ?? 0,
      maxSize: toPercent(panel.maxSize) ?? 100,
      collapsible: panel.collapsible ?? false,
      collapsedSize: toPercent(panel.collapsedSize) ?? 0,
    }
  })
}

/**
 * The nearest size that the Panel allows. Below the minimum, a collapsible Panel snaps to
 * `collapsedSize` or to `minSize`, whichever side of the halfway point the size is on. It reads
 * no unit, so pixel limits work too.
 */
export function clampSize(panel: Omit<ResolvedConstraints, 'defaultSize'>, size: number) {
  if (compare(size, panel.minSize) < 0) {
    const halfway = (panel.collapsedSize + panel.minSize) / 2
    size = panel.collapsible && compare(size, halfway) < 0 ? panel.collapsedSize : panel.minSize
  }
  return round(Math.min(panel.maxSize, size))
}

/**
 * Adds `remaining` to the Panels at `indices`, in that order, each within its constraints.
 * Changes `next` and returns what no Panel could take.
 */
function distribute(next: number[], constraints: ResolvedConstraints[], indices: number[], remaining: number) {
  for (const index of indices) {
    if (equal(remaining, 0)) break
    const safe = clampSize(constraints[index]!, next[index]! + remaining)
    remaining -= safe - next[index]!
    next[index] = safe
  }
  return remaining
}

/**
 * Fits a Layout to `constraints`. A Layout that does not add up to 100 is scaled first. Each
 * Panel is then clamped, and the size that clamping removes or adds goes to the first Panels
 * that can take it. Use it for a Layout from outside: a default, a saved Layout or a model value.
 */
export function validateLayout(layout: number[], constraints: ResolvedConstraints[]): number[] {
  if (layout.length !== constraints.length)
    throw new Error(`A layout of ${layout.length} sizes does not fit ${constraints.length} panels`)
  if (!layout.length) return []

  const sum = total(layout)
  const next = equal(sum, 100) || sum === 0 ? [...layout] : layout.map(size => (size / sum) * 100)

  let remaining = 0
  constraints.forEach((panel, index) => {
    const safe = clampSize(panel, next[index]!)
    remaining += next[index]! - safe
    next[index] = safe
  })

  /*
    A collapsible Panel that snaps shut gives more than it was asked for, so one pass can leave
    a rest for the Panels before it. Each pass that moves something runs again. A pass can also
    snap a collapsed Panel open, so the loop stops after `next.length` passes in any case.
  */
  const indices = next.map((_, index) => index)
  for (let pass = 0; pass < next.length && !equal(remaining, 0); pass++) {
    const left = distribute(next, constraints, indices, remaining)
    if (equal(left, remaining)) break
    remaining = left
  }
  return next
}

/** Panels with a `defaultSize` get it. The other Panels share the rest evenly. */
export function defaultLayout(constraints: ResolvedConstraints[]): number[] {
  const given = constraints.filter(panel => panel.defaultSize != null)
  const rest = 100 - total(given.map(panel => panel.defaultSize!))
  const share = rest / (constraints.length - given.length)
  return validateLayout(constraints.map(panel => panel.defaultSize ?? share), constraints)
}

export interface AdjustLayoutOptions {
  layout: number[]
  constraints: ResolvedConstraints[]
  /** The index of the handle. Handle `i` is between Panel `i` and Panel `i + 1`. */
  handle: number
  /**
   * In percent. A positive delta grows the Panels before the handle, and a negative delta
   * grows the Panels after it.
   */
  delta: number
  trigger: ResizeTrigger
}

/**
 * Moves a handle by `delta`.
 *
 * The Panels on the shrinking side give up size in order, nearest to the handle first, each
 * down to its constraints. The delta is first limited to what the growing side can take.
 *
 * A pointer collapses a Panel once it passes the halfway point between `collapsedSize` and
 * `minSize`. A keyboard step does not use the halfway point, because a small step would never
 * pass it. Instead, a step collapses a Panel that is at its minimum, and expands a collapsed
 * Panel to its minimum.
 *
 * Returns `layout` itself when nothing can move, so a caller can compare by identity.
 */
export function adjustLayout(options: AdjustLayoutOptions): number[] {
  return adjust(options, false)
}

function adjust({ layout, constraints, handle, delta, trigger }: AdjustLayoutOptions, isRetry: boolean): number[] {
  if (equal(delta, 0)) return layout
  const before = handle
  const after = handle + 1

  // The growing side starts at the handle and goes away from it.
  if (trigger === 'keyboard') delta = keyboardDelta(layout, constraints, delta < 0 ? after : before, delta < 0 ? before : after, delta)
  const growStart = delta < 0 ? after : before
  const growStep = delta < 0 ? 1 : -1
  let available = 0
  for (let index = growStart; index >= 0 && index < layout.length; index += growStep)
    available += clampSize(constraints[index]!, 100) - layout[index]!
  delta = Math.sign(delta) * Math.min(Math.abs(delta), Math.abs(available))

  const next = [...layout]
  let applied = 0
  const shrinkStart = delta < 0 ? before : after
  const shrinkStep = -growStep
  for (let index = shrinkStart; index >= 0 && index < layout.length; index += shrinkStep) {
    const safe = clampSize(constraints[index]!, layout[index]! - (Math.abs(delta) - applied))
    if (!equal(layout[index]!, safe)) {
      applied += layout[index]! - safe
      next[index] = safe
      if (compare(applied, Math.abs(delta)) >= 0) break
    }
  }
  // Every Panel on the shrinking side is at a constraint, so the handle cannot move.
  if (equal(applied, 0)) return layout

  const pivot = growStart
  const unsafe = layout[pivot]! + applied
  const safe = clampSize(constraints[pivot]!, unsafe)
  next[pivot] = safe

  if (!equal(safe, unsafe)) {
    /*
      A collapsed Panel at the handle opened at its minimum, so it needs more than the other
      side gave. Try again once with the size it needs, so that the other side gives exactly
      that. reka-ui does not do this, so there a Panel opens only after a drag of its full
      minimum.
    */
    if (compare(safe, unsafe) > 0 && !isRetry)
      return adjust({ layout, constraints, handle, delta: Math.sign(delta) * (safe - layout[pivot]!), trigger }, true)

    // The Panel at the handle reached its maximum or snapped shut. The other Panels on the
    // growing side take what is left.
    const growing = Array.from({ length: growStep > 0 ? layout.length - pivot : pivot + 1 }, (_, offset) => pivot + offset * growStep)
    distribute(next, constraints, growing, unsafe - safe)
  }

  return equal(total(next), 100) ? next : layout
}

/**
 * See `adjustLayout`: a keyboard step collapses and expands a Panel in one step. `grows` and
 * `shrinks` are the Panels on each side of the handle. The sign of `delta` does not change here.
 */
function keyboardDelta(layout: number[], constraints: ResolvedConstraints[], grows: number, shrinks: number, delta: number) {
  const sign = Math.sign(delta)
  const growing = constraints[grows]!
  const growingSize = layout[grows]!
  if (growing.collapsible && equal(growingSize, growing.collapsedSize)) {
    const toMinimum = growing.minSize - growingSize
    if (compare(toMinimum, Math.abs(delta)) > 0) delta = sign * toMinimum
  }
  const shrinking = constraints[shrinks]!
  const shrinkingSize = layout[shrinks]!
  if (shrinking.collapsible && equal(shrinkingSize, shrinking.minSize)) {
    const toCollapsed = shrinkingSize - shrinking.collapsedSize
    if (compare(toCollapsed, Math.abs(delta)) > 0) delta = sign * toCollapsed
  }
  return delta
}

/**
 * Resizes one Panel to `size` percent by moving `handle`, which must be next to the Panel:
 * `index` for the handle after it, or `index - 1` for the handle before it. By default, the
 * handle after it moves, or the handle before it for the last Panel. The other Panels change
 * as `adjustLayout` describes.
 */
export function resizePanelTo(
  layout: number[],
  constraints: ResolvedConstraints[],
  index: number,
  size: number,
  handle = index === layout.length - 1 ? index - 1 : index,
): number[] {
  if (layout.length < 2) return layout
  return adjustLayout({
    layout,
    constraints,
    handle,
    delta: handle === index ? size - layout[index]! : layout[index]! - size,
    trigger: 'api',
  })
}

/**
 * The Layout after the group changes size from `previousSize` to `nextSize` pixels. A pixel
 * Panel keeps its size in pixels, and the percent Panels share the rest in their old ratio.
 * When every Panel uses pixels, the last Panel takes the rest, so that the Layout still adds
 * up to 100. Returns `layout` itself when no Panel uses pixels, or when a size is unknown. The
 * result can break a constraint, so pass it through `validateLayout`.
 */
export function layoutForGroupSize(layout: number[], constraints: PanelConstraints[], previousSize: number | null, nextSize: number | null): number[] {
  const isPixel = constraints.map(panel => panel.sizeUnit === 'px')
  if (!isPixel.includes(true) || !previousSize || !nextSize) return layout

  const next = layout.map((size, index) => (isPixel[index] ? (size * previousSize) / nextSize : size))
  if (!isPixel.includes(false)) {
    next[next.length - 1] = 100 - total(next.slice(0, -1))
    return next
  }
  const pixelTotal = total(next.filter((_, index) => isPixel[index]))
  const percentTotal = total(layout.filter((_, index) => !isPixel[index]))
  const scale = percentTotal > 0 ? Math.max(0, 100 - pixelTotal) / percentTotal : 0
  return next.map((size, index) => (isPixel[index] ? size : size * scale))
}

/** Where a collapsible Panel goes when a drag ends below its minimum. */
export interface DragLanding {
  index: number
  collapsed: boolean
}

export interface DragDraft {
  /** What the Panels show during the drag. */
  layout: number[]
  /** What the release commits. */
  release: number[]
  /** Set while a collapsible Panel is below its minimum and above its collapsed size. */
  landing: DragLanding | null
}

/**
 * A pointer drag of a handle, as `adjustLayout` computes it, but with a softer collapse.
 *
 * `adjustLayout` snaps a collapsible Panel to `collapsedSize` or to `minSize` at the halfway
 * point, so the Panel jumps. Here, the Panel next to the handle follows the pointer below its
 * minimum. It eases toward the nearer of the two sizes, more strongly as it comes closer, and
 * `landing` tells which one. A release commits `release`, the snapped Layout, so the result
 * is the same as with `adjustLayout`. From ui-sdk's "Collapse Past a Threshold" example.
 */
export function draftDrag(options: Omit<AdjustLayoutOptions, 'trigger'>): DragDraft {
  const { layout, constraints, handle, delta } = options
  const release = adjustLayout({ ...options, trigger: 'pointer' })
  const plain = { layout: release, release, landing: null }
  if (equal(delta, 0)) return plain

  // The Panel next to the handle that shrinks, and the one that grows.
  const shrinking = delta > 0 ? handle + 1 : handle
  const growing = delta > 0 ? handle : handle + 1
  const distance = Math.abs(delta)
  const shrinkZone = inCollapseZone(constraints[shrinking]!, layout[shrinking]!, -distance)
  const zone = shrinkZone ?? inCollapseZone(constraints[growing]!, layout[growing]!, distance)
  if (!zone) return plain

  const [index, other] = shrinkZone ? [shrinking, growing] : [growing, shrinking]
  // A release that cannot reach the point, for example because the other side has no room,
  // shows the plain Layout.
  if (!equal(release[index]!, zone.point)) return plain

  const shown = [...layout]
  shown[index] = zone.eased
  shown[other] = layout[other]! + layout[index]! - zone.eased
  const fits = compare(shown[other]!, constraints[other]!.minSize) >= 0 && compare(shown[other]!, constraints[other]!.maxSize) <= 0
  if (!fits) return plain

  return { layout: shown, release, landing: { index, collapsed: equal(zone.point, constraints[index]!.collapsedSize) } }
}

/**
 * Whether the Panel, at `start` plus `change` without snapping, is between its collapsed size
 * and its minimum. A shrinking Panel must start open, and a growing Panel must start collapsed.
 */
function inCollapseZone(panel: ResolvedConstraints, start: number, change: number) {
  if (!panel.collapsible) return null
  if ((change > 0) !== equal(start, panel.collapsedSize)) return null
  const raw = start + change
  if (compare(raw, panel.collapsedSize) <= 0 || compare(raw, panel.minSize) >= 0) return null

  // The same halfway point as `clampSize`, so the eased Panel lands where the release puts it.
  const halfway = (panel.collapsedSize + panel.minSize) / 2
  const point = compare(raw, halfway) < 0 ? panel.collapsedSize : panel.minSize
  const reach = halfway - panel.collapsedSize
  // 0 at the halfway point and 1 at the point: the pull grows as the Panel comes closer.
  const closeness = 1 - Math.abs(point - raw) / reach
  return { point, eased: raw + (point - raw) * closeness }
}
