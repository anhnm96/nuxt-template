import type { FetchError } from 'ofetch'

// Type guard for ofetch's FetchError — narrows unknown to FetchError
export function isFetchError(err: unknown): err is FetchError {
  return typeof err === 'object' && err !== null && 'data' in err && typeof (err as any).status === 'number'
}

export function getErrorMessage(error: unknown, defaultMessage = 'Unknown Error'): string {
  if (typeof error === 'string') return error

  if (isFetchError(error)) {
    return error.data?.message ?? defaultMessage
  }

  if (
    error
    && typeof error === 'object'
    && 'message' in error
    && typeof error.message === 'string'
  ) {
    return error.message
  }
  console.error('Unable to get error message for error', error)
  return defaultMessage
}

export function clsx(...classes: string[]) {
  return classes.filter(Boolean).join(' ')
}

/**
 * Normalizes a pass-through value for `v-bind`. A string or array is treated as
 * a class shorthand; anything else is passed through as a props object.
 *
 * Top-level object class syntax (`{ 'text-sm': isSmall }`) is deliberately NOT
 * supported — it is indistinguishable from a props object. Use the array form
 * instead: `['font-medium', { 'text-sm': isSmall }]`.
 */
export function normalizePt(value: unknown): Record<string, any> | undefined {
  if (typeof value === 'string' || Array.isArray(value)) return { class: value }
  if (isNullish(value)) return undefined
  return value as Record<string, any>
}

/** {@link normalizePt} for a single slot of a `pt` map. `key` is checked against `pt`'s shape. */
export function getPtValue<T extends Record<string, any>, K extends keyof T>(
  pt: MaybeNullish<T>,
  key: K,
) {
  return normalizePt(pt?.[key])
}

export function sleep(duration = 0) {
  return new Promise(resolve => setTimeout(resolve, duration))
}

/**
 * Checks whether `node` is `el` or one of its descendants.
 * Takes an `EventTarget`, so a caller can pass `event.target` without a cast.
 * Returns false when either argument is missing or when `node` is not a `Node`, such as `window`.
 * A node from another realm, such as an iframe's, is not an `instanceof Node` here, so the result is false.
 */
export function isNodeInside(el: Node | null | undefined, node: EventTarget | null | undefined) {
  return Boolean(el && node instanceof Node && el.contains(node))
}

/** check if value is null */
export function isNull(value: any): value is null {
  return value === null
}

/** check if value is undefined */
export function isUndefined(value: any): value is undefined {
  return value === undefined
}

/** null or undefined */
export function isNullish(value: any): value is Nullish {
  return isNull(value) || isUndefined(value)
}

/** not null, undefined */
export function isNotNullish<T>(value: T): value is Exclude<T, null | undefined> {
  return !isNullish(value)
}

export function isPrimitive(val: unknown): val is Primitive {
  switch (typeof val) {
    case 'string':
    case 'number':
    case 'bigint':
    case 'boolean':
    case 'symbol': {
      return true
    }
    default:
      return false
  }
}

export const isFalsy = (val: unknown): val is Falsy => !val

/**
 * Whether this is a development build or a test run. Guard dev-only warnings with it.
 *
 * `import.meta.dev` is false under vitest, where `import.meta.env.DEV` is the true one, so a
 * guarded warning stays covered by its spec. Both are compile-time literals, and the bundler
 * folds this constant across modules, so a production build drops each `if (isDev)` block.
 */
export const isDev = import.meta.dev || import.meta.env.DEV
