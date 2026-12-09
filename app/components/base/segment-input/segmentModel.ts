/**
 * What a Segment Input does to one Segment: typing, stepping and removing. These functions
 * know nothing about time or dates; a format module describes the Segments and converts the
 * values. Adapted from `date-input-model.ts` in ui-sdk.
 */

export interface SegmentSpec {
  /** Unique within one layout. Also the Segment's `data-type`. */
  key: string
  /** The accessible name, such as "hour". */
  label: string
  min: number
  max: number
  /**
   * The width that the text pads to, and the most digits that the Segment takes.
   * @defaultValue the number of digits in `max`
   */
  digits?: number
  /**
   * The names of an Option Segment, one for each value from `min`, such as `['AM', 'PM']`.
   * An Option Segment takes letters, not digits.
   */
  options?: readonly string[]
  /** More names that a typed letter can match, in the order of `options`, such as `['am', 'pm']`. */
  aliases?: readonly string[]
  /**
   * The interval for `ArrowUp` and `ArrowDown`. The step grid holds the multiples of the
   * step between `min` and `max`, so it anchors at 0, not at `min`.
   * @defaultValue 1
   */
  step?: number
  /**
   * The interval for `PageUp` and `PageDown`. It uses its own grid of multiples.
   * @defaultValue `step`
   */
  pageStep?: number
}

export interface SegmentLiteral {
  /** The text between two Segments, such as `:`. */
  literal: string
}

export type SegmentLayout = readonly (SegmentSpec | SegmentLiteral)[]

/** The value of each Segment by its `key`. `null` is an empty Segment. */
export type SegmentValues = Record<string, number | null>

/** Digits typed into one Segment that do not yet make a complete value, such as `1` for an hour. */
export interface PendingDigits {
  key: string
  text: string
}

export function isLiteral(item: SegmentSpec | SegmentLiteral): item is SegmentLiteral {
  return 'literal' in item
}

export function specsOf(layout: SegmentLayout) {
  return layout.filter((item): item is SegmentSpec => !isLiteral(item))
}

export function digitsOf(spec: SegmentSpec) {
  return spec.digits ?? String(spec.max).length
}

export function textOf(spec: SegmentSpec, value: number | null) {
  if (value === null) return ''
  if (spec.options) return spec.options[value - spec.min] ?? ''
  return String(value).padStart(digitsOf(spec), '0')
}

export function emptyValues(layout: SegmentLayout): SegmentValues {
  return Object.fromEntries(specsOf(layout).map(spec => [spec.key, null]))
}

/**
 * A digit typed into a Segment. The digit adds to the Pending Digits while the number still
 * fits, else it starts again. The Segment is done when no other digit can follow, such as
 * `3` for a 24-hour hour or `12` for a 12-hour hour.
 *
 * `value` is the number that a done Segment commits. A done entry below `min`, such as `0`
 * in a 12-hour hour, gives `null`.
 */
export function typeDigit(spec: SegmentSpec, pending: PendingDigits | null, digit: string) {
  const digits = digitsOf(spec)
  let text = pending?.key === spec.key ? pending.text + digit : digit
  if (text.length > digits || Number(text) > spec.max) text = digit
  const number = Number(text)
  const done = text.length >= digits || number * 10 > spec.max
  return {
    done,
    value: done ? valueOfText(spec, text) : null,
    pending: done ? null : { key: spec.key, text },
  }
}

/** The value that the Pending Digits commit to, when the user leaves the Segment early. */
export function valueOfText(spec: SegmentSpec, text: string) {
  const number = Number(text)
  return text !== '' && number >= spec.min && number <= spec.max ? number : null
}

/**
 * The value of an Option Segment whose name starts with `letter`, or `undefined`.
 * When every name starts with the letter, as Japanese 午前 and 午後 do, only the aliases decide.
 */
export function typeLetter(spec: SegmentSpec, letter: string) {
  if (!spec.options) return undefined
  const lower = letter.toLowerCase()
  const shared = spec.options.every(name => name.toLowerCase().startsWith(lower))
  const index = spec.options.findIndex((name, at) =>
    [shared ? '' : name, spec.aliases?.[at] ?? '']
      .some(candidate => candidate !== '' && candidate.toLowerCase().startsWith(lower)),
  )
  return index === -1 ? undefined : spec.min + index
}

/** The first and last value on the step grid. A step with no multiple in range falls back to 1. */
function gridOf(spec: SegmentSpec, size: number) {
  const first = Math.ceil(spec.min / size) * size
  const last = Math.floor(spec.max / size) * size
  return first > last ? { size: 1, first: spec.min, last: spec.max } : { size, first, last }
}

/** Every value on the step grid, in ascending order. */
export function gridValues(spec: SegmentSpec, size = spec.step ?? 1) {
  const grid = gridOf(spec, size)
  return Array.from({ length: (grid.last - grid.first) / grid.size + 1 }, (_, index) => grid.first + index * grid.size)
}

/**
 * Steps a value along the grid of `size` and wraps at each end. A value off the grid snaps to
 * the next grid value in the direction of the step, so `07` steps up to `15` with a step of 15.
 * An empty Segment starts at the first value going up, and at the last value going down.
 */
export function stepValue(spec: SegmentSpec, value: number | null, direction: 1 | -1, size = spec.step ?? 1) {
  const grid = gridOf(spec, size)
  if (value === null) return direction === 1 ? grid.first : grid.last
  const onGrid = value % grid.size === 0
  if (direction === 1) {
    const next = onGrid ? value + grid.size : Math.ceil(value / grid.size) * grid.size
    return next > grid.last ? grid.first : next
  }
  const next = onGrid ? value - grid.size : Math.floor(value / grid.size) * grid.size
  return next < grid.first ? grid.last : next
}

/** The first or last value on the step grid, for `Home` and `End`. */
export function endValue(spec: SegmentSpec, end: 'first' | 'last') {
  return gridOf(spec, spec.step ?? 1)[end]
}

/**
 * `Backspace` removes the last Pending Digit, then empties the Segment, then moves back.
 * `Delete` empties the Segment and never moves.
 */
export function removeFrom(
  spec: SegmentSpec,
  value: number | null,
  pending: PendingDigits | null,
  backward: boolean,
) {
  const own = pending?.key === spec.key ? pending : null
  if (backward && own && own.text.length > 1)
    return { value, pending: { key: spec.key, text: own.text.slice(0, -1) }, moveBack: false }
  if (value !== null || own) return { value: null, pending: null, moveBack: false }
  return { value, pending: null, moveBack: backward }
}
